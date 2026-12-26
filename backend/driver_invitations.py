"""Single-use, vehicle-scoped driver invitations.

Invitations use the existing expiring session store. Normal session lookups always
use a 64-character hexadecimal SHA-256 digest; the non-hex prefix makes these
rows impossible to use as browser sessions. For these rows csrf is a vehicle id,
not a CSRF token. Password resets, account suspension and restore remove both.
"""

from contextlib import contextmanager
import hashlib
import secrets
import time
import uuid

from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.exc import IntegrityError

from backend.access import vehicle_access
from backend.output_locale import Locale
from backend.storage import Conflict, Denied, dumps, uid

PREFIX = "driver-invite:"
INVALID = "Приглашение недействительно или истекло."


class InvitationCode(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)
    code: str = Field(min_length=32, max_length=32, pattern=r"^[a-zA-Z0-9_-]+$")


class Join(InvitationCode):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=12, max_length=256)
    locale: Locale = "ru"


def _key(code):
    return PREFIX + hashlib.sha256(code.encode()).hexdigest()


def invitation_expiry(c, vehicle):
    row = c.exec_driver_sql(
        "SELECT expires FROM sessions WHERE token_hash LIKE ? AND csrf=? AND expires>?",
        (PREFIX + "%", vehicle, int(time.time())),
    ).first()
    return row[0] if row else None


def _remove(c, vehicle):
    c.exec_driver_sql(
        "DELETE FROM sessions WHERE token_hash LIKE ? AND csrf=?", (PREFIX + "%", vehicle)
    )


def install_invitations(app, session, hasher, login_response, throttle, audit, require_admin):
    path = "/api/v1/vehicles/{vehicle_id}/invitation"

    @app.post(path)
    def create(vehicle_id: str, request: Request, s=Depends(session)):
        throttle(request, "invite-create", 20)
        vehicle = uid(vehicle_id)
        with s["store"].transaction() as c:
            c.exec_driver_sql("BEGIN IMMEDIATE")
            require_admin(s, c)
            car, _ = vehicle_access(c, vehicle, s["user_id"], write=True)
            if car["deleted"]:
                raise Denied("Запись недоступна")
            _remove(c, vehicle)
            code = secrets.token_urlsafe(24)
            expires = int(time.time()) + 86400
            c.exec_driver_sql(
                "INSERT INTO sessions(token_hash,user_id,csrf,expires) VALUES(?,?,?,?)",
                (_key(code), s["user_id"], vehicle, expires),
            )
            audit(c, s["user_id"], vehicle, "driver_invite", {"expires": expires})
        return {"code": code, "expires": expires}

    @app.delete(path)
    def revoke(vehicle_id: str, s=Depends(session)):
        vehicle = uid(vehicle_id)
        with s["store"].transaction() as c:
            c.exec_driver_sql("BEGIN IMMEDIATE")
            require_admin(s, c)
            vehicle_access(c, vehicle, s["user_id"], write=True)
            _remove(c, vehicle)
            audit(c, s["user_id"], vehicle, "driver_invite_revoke", {})
        return {"ok": True}

    def redeem(store, body, actor=None):
        with store.transaction() as c:
            c.exec_driver_sql("BEGIN IMMEDIATE")
            key = _key(body.code)
            invitation = c.exec_driver_sql(
                """SELECT csrf, user_id FROM sessions JOIN users ON users.id=sessions.user_id
                   WHERE token_hash=? AND expires>? AND is_admin=1 AND disabled=0""",
                (key, int(time.time())),
            ).first()
            if not invitation:
                raise Denied(INVALID)
            vehicle, issuer = invitation
            try:
                car, _ = vehicle_access(c, vehicle, issuer, write=True)
            except Denied:
                raise Denied(INVALID) from None
            if car["deleted"]:
                raise Denied(INVALID)
            # Roll back consumption as well as account creation on every failure.
            c.exec_driver_sql("DELETE FROM sessions WHERE token_hash=?", (key,))
            if actor is None:
                username = body.username.strip()
                if (
                    len(username) < 3
                    or not username.isprintable()
                    or body.password == body.code
                    or body.code in username
                ):
                    raise ValueError("Проверьте введённые данные.")
                actor = str(uuid.uuid4())
                try:
                    c.exec_driver_sql(
                        "INSERT INTO users(id,username,password_hash,is_admin,settings) VALUES(?,?,?,0,?)",
                        (
                            actor,
                            username,
                            hasher.hash(body.password),
                            dumps({"locale": body.locale}),
                        ),
                    )
                except IntegrityError:
                    raise Conflict("Такое имя пользователя уже занято") from None
                audit(c, issuer, actor, "account_create", {"username": username})
            else:
                if not c.exec_driver_sql(
                    "SELECT 1 FROM users WHERE id=? AND disabled=0", (actor,)
                ).first():
                    raise Denied("Учётная запись отключена")
                if (
                    actor == car["owner_id"]
                    or c.exec_driver_sql(
                        "SELECT 1 FROM vehicle_access WHERE vehicle_id=? AND user_id=?",
                        (vehicle, actor),
                    ).first()
                ):
                    raise Conflict("У вас уже есть доступ к этому автомобилю.")
            c.exec_driver_sql(
                "INSERT INTO vehicle_access(vehicle_id,user_id,role) VALUES(?,?,'driver')",
                (vehicle, actor),
            )
            audit(c, issuer, vehicle, "driver_invite_accept", {"user_id": actor, "role": "driver"})
        return actor

    @app.post("/api/v1/invitations/accept")
    def accept(body: InvitationCode, request: Request, s=Depends(session)):
        throttle(request, "invite-claim")
        if s["demo"]:
            raise Denied(INVALID)
        redeem(s["store"], body, s["user_id"])
        return {"ok": True}

    @app.post("/api/v1/invitations/join")
    def join(body: Join, request: Request):
        throttle(request, "invite-claim")
        # Never replace an active browser or demo session. A stale cookie is harmless.
        try:
            with contextmanager(session)(request):
                raise Denied(INVALID)
        except HTTPException as error:
            if error.status_code != 401:
                raise
        actor = redeem(app.state.store, body)
        return login_response(actor, body.username.strip())
