"""Versioned vehicle care data. Financial amounts here are references or estimates."""

import json
from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, StringConstraints, ValidationError, model_validator

from backend.access import attachment_access
from backend.garage_details import Name, OwnershipRecord

Distance = Annotated[int, Field(strict=True, ge=0, le=3000000)]
Interval = Annotated[int, Field(strict=True, ge=1, le=3000000)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1500)]


class Identified(OwnershipRecord):
    id: UUID
    name: Name


class Specification(Identified):
    value: Text


class Priced(Identified):
    cost_minor: int | None = Field(default=None, strict=True, ge=0, le=10**12)
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")

    @model_validator(mode="after")
    def check_price(self):
        if self.cost_minor is not None and not self.currency:
            raise ValueError("currency")
        return self


class Schedule(Priced):
    months: int | None = Field(default=None, strict=True, ge=1, le=600)
    km: Interval | None = None
    event_ids: list[UUID] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def check_schedule(self):
        if not (self.months or self.km) or len(set(self.event_ids)) != len(self.event_ids):
            raise ValueError("interval or events")
        return self


class Part(Priced):
    manufacturer: Short = ""
    number: Short = ""
    event_id: UUID
    supply_id: UUID | None = None
    slot: Name


class Journal(OwnershipRecord):
    date: date
    text: Text


class Documented(Priced):
    files: list[UUID] = Field(default_factory=list, max_length=20)
    history: list[Journal] = Field(default_factory=list, max_length=100)


class Warranty(Documented):
    event_id: UUID
    part_id: UUID | None = None
    until: date | None = None
    km: Interval | None = None

    @model_validator(mode="after")
    def check_limit(self):
        if not (self.until or self.km):
            raise ValueError("limit")
        return self


class Fault(Documented):
    date: date
    symptoms: Text
    system: Name
    priority: Literal["low", "normal", "high"]
    status: Literal["open", "diagnosis", "waiting", "fixed"]
    concern_id: UUID | None = None
    repair_id: UUID | None = None
    previous_id: UUID | None = None


class TopUp(Identified):
    date: date
    odometer: Distance
    ml: Interval
    threshold_ml: Interval | None = None
    event_id: UUID | None = None
    supply_id: UUID | None = None


class Care(OwnershipRecord):
    specs: list[Specification] = Field(default_factory=list, max_length=150)
    schedules: list[Schedule] = Field(default_factory=list, max_length=150)
    parts: list[Part] = Field(default_factory=list, max_length=1000)
    warranties: list[Warranty] = Field(default_factory=list, max_length=500)
    faults: list[Fault] = Field(default_factory=list, max_length=500)
    fluids: list[TopUp] = Field(default_factory=list, max_length=2000)


def event_links(care):
    for plan in care.schedules:
        for event in plan.event_ids:
            yield plan.id, event, "maintenance"
    for item in [*care.parts, *care.warranties]:
        yield item.id, item.event_id, "maintenance"
    for fault in care.faults:
        if fault.repair_id:
            yield fault.id, fault.repair_id, "maintenance"
        if fault.concern_id:
            yield fault.id, fault.concern_id, "concern"
    for fluid in care.fluids:
        if fluid.event_id:
            yield fluid.id, fluid.event_id, "cost"


def normalize_care(connection, vehicle_id, actor, data, before):
    try:
        care = Care.model_validate(data["care"])
        old = Care.model_validate(before.get("care", {}))
    except ValidationError:
        raise ValueError("Проверьте поля и интервалы обслуживания") from None
    ids = [row.id for key in Care.model_fields for row in getattr(care, key)]
    if len(set(ids)) != len(ids):
        raise ValueError("Повтор записи обслуживания")
    new_links = set(event_links(care)) - set(event_links(old))
    if new_links:
        rows = connection.exec_driver_sql(
            """SELECT id, data FROM events WHERE vehicle_id=? AND deleted=0
               AND id IN (SELECT value FROM json_each(?))""",
            (vehicle_id, json.dumps(list({str(link[1]) for link in new_links}))),
        )
        events = {key: json.loads(raw) for key, raw in rows}
        for _, identity, kind in new_links:
            event = events.get(str(identity), {})
            allowed = {
                "maintenance": {"maintenance"},
                "concern": {"note"},
                "cost": {"maintenance", "expense"},
            }
            if event.get("kind") not in allowed[kind] or (
                kind == "concern" and not event.get("service_concern")
            ):
                raise ValueError("Выберите подходящую запись этого автомобиля")
    previous_files = {(row.id, file) for row in old.faults + old.warranties for file in row.files}
    for row in care.warranties + care.faults:
        for file in row.files:
            if (row.id, file) not in previous_files:
                attachment, _ = attachment_access(connection, str(file), actor)
                if attachment["vehicle_id"] != vehicle_id:
                    raise ValueError("Выберите файл этого автомобиля")
    parts = {p.id: p.event_id for p in care.parts}
    for warranty in care.warranties:
        if warranty.part_id and parts.get(warranty.part_id) != warranty.event_id:
            raise ValueError("Проверьте установку гарантийной детали")
    faults = {f.id: f.previous_id for f in care.faults}
    for key in faults:
        seen = set()
        while key:
            if key in seen or key not in faults:
                raise ValueError("Проверьте предыдущую неисправность")
            seen.add(key)
            key = faults[key]
    supplies = {s["id"] for s in data.get("garage_details", {}).get("supplies", [])}
    previous_stock = {(r.id, r.supply_id) for r in old.parts + old.fluids}
    for row in care.parts + care.fluids:
        if (
            row.supply_id
            and str(row.supply_id) not in supplies
            and (row.id, row.supply_id) not in previous_stock
        ):
            raise ValueError("Выберите расходник этого автомобиля")
    return care.model_dump(mode="json", exclude_none=True)


def project_warranty(c, vehicle_id, reminder, *, creating=False):
    """Derive both limits from current data even after a repair is corrected."""
    identity = reminder.get("warranty_id")
    if not identity:
        return reminder
    if not isinstance(identity, str) or reminder.get("renewal_schedule"):
        raise ValueError("Проверьте гарантию")
    raw = c.exec_driver_sql("SELECT data FROM vehicles WHERE id=?", (vehicle_id,)).scalar_one()
    warranties = json.loads(raw).get("care", {}).get("warranties", [])
    warranty = next((w for w in warranties if w["id"] == identity), None)
    if warranty:
        raw = c.exec_driver_sql(
            "SELECT data FROM events WHERE vehicle_id=? AND id=? AND deleted=0",
            (vehicle_id, warranty["event_id"]),
        ).scalar()
        event = json.loads(raw) if raw else {}
        reading = event.get("odometer")
        distance = warranty.get("km")
        deadline = reading + distance if reading is not None and distance else None
        if event.get("kind") == "maintenance" and (warranty.get("until") or deadline):
            return {
                **reminder,
                "due_date": warranty.get("until", ""),
                "due_odometer": deadline,
                "repeat_km": 0,
                "repeat_days": 0,
            }
    if creating:
        raise ValueError("Проверьте гарантию и пробег при установке")
    return {**reminder, "enabled": False}
