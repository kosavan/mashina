"""Atomic undo/restore of unmodified CSV rows, scoped to their importing owner."""

import json
from typing import Literal
from uuid import UUID, uuid5

from fastapi import Depends
from pydantic import BaseModel, Field

from backend.access import vehicle_access
from backend.storage import Conflict

CHANGED = "Записи изменились или используются в других разделах. Импорт сохранён целиком."


class BatchAction(BaseModel):
    vehicle_id: UUID
    batch_id: UUID
    ids: list[UUID] = Field(min_length=1, max_length=1000)
    action: Literal["delete", "restore"]


def _check_links(c, vehicle, car, ids):
    for statement in (
        "SELECT event_id FROM attachments WHERE vehicle_id=?",
        "SELECT event_id FROM bank_ledger WHERE vehicle_id=?",
    ):
        if any(row[0] in ids for row in c.exec_driver_sql(statement, (vehicle,))):
            raise Conflict(CHANGED)
    links = [car["data"]]
    for table in ("body_damages", "reminders"):
        links.extend(
            row[0] for row in c.exec_driver_sql(
                f"SELECT data FROM {table} WHERE vehicle_id=? AND deleted=0", (vehicle,)
            )
        )
    joined = "\n".join(links)
    if any(key in joined for key in ids):
        raise Conflict(CHANGED)


def install_history_undo(app, session):
    @app.post("/api/v1/import/csv/batch")
    def change_batch(body: BatchAction, s=Depends(session)):
        actor, store = s["user_id"], s["store"]
        vehicle, batch = str(body.vehicle_id), str(body.batch_id)
        keys = {str(key) for key in body.ids}
        restoring = body.action == "restore"
        with store.transaction() as c:
            car, _ = vehicle_access(c, vehicle, actor, write=True)
            rows = c.exec_driver_sql(
                """SELECT e.id,e.version,e.deleted,e.data,r.response
                   FROM events e JOIN receipts r
                   ON r.owner_id=e.created_by AND r.operation_id=e.id
                   WHERE e.created_by=? AND e.vehicle_id=?
                   AND json_extract(r.response, '$.record.csv_batch_id')=? LIMIT 1001""",
                (actor, vehicle, batch),
            ).mappings().all()
            if keys != {row["id"] for row in rows} or len(keys) != len(body.ids):
                raise Conflict(CHANGED)
            _check_links(c, vehicle, car, keys)
            for row in rows:
                expected = 2 if restoring else 1
                if row["version"] not in (expected, expected + 1):
                    raise Conflict(CHANGED)
                original = json.loads(row["response"])["record"]
                if not original.get("import_fingerprint") or original["id"] != row["id"]:
                    raise Conflict(CHANGED)
                key = row["id"]
                undo_id = str(uuid5(body.batch_id, f"undo:{key}"))
                op = str(uuid5(body.batch_id, f"restore:{key}")) if restoring else undo_id
                if restoring and not c.exec_driver_sql(
                    "SELECT 1 FROM receipts WHERE owner_id=? AND operation_id=?", (actor, undo_id)
                ).first():
                    raise Conflict(CHANGED)
                # Store.mutate replays the operation receipt before checking version.
                # A different edit to even one record rolls back this entire transaction.
                store.mutate(
                    actor,
                    {
                        "entity": "event",
                        "id": key,
                        "operation_id": op,
                        "action": body.action,
                        "expected_version": 2 if restoring else 1,
                        "data": {},
                    },
                    connection=c,
                )
        return {"count": len(keys), "action": body.action}
