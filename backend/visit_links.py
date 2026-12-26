"""Atomic maintenance links. References stay on their owning schedule or reminder."""

import copy
from datetime import date, datetime, timedelta
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend.access import vehicle_access
from backend.domain import normalize_reminder
from backend.storage import Conflict, dumps, row_data


class Choice(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    selected: bool = Field(strict=True)


class ReminderChoice(Choice):
    version: int = Field(strict=True, ge=1)


class VisitLinks(BaseModel):
    model_config = ConfigDict(extra="forbid")
    vehicle_version: int | None = Field(default=None, strict=True, ge=1)
    schedules: list[Choice] = Field(default_factory=list, max_length=150)
    reminders: list[ReminderChoice] = Field(default_factory=list, max_length=150)


def retain_history(reminder, prior, action):
    """Only visits can add links. A manual reset takes precedence over old history."""
    reminder.pop("visit_history", None)
    if not prior or "visit_history" not in prior or action == "complete":
        return
    manual = ("due_date", "due_odometer", "repeat_days", "repeat_km", "completed_at")
    if reminder.get("warranty_id") or reminder.get("renewal_schedule"):
        return
    if all(reminder.get(k) == prior.get(k) for k in manual):
        reminder["visit_history"] = prior["visit_history"]


def _write(c, table, actor, old, updated):
    if old == updated:
        return
    updated["version"] = old["version"] + 1
    raw = dumps(updated)
    c.exec_driver_sql(
        f"UPDATE {table} SET data=?, version=? WHERE id=?",
        (raw, updated["version"], updated["id"]),
    )
    c.exec_driver_sql(
        """INSERT INTO audit(owner_id,entity_id,action,occurred_at,before_data,after_data)
           VALUES(?,?,?,?,?,?)""",
        (actor, updated["id"], "update", datetime.now().isoformat(), dumps(old), raw),
    )


def _set_link(ids, identity, selected):
    if selected and identity not in ids:
        if len(ids) >= 500:
            raise ValueError("Проверьте поля и интервалы обслуживания")
        ids.append(identity)
    elif not selected and identity in ids:
        ids.remove(identity)


def _schedules(c, actor, car, event, choices):
    if car["version"] != choices.vehicle_version:
        raise Conflict("Запись изменена на другом устройстве. Выберите версию для сохранения.")
    updated = copy.deepcopy(car)
    plans = {p["id"]: p for p in updated.get("care", {}).get("schedules", [])}
    for choice in choices.schedules:
        plan = plans.get(str(choice.id))
        if not plan:
            raise ValueError("Проверьте поля и интервалы обслуживания")
        if choice.selected and plan.get("km") and event["odometer"] is None:
            raise ValueError(
                "Для повторения ТО по километрам укажите подтверждённый пробег при выполнении."
            )
        _set_link(plan.setdefault("event_ids", []), event["id"], choice.selected)
    _write(c, "vehicles", actor, car, updated)


def _recalculate(c, reminder):
    history = reminder["visit_history"]
    latest = (
        c.exec_driver_sql(
            """SELECT data, id, deleted, version, vehicle_id FROM events
           WHERE vehicle_id=? AND deleted=0
             AND id IN (SELECT value FROM json_each(?))
             AND json_extract(data, '$.kind')='maintenance'
           ORDER BY json_extract(data,'$.occurred_at') DESC,
                    json_extract(data,'$.odometer') DESC, id DESC LIMIT 1""",
            (reminder["vehicle_id"], dumps(history["event_ids"])),
        )
        .mappings()
        .first()
    )
    if not latest:
        reminder.update(history["baseline"])
        if not history["event_ids"]:
            reminder.pop("visit_history")
        return
    visit = row_data(dict(latest))
    done = date.fromisoformat(visit["occurred_at"][:10])
    km, days = reminder.get("repeat_km"), reminder.get("repeat_days")
    if not (km or days):
        reminder["completed_at"] = done.isoformat()
        return
    if km and visit["odometer"] is None:
        raise ValueError(
            "Для повторения ТО по километрам укажите подтверждённый пробег при выполнении."
        )
    try:
        reminder["due_date"] = (done + timedelta(days=days)).isoformat() if days else ""
    except OverflowError:
        raise ValueError("Укажите корректную дату") from None
    reminder["due_odometer"] = visit["odometer"] + km if km else None
    reminder["completed_at"] = ""


def apply_visit_links(c, actor, event, before, raw):
    """Runs after writing the event in the same transaction, before recording the receipt."""
    if raw is not None and (event["kind"] != "maintenance" or event["deleted"]):
        raise ValueError("Итог визита относится к записи обслуживания")
    recalculate = (
        before
        and before["kind"] == "maintenance"
        and any(
            before.get(k) != event.get(k) for k in ("deleted", "occurred_at", "odometer", "kind")
        )
    )
    if raw is None and not recalculate:
        return
    try:
        choices = VisitLinks.model_validate(raw if raw is not None else {})
    except ValidationError:
        raise ValueError("Проверьте данные визита на СТО") from None
    changes = {str(r.id): r for r in choices.reminders}
    if len(changes) != len(choices.reminders) or len({s.id for s in choices.schedules}) != len(
        choices.schedules
    ):
        raise ValueError("Проверьте данные визита на СТО")
    vehicle_id, identity = event["vehicle_id"], event["id"]
    rows = (
        c.exec_driver_sql(
            """SELECT * FROM reminders WHERE vehicle_id=? AND
           (id IN (SELECT value FROM json_each(?)) OR EXISTS
           (SELECT 1 FROM json_each(reminders.data, '$.visit_history.event_ids') WHERE value=?))""",
            (vehicle_id, dumps(list(changes)), identity),
        )
        .mappings()
        .all()
    )
    if not choices.schedules and not changes and not rows:
        return
    car = row_data(vehicle_access(c, vehicle_id, actor, write=True)[0])
    if choices.schedules:
        _schedules(c, actor, car, event, choices)
    for row in rows:
        existing = row_data(dict(row))
        choice = changes.pop(existing["id"], None)
        if choice:
            if existing["version"] != choice.version:
                raise Conflict(
                    "Запись изменена на другом устройстве. Выберите версию для сохранения."
                )
            if (
                existing["deleted"]
                or existing.get("renewal_schedule")
                or existing.get("warranty_id")
                or (choice.selected and (not existing["enabled"] or existing.get("completed_at")))
            ):
                raise ValueError("Проверьте данные визита на СТО")
        updated = copy.deepcopy(existing)
        if choice:
            history = updated.setdefault(
                "visit_history",
                {
                    "baseline": {
                        "due_date": existing.get("due_date", ""),
                        "due_odometer": existing.get("due_odometer"),
                        "completed_at": existing.get("completed_at", ""),
                    },
                    "event_ids": [],
                },
            )
            if choice.selected and updated.get("repeat_km") and event.get("odometer") is None:
                raise ValueError(
                    "Для повторения ТО по километрам укажите подтверждённый пробег при выполнении."
                )
            _set_link(history["event_ids"], identity, choice.selected)
        _recalculate(c, updated)
        _write(c, "reminders", actor, existing, normalize_reminder(updated))
    if changes:
        raise ValueError("Проверьте данные визита на СТО")
