"""Vehicle telemetry exposed to authorized local clients."""

from calendar import monthrange
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from uuid import uuid5, NAMESPACE_URL
from pydantic import Field

from backend.domain import reminder_status
from backend.machine_access import mutate_machine
from backend.machine_models import MutationInput, StrictInput
from backend.storage import row_data, Denied


class Reading(StrictInput):
    value: int = Field(ge=0, le=3000000)
    unit: Literal["km", "mi"]
    measured_at: str = Field(max_length=40)


def ingest(c, store, key, vehicle_id, body):
    if (
        c.exec_driver_sql(
            "SELECT count(*) FROM machine_vehicle_grants WHERE credential_id=?", (key["id"],)
        ).scalar()
        != 1
    ):
        raise Denied("Выберите ключ для одного автомобиля")
    stamp = datetime.fromisoformat(body.measured_at.replace("Z", "+00:00"))
    if not stamp.tzinfo or stamp > datetime.now(timezone.utc) or stamp.year < 1900:
        raise ValueError("Укажите фактическое время замера с часовым поясом")
    when = stamp.astimezone(timezone.utc).isoformat(timespec="seconds")
    km = body.value
    if body.unit == "mi":
        km = int((Decimal(km) * Decimal("1.609344")).to_integral_value(rounding=ROUND_HALF_UP))
    if km > 3000000:
        raise ValueError("Пробег превышает 3 000 000 км")
    identity = str(uuid5(NAMESPACE_URL, f"mashina:reading:{vehicle_id}:{when}"))
    change = MutationInput(
        operation_id=identity,
        id=identity,
        entity="event",
        action="upsert",
        data={"kind": "odometer", "occurred_at": when, "odometer": km},
    )
    return mutate_machine(c, store, key, vehicle_id, change)


def dashboard(c, car, km):
    vehicle = (car["id"],)
    fuel = c.exec_driver_sql(
        """SELECT json_extract(data,'$.occurred_at') FROM events
        WHERE vehicle_id=? AND deleted=0 AND json_extract(data,'$.kind')='fuel'
        ORDER BY 1 DESC, CAST(json_extract(data,'$.odometer') AS INTEGER) DESC LIMIT 1""",
        vehicle,
    ).scalar()
    tasks = []
    for row in c.exec_driver_sql(
        "SELECT * FROM reminders WHERE vehicle_id=? AND deleted=0", vehicle
    ).mappings():
        r = row_data(row)
        status = reminder_status(r, km)
        if status["status"] not in ("completed", "disabled"):
            tasks.append(
                (
                    r["title"],
                    status["remaining_days"],
                    status["remaining_km"],
                    status["status"] == "overdue",
                )
            )
    today = date.today()
    plans = (car.get("care") or {}).get("schedules", [])
    if plans:
        history = {
            row["id"]: row
            for row in c.exec_driver_sql(
                """
            SELECT id,json_extract(data,'$.occurred_at') AS stamp,json_extract(data,'$.odometer') AS km
            FROM events WHERE vehicle_id=? AND deleted=0 AND json_extract(data,'$.kind')='maintenance'
            AND substr(json_extract(data,'$.occurred_at'),1,10)<=?""",
                (car["id"], today.isoformat()),
            ).mappings()
        }
        for plan in plans:
            last = max(
                (history[i] for i in plan["event_ids"] if i in history),
                key=lambda e: (e["stamp"], e["km"] if e["km"] is not None else -1),
                default=None,
            )
            if not last:
                continue
            days = distance = None
            if plan.get("months"):
                start = date.fromisoformat(last["stamp"][:10])
                year, month = divmod(start.year * 12 + start.month - 1 + plan["months"], 12)
                due = date(year, month + 1, min(start.day, monthrange(year, month + 1)[1]))
                days = (due - today).days
            if plan.get("km") and last["km"] is not None:
                distance = last["km"] + plan["km"] - km
            if days is not None or distance is not None:
                tasks.append((plan["name"], days, distance, (days or 0) < 0 or (distance or 0) < 0))

    def priority(task):
        name, days, distance, late = task
        return (
            not late,
            min(
                days if days is not None else float("inf"),
                distance * 30 / 1000 if distance is not None else float("inf"),
            ),
            name,
        )

    nearest = min(tasks, key=priority, default=(None, None, None, False))
    return {
        "odometer": km,
        "next_service": nearest[0],
        "remaining_days": nearest[1],
        "remaining_km": nearest[2],
        "overdue": sum(t[3] for t in tasks),
        "last_fill": fuel[:10] if fuel else None,
    }
