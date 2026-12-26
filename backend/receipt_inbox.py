"""Confirm a local receipt or resume an event upload without repeating the charge."""

import hashlib
import json
from typing import Literal
from uuid import UUID, uuid4

from fastapi import Depends, File, Form, UploadFile
from starlette.concurrency import run_in_threadpool

from backend.access import mutation_access, upload_access
from backend.attachment_media import MAX_FILE, normalize_attachment
from backend.domain import text
from backend.output_locale import translate, user_locale
from backend.storage import Conflict, dumps

PREFIX = "/api/v1/receipt-inbox/confirm"


def _save_file(store, owner, vehicle_id, event_id, draft_id, raw, original_name, document_type, operation=None):
    content_hash = hashlib.sha256(raw).hexdigest()
    digest = hashlib.sha256(dumps({
        "event_id": event_id, "vehicle_id": vehicle_id, "name": original_name,
        "type": document_type, "sha256": content_hash,
    }).encode()).hexdigest()
    content, media = normalize_attachment(raw)
    if operation and media != "image/jpeg":
        raise ValueError("Выберите фотографию чека в формате JPEG, PNG или WebP")
    attachment_id = str(uuid4())
    filename = attachment_id + ".bin"
    target = store.uploads / filename
    metadata = {
        "title": original_name,
        "original_name": original_name,
        "document_type": document_type,
        "issued": "",
        "expires": "",
        "notes": "",
        "media_type": media,
        "size": len(content),
        "sha256": hashlib.sha256(content).hexdigest(),
    }
    with store.lock:
        try:
            with store.transaction() as c:
                prior = c.exec_driver_sql(
                    "SELECT payload_hash,response FROM receipts WHERE owner_id=? AND operation_id=?",
                    (owner, draft_id),
                ).first()
                if operation:
                    # Preserve retries of pre-1.24 expense drafts, whose fingerprints
                    # covered only the event. New drafts also bind the original photo.
                    legacy = hashlib.sha256(dumps(operation).encode()).hexdigest()
                    if not prior or prior[0] != legacy:
                        operation = {**operation, "receipt_sha256": content_hash}
                    result = store.mutate(owner, operation, connection=c)
                car = upload_access(c, vehicle_id, event_id, owner)
                if prior:
                    if not operation and prior[0] != digest:
                        raise Conflict("Этот идентификатор операции уже использован с другими данными")
                    return json.loads(prior[1])
                if not operation:
                    result = {"attachment_id": attachment_id}
                    c.exec_driver_sql(
                        "INSERT INTO receipts VALUES(?,?,?,?)", (owner, draft_id, digest, dumps(result))
                    )
                target.write_bytes(content)
                c.exec_driver_sql(
                    """INSERT INTO attachments
                    (id,owner_id,vehicle_id,event_id,filename,data,created_by,visibility)
                    VALUES(?,?,?,?,?,?,?,'owner')""",
                    (attachment_id, car["owner_id"], vehicle_id, event_id, filename, dumps(metadata), owner),
                )
        except Exception:
            target.unlink(missing_ok=True)
            raise
    return result


def install_receipt_inbox(app, session):
    @app.post("/api/v1/receipt-inbox/attach")
    async def attach_file(
        draft_id: UUID = Form(...),
        vehicle_id: UUID = Form(...),
        event_id: UUID = Form(...),
        document_type: str = Form("Чек", max_length=100),
        file: UploadFile = File(...),
        s=Depends(session),
    ):
        store, owner = s["store"], s["user_id"]
        with store.transaction() as c:
            upload_access(c, str(vehicle_id), str(event_id), owner)
        return await run_in_threadpool(
            _save_file, store, owner, str(vehicle_id), str(event_id), str(draft_id),
            await file.read(MAX_FILE + 1), text(file.filename, maximum=200, required=True),
            text(document_type, required=True),
        )

    @app.post(PREFIX)
    async def confirm_receipt(
        draft_id: UUID = Form(...),
        vehicle_id: UUID = Form(...),
        occurred_at: str = Form(..., max_length=10),
        amount: str = Form(..., max_length=24),
        currency: str = Form(..., pattern=r"^[A-Za-z]{3}$"),
        category: str = Form("", max_length=300),
        description: str = Form("", max_length=4000),
        kind: Literal["expense", "fuel", "maintenance"] = Form("expense"),
        odometer: str = Form("", max_length=12),
        liters: str = Form("", max_length=24),
        station: str = Form("", max_length=300),
        fuel: str = Form("", max_length=300),
        full: bool = Form(False),
        gap: bool = Form(False),
        file: UploadFile = File(...),
        s=Depends(session),
    ):
        owner = s["user_id"]
        store = s["store"]
        data = {
            "vehicle_id": str(vehicle_id), "kind": kind, "occurred_at": occurred_at,
            "amount": amount, "currency": currency, "category": category, "description": description,
        }
        if kind in {"maintenance", "fuel"}:
            data["odometer"] = odometer
        if kind == "fuel":
            data.update(liters=liters, station=station, fuel=fuel, full=full, gap=gap)
        operation = {
            "operation_id": str(draft_id), "id": str(draft_id), "entity": "event",
            "action": "create", "data": data,
        }
        with store.transaction() as c:
            mutation_access(c, owner, "event", "create", operation["id"], data)
        original_name = text(file.filename, maximum=200) or translate("Чек", user_locale(store, owner))
        return await run_in_threadpool(
            _save_file, store, owner, str(vehicle_id), str(draft_id), str(draft_id),
            await file.read(MAX_FILE + 1), original_name, "Чек", operation,
        )
