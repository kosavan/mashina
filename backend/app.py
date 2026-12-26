"""Versioned, same-origin API and private file handlers for the MASHINA monolith."""

import asyncio
from collections import OrderedDict
from contextlib import asynccontextmanager
import csv
from decimal import Decimal
import hashlib
import io
import json
import os
from pathlib import Path
import secrets
import tempfile
from threading import RLock
import time
import tomllib
import uuid
from urllib.parse import quote
from typing import Literal

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError
from fastapi import FastAPI, HTTPException, Request, UploadFile, File, Form, Depends
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response, FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ConfigDict, ValidationError

from backend.storage import Store, Conflict, Denied, dumps, uid
from backend.attachment_media import MAX_FILE, normalize_attachment
from backend.domain import (
    CONSUMPTION_UNITS,
    DISTANCE_UNITS,
    VOLUME_UNITS,
    analytics,
    currency,
    garage_statistics,
    iso,
    text,
)
from backend.backup import save_backup, restore_backup, MAX_ARCHIVE
from backend.scheduled_backup import ScheduledBackups, install_scheduled_backups
from backend.vin_lookup import install_vin_lookup
from backend.demo import seed
from backend.ownership import ownership_report, csv_rows, import_row, reviewed_rows
from backend.history_batch import install_history_undo
from backend.history_csv import MAX_CSV, HistoryMapping, inspect_history_csv, mapped_sources
from backend.access import vehicle_access, upload_access, attachment_access
from backend.accounts import install_accounts, require_admin
from backend.reports import ReportOptions, report_snapshot, render_report, RENDER_LOCK
from backend.notifications import install_notifications
from backend.bank_api import install_bank
from backend.import_profiles import install_import_profiles
from backend.receipt_inbox import PREFIX as RECEIPT_CONFIRM, install_receipt_inbox
from backend.machine_api import install_machine
from backend.ocr import recognize, MAX_SOURCE
from backend.previews import card_preview
from backend.output_locale import Locale, date_label, user_locale, user_units, translate, number
from starlette.concurrency import run_in_threadpool


class ArchiveFileResponse(FileResponse):
    async def __call__(self, scope, receive, send):
        try:
            await super().__call__(scope, receive, send)
        finally:
            Path(self.path).unlink(missing_ok=True)

HASHER = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
PREFIX = "/api/v1"


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=12, max_length=256)
    bootstrap_token: str = Field(default="", max_length=256)
    locale: Locale = "ru"


class LogoutInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    push_endpoint: str = Field(default="", max_length=4096)


class DemoInput(BaseModel):
    locale: Locale | None = None


class Mutation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    operation_id: uuid.UUID
    id: uuid.UUID
    entity: str
    action: str
    expected_version: int | None = None
    data: dict = Field(default_factory=dict)


def create_app(data_path=None, bootstrap_token=None):
    data_path = Path(data_path or os.getenv("MASHINA_DATA", "data"))
    store = Store(data_path)
    scheduled_backups = ScheduledBackups(store)
    demos = {}
    demo_lock = RLock()
    attempts = OrderedDict()
    attempts_lock = RLock()

    def dispose_demo(item):
        item["store"].close()
        item["temp"].cleanup()

    def retire_demo(digest):
        with demo_lock:
            item = demos.pop(digest, None)
            if item is None:
                return
            item["retired"] = True
            if item["requests"]:
                return
        dispose_demo(item)
    dummy_hash = HASHER.hash(secrets.token_urlsafe(32))

    @asynccontextmanager
    async def lifespan(app):
        stopped = asyncio.Event()
        backup_worker = asyncio.create_task(scheduled_backups.run(stopped))
        try:
            yield
        finally:
            stopped.set()
            await backup_worker
            for digest in list(demos):
                retire_demo(digest)
            store.close()

    with (Path(__file__).resolve().parents[1] / "pyproject.toml").open("rb") as manifest:
        version = tomllib.load(manifest)["project"]["version"]
    app = FastAPI(title="MASHINA", version=version, lifespan=lifespan, docs_url=None, redoc_url=None)
    app.state.store = store
    cookie_name = (
        "__Host-mashina" if os.getenv("MASHINA_SECURE_COOKIES") == "1" else "mashina_session"
    )
    origin = os.getenv("MASHINA_ORIGIN", "").rstrip("/")

    @app.middleware("http")
    async def secure_headers(request, call_next):
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            allowed = origin or str(request.base_url).rstrip("/")
            if request.headers.get("origin") and request.headers["origin"].rstrip("/") != allowed:
                return JSONResponse({"detail": "Недопустимый источник запроса"}, status_code=403)
            size = request.headers.get("content-length")
            path = request.url.path
            body_limit = (
                256 * 1024
                if path.startswith("/api/machine/")
                else (
                    MAX_ARCHIVE + 1024 * 1024
                    if path == PREFIX + "/restore/stream"
                    else 201 * 1024 * 1024
                    if path == PREFIX + "/restore"
                    else 22 * 1024 * 1024
                    if path in {PREFIX + "/attachments", PREFIX + "/ocr", RECEIPT_CONFIRM}
                    else 4 * 1024 * 1024
                )
            )
            if size and (not size.isdigit() or int(size) > body_limit):
                return JSONResponse({"detail": "Запрос слишком большой"}, status_code=413)
            if path.startswith("/api/machine/") or (not size and path != PREFIX + "/restore/stream"):
                chunks, received = [], 0
                async for chunk in request.stream():
                    received += len(chunk)
                    if received > body_limit:
                        return JSONResponse({"detail": "Запрос слишком большой"}, status_code=413)
                    chunks.append(chunk)
                # Replay the bounded body through Starlette's cached downstream receive.
                request._body = b"".join(chunks)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if os.getenv("MASHINA_SECURE_COOKIES") == "1":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; frame-src 'self' blob: https://www.openstreetmap.org; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
        )
        if request.url.path.startswith((PREFIX, "/api/machine/")):
            response.headers["Cache-Control"] = "no-store"
        elif request.url.path.startswith("/assets/"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        if request.url.path == "/sw.js":
            response.headers["Cache-Control"] = "no-cache"
        return response

    @app.exception_handler(ValueError)
    async def invalid(request, exc):
        code = 409 if isinstance(exc, Conflict) else 403 if isinstance(exc, Denied) else 422
        return JSONResponse({"detail": str(exc)}, status_code=code)

    @app.exception_handler(RequestValidationError)
    async def validation_failed(request, exc):
        # FastAPI's default validation response includes the submitted values.
        if request.url.path in (
            PREFIX + "/setup", PREFIX + "/login", PREFIX + "/invitations/join",
            PREFIX + "/invitations/accept",
        ):
            return JSONResponse({"detail": "Проверьте введённые данные."}, status_code=422)
        return await request_validation_exception_handler(request, exc)

    def throttle(request, bucket="login", limit=10):
        with attempts_lock:
            key = (request.client.host if request.client else "local", bucket)
            now = time.time()
            recent = [t for t in attempts.get(key, []) if t > now - 300]
            if len(recent) >= limit:
                raise HTTPException(429, "Слишком много попыток. Подождите 5 минут.")
            attempts[key] = recent + [now]
            attempts.move_to_end(key)
            while len(attempts) > 10000:
                attempts.popitem(last=False)

    def session(request: Request):
        token = request.cookies.get(cookie_name, "")
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        with demo_lock:
            demo = demos.get(token_hash)
            if demo and demo["expires"] > time.time():
                demo["requests"] += 1
            else:
                demo = None
        if demo is None:
            rows = store.query(
                "SELECT sessions.*,username,is_admin FROM sessions JOIN users ON users.id=sessions.user_id WHERE token_hash=? AND expires>? AND users.disabled=0",
                (token_hash, int(time.time())),
            )
            if not rows:
                raise HTTPException(401, "Войдите в MASHINA")
            result = {**rows[0], "store": store, "demo": False}
        else:
            result = demo
        try:
            if request.method not in {"GET", "HEAD"} and not secrets.compare_digest(
                request.headers.get("X-CSRF-Token", ""), result["csrf"]
            ):
                raise HTTPException(403, "Сеанс требует обновления. Перезагрузите страницу.")
            yield result
        finally:
            if demo is not None:
                with demo_lock:
                    demo["requests"] -= 1
                    dispose = demo["retired"] and demo["requests"] == 0
                if dispose:
                    dispose_demo(demo)

    def login_response(user_id, username, active_store=store, demo=False, temp=None):
        token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        digest = hashlib.sha256(token.encode()).hexdigest()
        expires = int(time.time()) + (7200 if demo else 7 * 86400)
        if demo:
            with demo_lock:
                demos[digest] = {
                    "user_id": user_id,
                    "username": username,
                    "csrf": csrf,
                    "expires": expires,
                    "store": active_store,
                    "demo": True,
                    "temp": temp,
                    "requests": 0,
                    "retired": False,
                }
        else:
            with store.transaction() as c:
                c.exec_driver_sql("DELETE FROM sessions WHERE expires<?", (int(time.time()),))
                c.exec_driver_sql(
                    "INSERT INTO sessions VALUES(?,?,?,?)", (digest, user_id, csrf, expires)
                )
        account = active_store.query("SELECT is_admin FROM users WHERE id=?", (user_id,))
        response = JSONResponse(
            {
                "id": user_id,
                "username": username,
                "csrf": csrf,
                "demo": demo,
                "is_admin": bool(account and account[0]["is_admin"]) and not demo,
            }
        )
        response.set_cookie(
            cookie_name,
            token,
            httponly=True,
            secure=os.getenv("MASHINA_SECURE_COOKIES") == "1",
            samesite="strict",
            max_age=expires - int(time.time()),
            path="/",
        )
        return response

    @app.get(PREFIX + "/health")
    def health():
        revision = store.query("SELECT version_num FROM alembic_version")[0]["version_num"]
        return {"status": "ok", "schema": revision, "version": app.version}

    token_path = store.path / ".bootstrap-token"

    def setup_code():
        if bootstrap_token:
            return "installer", bootstrap_token
        code = os.getenv("MASHINA_BOOTSTRAP_TOKEN")
        if code:
            if not 16 <= len(code) <= 256 or code.strip() != code or not code.isprintable():
                return "invalid", None
            return "installer", code
        try:
            code = token_path.read_text(encoding="utf-8").strip()
        except FileNotFoundError:
            return "unconfigured", None
        except (OSError, UnicodeError):
            return "invalid", None
        return ("file", code) if 16 <= len(code) <= 256 else ("invalid", None)

    @app.get(PREFIX + "/setup")
    def setup_status():
        if store.query("SELECT id FROM users LIMIT 1"):
            return {"required": False}
        method, _ = setup_code()
        return {"required": True, "method": method}

    @app.post(PREFIX + "/setup")
    def setup(body: Credentials, request: Request):
        throttle(request, "setup")
        username = body.username.strip()
        with store.transaction() as c:
            # Serialize the empty-database check with CLI and other server processes.
            c.exec_driver_sql("BEGIN IMMEDIATE")
            if c.exec_driver_sql("SELECT id FROM users LIMIT 1").first():
                raise Conflict("Владелец уже создан. Войдите в гараж.")
            _, expected = setup_code()
            if not expected or not secrets.compare_digest(
                body.bootstrap_token.encode(), expected.encode()
            ):
                raise Denied("Проверьте код установки и попробуйте ещё раз.")
            if len(username) < 3 or not username.isprintable() or body.password == expected:
                raise ValueError(
                    "Проверьте имя, пароль и код установки. Пароль должен отличаться от кода."
                )
            owner = str(uuid.uuid4())
            c.exec_driver_sql(
                "INSERT INTO users(id,username,password_hash,is_admin,settings) VALUES(?,?,?,1,?)",
                (owner, username, HASHER.hash(body.password), dumps({"locale": body.locale})),
            )
        token_path.unlink(missing_ok=True)
        return login_response(owner, username)

    @app.post(PREFIX + "/login")
    def login(body: Credentials, request: Request):
        throttle(request)
        users = store.query("SELECT * FROM users WHERE username=?", (body.username.strip(),))
        try:
            HASHER.verify(users[0]["password_hash"] if users else dummy_hash, body.password)
        except (VerificationError, InvalidHashError):
            raise HTTPException(401, "Неверное имя или пароль") from None
        if not users or users[0]["disabled"]:
            raise HTTPException(401, "Неверное имя или пароль")
        return login_response(users[0]["id"], users[0]["username"])

    @app.post(PREFIX + "/demo")
    def demo_login(request: Request, body: DemoInput | None = None):
        throttle(request, "demo", 12)
        prior_demo = hashlib.sha256(request.cookies.get(cookie_name, "").encode()).hexdigest()
        with demo_lock:
            now = time.time()
            for key, item in list(demos.items()):
                if item["expires"] <= now or key == prior_demo:
                    retire_demo(key)
            if len(demos) >= 32:
                raise HTTPException(429, "Все демо-сеансы заняты; попробуйте позже")
            temp = tempfile.TemporaryDirectory(prefix="mashina-demo-")
            demo_store = None
            try:
                demo_store = Store(temp.name)
                owner = seed(demo_store, body.locale if body else None)
            except Exception:
                if demo_store is not None:
                    demo_store.close()
                temp.cleanup()
                raise
            return login_response(owner, "Демо-гараж", demo_store, True, temp)

    @app.get(PREFIX + "/session")
    def get_session(s=Depends(session)):
        return {
            "id": s["user_id"],
            "username": s["username"],
            "csrf": s["csrf"],
            "demo": s["demo"],
            "is_admin": bool(s.get("is_admin")) and not s["demo"],
        }

    @app.post(PREFIX + "/logout")
    def logout(request: Request, body: LogoutInput | None = None, s=Depends(session)):
        digest = hashlib.sha256(request.cookies.get(cookie_name, "").encode()).hexdigest()
        if s["demo"]:
            retire_demo(digest)
        else:
            with store.transaction() as c:
                if body and body.push_endpoint:
                    endpoint_hash = hashlib.sha256(body.push_endpoint.encode()).hexdigest()
                    c.exec_driver_sql(
                        "UPDATE notification_deliveries SET state='cancelled' WHERE user_id=? AND destination_id IN (SELECT id FROM push_subscriptions WHERE user_id=? AND endpoint_hash=?) AND state IN ('ready','delayed')",
                        (s["user_id"], s["user_id"], endpoint_hash),
                    )
                    c.exec_driver_sql(
                        "DELETE FROM push_subscriptions WHERE user_id=? AND endpoint_hash=?",
                        (s["user_id"], endpoint_hash),
                    )
                c.exec_driver_sql("DELETE FROM sessions WHERE token_hash=?", (digest,))
        response = JSONResponse({"ok": True})
        response.delete_cookie(cookie_name, path="/")
        return response

    @app.get(PREFIX + "/state")
    def state(s=Depends(session)):
        return s["store"].state(s["user_id"])

    @app.get(PREFIX + "/garage-statistics")
    def get_garage_statistics(s=Depends(session)):
        return garage_statistics(s["store"].state(s["user_id"]))

    @app.post(PREFIX + "/mutate")
    def mutate(body: Mutation, s=Depends(session)):
        return s["store"].mutate(s["user_id"], body.model_dump(mode="json"))

    @app.get(PREFIX + "/analytics")
    def get_analytics(
        vehicle_id="",
        start="",
        end="",
        category="",
        kind="",
        currency="",
        distance_unit="",
        volume_unit="",
        consumption_unit="",
        s=Depends(session),
    ):
        if vehicle_id:
            with s["store"].transaction() as c:
                vehicle_access(c, uid(vehicle_id), s["user_id"])
        state = s["store"].state(s["user_id"])
        settings = state.get("settings") or {}
        vehicles = [v for v in state["vehicles"] if not vehicle_id or v["id"] == vehicle_id]
        ids = {v["id"] for v in vehicles}
        if start:
            iso(start)
        if end:
            iso(end)
        if start and end and start > end:
            raise ValueError("Начало периода позже конца")
        active_currency = (currency or settings.get("currency") or "RUB").strip().upper()
        d_unit = distance_unit or settings.get("distance_unit") or "km"
        v_unit = volume_unit or settings.get("volume_unit") or "l"
        c_unit = consumption_unit or settings.get("consumption_unit") or "l_100km"
        if d_unit not in DISTANCE_UNITS:
            raise ValueError("Неизвестные единицы расстояния")
        if v_unit not in VOLUME_UNITS:
            raise ValueError("Неизвестные единицы объёма топлива")
        if c_unit not in CONSUMPTION_UNITS:
            raise ValueError("Неизвестные единицы расхода топлива")
        return analytics(
            vehicles,
            [e for e in state["events"] if e["vehicle_id"] in ids],
            start,
            end,
            category,
            kind,
            active_currency,
            d_unit,
            v_unit,
            c_unit,
        )

    @app.get(PREFIX + "/ownership")
    def get_ownership(vehicle_id: str, month: str, s=Depends(session)):
        active_store = s["store"]
        with active_store.transaction() as c:
            vehicle_access(c, uid(vehicle_id), s["user_id"], write=True)
        return ownership_report(active_store.state(s["user_id"]), vehicle_id, month)

    @app.post(PREFIX + "/import/csv/inspect")
    async def inspect_csv(
        file: UploadFile = File(...), vehicle_id: str = Form(...), s=Depends(session)
    ):
        with s["store"].transaction() as c:
            car, _ = vehicle_access(c, uid(vehicle_id), s["user_id"], write=True)
            settings = c.exec_driver_sql(
                "SELECT settings FROM users WHERE id=?", (s["user_id"],)
            ).scalar_one()
        default_currency = currency(
            json.loads(car["data"]).get("currency") or json.loads(settings or "{}").get("currency")
        )
        return {**inspect_history_csv(await file.read(MAX_CSV + 1)), "default_currency": default_currency}

    @app.post(PREFIX + "/import/csv/preview")
    async def preview_csv(
        file: UploadFile = File(...),
        vehicle_id: str = Form(...),
        mapping: str | None = Form(default=None, max_length=12000),
        s=Depends(session),
    ):
        active_store = s["store"]
        normalized_vehicle_id = uid(vehicle_id)
        with active_store.transaction() as c:
            vehicle_access(c, normalized_vehicle_id, s["user_id"], write=True)
        blob = await file.read(MAX_CSV + 1)
        if mapping is None:
            rows = csv_rows(blob, s["user_id"], vehicle_id)
        else:
            try:
                options = HistoryMapping.model_validate_json(mapping)
            except ValidationError:
                raise ValueError("Проверьте сопоставление колонок CSV") from None
            rows = reviewed_rows(
                mapped_sources(blob, options), s["user_id"], normalized_vehicle_id, options.default_currency
            )
        for row in rows:
            if row.get("error"):
                continue
            existing = active_store.query(
                "SELECT data FROM events WHERE id=? AND vehicle_id=?", (row["id"], vehicle_id)
            )
            if existing:
                if (
                    json.loads(existing[0]["data"]).get("import_fingerprint")
                    == row["data"]["import_fingerprint"]
                ):
                    row["duplicate"] = True
                else:
                    row["error"] = "Внешний ID уже существует с другими данными"
        return {"rows": rows}

    class ImportCommit(BaseModel):
        batch_id: uuid.UUID | None = None
        vehicle_id: uuid.UUID
        rows: list[dict] = Field(min_length=1, max_length=1000)
        confirm_odometer: bool = False
        default_currency: str | None = Field(default=None, pattern=r"^[A-Za-z]{3}$")

    @app.post(PREFIX + "/import/csv/commit")
    def commit_csv(body: ImportCommit, s=Depends(session)):
        vehicle_id, active_store = str(body.vehicle_id), s["store"]
        rows = [
            import_row(source, s["user_id"], vehicle_id, body.default_currency)
            for source in body.rows
        ]
        if (
            any(row["data"].get("odometer") is not None for row in rows)
            and not body.confirm_odometer
        ):
            raise ValueError("Подтвердите исторические показания пробега перед импортом")
        records = []
        with active_store.transaction() as c:
            vehicle_access(c, vehicle_id, s["user_id"], write=True)
            for row in rows:
                existing = c.exec_driver_sql(
                    "SELECT data FROM events WHERE id=? AND vehicle_id=?", (row["id"], vehicle_id)
                ).scalar()
                if existing:
                    data = json.loads(existing)
                    if data.get("import_fingerprint") == row["data"]["import_fingerprint"]:
                        # Switching between import modes or changing defaults must not replay a cost.
                        receipt = c.exec_driver_sql(
                            "SELECT response FROM receipts WHERE owner_id=? AND operation_id=?",
                            (s["user_id"], row["operation_id"]),
                        ).scalar()
                        records.append(
                            json.loads(receipt)["record"] if receipt else {**data, "can_edit": True}
                        )
                        continue
                if body.batch_id:
                    row["data"]["csv_batch_id"] = str(body.batch_id)
                row["data"]["odometer_confirmed"] = row["data"].get("odometer") is not None
                payload = {
                    "operation_id": row["operation_id"],
                    "id": row["id"],
                    "entity": "event",
                    "action": "create",
                    "data": row["data"],
                }
                records.append(active_store.mutate(s["user_id"], payload, connection=c)["record"])
        return {"records": records}

    @app.post(PREFIX + "/ocr")
    async def ocr_file(
        request: Request,
        file: UploadFile = File(...),
        vehicle_id: str = Form(...),
        mode: Literal["receipt", "service", "odometer", "screenshot"] = Form(...),
        page: int = Form(1, ge=1, le=20),
        pages: str = Form("", max_length=60),
        rotation: int = Form(0),
        crop: str = Form("", max_length=200),
        s=Depends(session),
    ):
        vehicle_id = uid(vehicle_id)
        with s["store"].transaction() as c:
            car, role = vehicle_access(c, vehicle_id, s["user_id"])
            if car["deleted"]:
                raise Denied("Автомобиль недоступен")
        throttle(request, bucket="ocr:" + s["user_id"], limit=10)
        content = await file.read(MAX_SOURCE + 1)
        options = {}
        if pages or crop or rotation:
            try:
                options = {
                    "pages": [int(p.strip()) for p in pages.split(",")] if pages else None,
                    "rotation": rotation,
                    "crop": json.loads(crop) if crop else None,
                }
            except (ValueError, TypeError):
                raise ValueError("Проверьте страницы и границы обрезки") from None
        result = await run_in_threadpool(recognize, content, mode, page, **options)
        # A revoked driver must not receive extracted private content after processing.
        with s["store"].transaction() as c:
            car, _ = vehicle_access(c, vehicle_id, s["user_id"])
            if car["deleted"]:
                raise Denied("Автомобиль недоступен")
        return result

    @app.post(PREFIX + "/attachments")
    async def upload(
        file: UploadFile = File(...),
        vehicle_id: str = Form(...),
        event_id: str = Form(""),
        title: str = Form(""),
        document_type: str = Form("Прочее"),
        issued: str = Form(""),
        expires: str = Form(""),
        notes: str = Form(""),
        s=Depends(session),
    ):
        active_store = s["store"]
        vehicle_id = uid(vehicle_id)
        event_id = uid(event_id) if event_id else ""
        with active_store.transaction() as c:
            upload_access(c, vehicle_id, event_id, s["user_id"])
        content, media = normalize_attachment(await file.read(MAX_FILE + 1))
        attachment_id = str(uuid.uuid4())
        filename = attachment_id + ".bin"
        metadata = {
            "title": text(title or file.filename, maximum=200, required=True),
            "original_name": text(file.filename, maximum=200),
            "document_type": text(document_type),
            "issued": iso(issued, True)[:10],
            "expires": iso(expires, True)[:10],
            "notes": text(notes, maximum=4000),
            "media_type": media,
            "size": len(content),
            "sha256": hashlib.sha256(content).hexdigest(),
        }
        with active_store.lock:
            target = active_store.uploads / filename
            target.write_bytes(content)
            try:
                with active_store.transaction() as c:
                    car = upload_access(c, vehicle_id, event_id, s["user_id"])
                    c.exec_driver_sql(
                        "INSERT INTO attachments(id,owner_id,vehicle_id,event_id,filename,data,created_by,visibility) VALUES(?,?,?,?,?,?,?,'owner')",
                        (
                            attachment_id,
                            car["owner_id"],
                            vehicle_id,
                            event_id or None,
                            filename,
                            dumps(metadata),
                            s["user_id"],
                        ),
                    )
            except Exception:
                target.unlink(missing_ok=True)
                raise
        return {
            **metadata,
            "id": attachment_id,
            "vehicle_id": vehicle_id,
            "event_id": event_id,
            "created_by": s["user_id"],
            "visibility": "owner",
            "can_edit": True,
        }

    @app.get(PREFIX + "/attachments/{attachment_id}")
    def get_file(
        attachment_id: str, request: Request, download: bool = False,
        variant: Literal["card"] | None = None, s=Depends(session),
    ):
        active_store = s["store"]
        if variant == "card" and not download:
            # Authorization is rechecked even for conditional/cached requests.
            with active_store.transaction() as c:
                row, _ = attachment_access(c, uid(attachment_id), s["user_id"])
                meta = json.loads(row["data"])
                filename = row["filename"]
            if meta["media_type"] == "image/jpeg":
                target, etag = card_preview(active_store, filename, meta["sha256"])
                headers = {"Cache-Control": "no-store", "ETag": etag}
                if request.headers.get("if-none-match") == etag:
                    return Response(status_code=304, headers=headers)
                return FileResponse(target, media_type="image/webp", headers=headers)
        with active_store.transaction() as c:
            row, _ = attachment_access(c, uid(attachment_id), s["user_id"])
        meta = json.loads(row["data"])
        inline = not download and meta["media_type"] in {"image/jpeg", "application/pdf"}
        return FileResponse(
            active_store.uploads / row["filename"],
            media_type=meta["media_type"],
            headers={
                "Content-Disposition": f"{'inline' if inline else 'attachment'}; filename*=UTF-8''{quote(meta['original_name'] or meta['title'])}"
            },
        )

    @app.patch(PREFIX + "/attachments/{attachment_id}")
    async def update_file(attachment_id: str, request: Request, s=Depends(session)):
        body = await request.json()
        active_store = s["store"]
        with active_store.transaction() as c:
            row, role = attachment_access(c, uid(attachment_id), s["user_id"], write=True)
            if "visibility" in body:
                if role != "owner":
                    raise Denied("Доступом к документу управляет владелец")
                if body["visibility"] not in {"owner", "shared"}:
                    raise ValueError("Неизвестный доступ к документу")
                car, _ = vehicle_access(c, row["vehicle_id"], s["user_id"])
                if (
                    body["visibility"] == "owner"
                    and json.loads(car["data"]).get("photo_id") == attachment_id
                ):
                    raise ValueError(
                        "Обложка доступна всем участникам; сначала уберите её из профиля"
                    )
                c.exec_driver_sql(
                    "UPDATE attachments SET visibility=? WHERE id=?",
                    (body["visibility"], attachment_id),
                )
            meta = json.loads(row["data"])
            for key in ("title", "document_type", "notes", "issued", "expires"):
                if key in body:
                    meta[key] = (
                        iso(body[key], True)[:10]
                        if key in {"issued", "expires"}
                        else text(
                            body[key],
                            maximum=4000 if key == "notes" else 200,
                            required=key == "title",
                        )
                    )
            c.exec_driver_sql(
                "UPDATE attachments SET data=? WHERE id=?", (dumps(meta), attachment_id)
            )
        return {"ok": True}

    @app.delete(PREFIX + "/attachments/{attachment_id}")
    def delete_file(attachment_id: str, s=Depends(session)):
        active_store = s["store"]
        with active_store.lock:
            with active_store.transaction() as c:
                attachment, _ = attachment_access(c, uid(attachment_id), s["user_id"], write=True)
                meta = json.loads(attachment["data"])
                filename = attachment["filename"]
                for row in c.exec_driver_sql(
                    "SELECT id,data FROM vehicles WHERE id=?", (attachment["vehicle_id"],)
                ).mappings():
                    data = json.loads(row["data"])
                    if data.get("photo_id") == attachment_id:
                        data["photo_id"] = ""
                        c.exec_driver_sql(
                            "UPDATE vehicles SET data=?,version=version+1 WHERE id=?",
                            (dumps(data), row["id"]),
                        )
                c.exec_driver_sql("DELETE FROM attachments WHERE id=?", (attachment_id,))
            if Path(filename).name == filename:
                (active_store.uploads / filename).unlink(missing_ok=True)
                key = hashlib.sha256((filename + meta.get("sha256", "") + "card-v1").encode()).hexdigest()
                (active_store.path / "previews" / (key + ".webp")).unlink(missing_ok=True)
        return {"ok": True}

    def real_only(s):
        if s["demo"]:
            raise Denied("Архивы и экспорт доступны в личном гараже. Демо изолировано.")

    @app.get(PREFIX + "/export.json")
    def export_json(s=Depends(session)):
        real_only(s)
        return Response(
            dumps(s["store"].state(s["user_id"])),
            media_type="application/json",
            headers={"Content-Disposition": "attachment; filename=mashina.json"},
        )

    @app.get(PREFIX + "/export.csv")
    def export_csv(readable: bool = False, s=Depends(session)):
        real_only(s)
        state = s["store"].state(s["user_id"])
        buffer = io.StringIO(newline="")
        writer = csv.writer(buffer)
        if readable:
            locale = user_locale(s["store"], s["user_id"])
            units = user_units(s["store"], s["user_id"])
            odo_label = "Пробег, ми" if units["distance_unit"] == "mi" else "Пробег, км"
            labels = ["Дата", "Автомобиль", "Тип", "Категория", "Описание", "Сумма", "Валюта", odo_label]
            writer.writerow([translate(label, locale) for label in labels])
            cars = {car["id"]: car["name"] for car in state["vehicles"]}
            kinds = {"expense": "Расход", "fuel": "Заправка", "maintenance": "Обслуживание и ремонт",
                     "odometer": "Пробег", "note": "Заметка"}
            def safe_cell(value):
                value = str(value or "")
                return "'" + value if value.lstrip().startswith(("=", "+", "-", "@")) or value.startswith(("\t", "\r", "\n")) else value

            for event in state["events"]:
                if event.get("deleted"):
                    continue
                # Category and description are user data, even when identical to a system label.
                writer.writerow([date_label(event["occurred_at"], locale), safe_cell(cars.get(event["vehicle_id"], "")),
                                 translate(kinds.get(event["kind"], event["kind"]), locale),
                                 safe_cell(event.get("category", "")), safe_cell(event.get("description", "")),
                                 number(Decimal(event.get("amount_minor", 0)) / 100, locale, 2),
                                 event.get("currency", "RUB"), event.get("odometer", "")])
            return Response("\ufeff" + buffer.getvalue(), media_type="text/csv; charset=utf-8",
                            headers={"Content-Disposition": "attachment; filename=mashina-readable.csv"})
        writer.writerow(["entity", "id", "vehicle_id", "event_id", "data_json"])
        for entity in (
            "vehicles",
            "events",
            "categories",
            "reminders",
            "attachments",
            "tire_sets",
            "budgets",
            "recurring_costs",
            "body_damages",
        ):
            for record in state[entity]:
                writer.writerow(
                    [
                        entity,
                        record["id"],
                        record.get("vehicle_id", ""),
                        record.get("event_id", ""),
                        dumps(record),
                    ]
                )
        return Response(
            "\ufeff" + buffer.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": "attachment; filename=mashina.csv"},
        )

    def archive_only(s):
        real_only(s)
        with s["store"].transaction() as c:
            require_admin(s, c)

    @app.get(PREFIX + "/backup")
    def backup(s=Depends(session)):
        archive_only(s)
        descriptor, name = tempfile.mkstemp(prefix="download-", suffix=".zip", dir=store.path)
        os.close(descriptor)
        target = Path(name)
        try:
            save_backup(store, target)
            return ArchiveFileResponse(target, media_type="application/zip", filename="mashina-backup.zip")
        except Exception:
            target.unlink(missing_ok=True)
            raise

    @app.post(PREFIX + "/restore")
    def restore(file: UploadFile = File(...), s=Depends(session)):
        archive_only(s)
        if file.size is not None and file.size > MAX_ARCHIVE:
            raise ValueError("Архив превышает 20 ГиБ")
        with store.lock:
            archive_only(s)
            restore_backup(store, file.file)
        return {"ok": True, "login_required": True}

    @app.post(PREFIX + "/restore/stream")
    async def restore_stream(request: Request, s=Depends(session)):
        await run_in_threadpool(archive_only, s)
        if request.headers.get("content-type", "").split(";", 1)[0] != "application/zip":
            raise HTTPException(415, "Нужен ZIP-архив")
        # Stage directly on the persistent data volume, not the small /tmp tmpfs.
        with tempfile.TemporaryDirectory(prefix="restore-upload-", dir=store.path) as work:
            target = Path(work) / "archive.zip"
            received = 0
            with target.open("wb") as output:
                if os.name != "nt":
                    target.chmod(0o600)
                async for chunk in request.stream():
                    received += len(chunk)
                    if received > MAX_ARCHIVE:
                        raise HTTPException(413, "Архив превышает 20 ГиБ")
                    await run_in_threadpool(output.write, chunk)

            def apply_archive():
                with store.lock:
                    archive_only(s)
                    restore_backup(store, target)

            await run_in_threadpool(apply_archive)
        return {"ok": True, "login_required": True}

    install_notifications(app, session, throttle)
    from backend.renewal_schedule import install_renewal_calendar

    install_renewal_calendar(app, session)
    install_bank(app, session, throttle)
    install_import_profiles(app, session)
    install_history_undo(app, session)
    install_receipt_inbox(app, session)
    install_machine(app, session)

    install_accounts(app, session, HASHER, login_response, throttle)
    install_scheduled_backups(app, session, scheduled_backups)
    install_vin_lookup(app, session, throttle)

    @app.post(PREFIX + "/vehicles/{vehicle_id}/sale-report")
    def sale_report(vehicle_id: str, body: ReportOptions, request: Request, s=Depends(session)):
        throttle(request, "sale-report", 12)
        if not RENDER_LOCK.acquire(blocking=False):
            raise HTTPException(
                429, "Другой отчёт ещё готовится. Повторите через несколько секунд."
            )
        try:
            snapshot = report_snapshot(s["store"], s["user_id"], uid(vehicle_id), body, s["demo"])
            blob = render_report(snapshot)
        finally:
            RENDER_LOCK.release()
        return Response(
            blob,
            media_type="application/pdf",
            headers={"Content-Disposition": "attachment; filename=mashina-sale-report.pdf"},
        )

    frontend = Path(__file__).resolve().parents[1] / "frontend" / "dist"
    if frontend.exists():
        app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
    return app


app = create_app()
