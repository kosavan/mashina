"""Read one vehicle from Fuelio's sectioned CSV. See fuel.io/attachments/sample-file.csv."""

import csv
import hashlib
import io
import json
import re
from decimal import Decimal, ROUND_HALF_UP

from backend.domain import decimal

COLUMNS = [
    "external_id", "occurred_at", "kind", "amount", "description", "category",
    "odometer", "liters", "full", "gap", "station", "fuel", "currency",
]
ERROR = "Проверьте CSV Fuelio. Нужен экспорт одной машины с одним баком."


def _key(value: str) -> str:
    return re.sub(r"[\s_-]+", "", value.lower().partition("(")[0])


def _header(row: list[str]) -> list[str]:
    if len(row) > 50 or any(len(field) > 120 or not field.strip() for field in row):
        raise ValueError(ERROR)
    fields = [_key(field) for field in row]
    if len(set(fields)) != len(fields):
        raise ValueError(ERROR)
    return fields


def _units(row: list[str]) -> str:
    fields = dict(zip(_header(row), row))
    odo = fields.get("odo", fields.get("odometer", "")).lower()
    fuel = fields.get("fuel", fields.get("fuelamount", "")).lower()
    distance = "mi" if re.search(r"\b(mi|miles?)\b", odo) else "km"
    volume = "l"
    if "gal" in fuel:
        volume = "uk" if "uk" in fuel or "imp" in fuel else "us"
    return f"{distance}_{volume}"


def _normalize(section: str, data: dict, categories: dict) -> list[str]:
    is_fuel = section == "log"
    odo = data.get("odo", data.get("odometer", ""))
    notes = data.get("notes", "")
    date = data.get("data") or data.get("date", "")
    if data.get("time") and " " not in date and "T" not in date:
        date += " " + data["time"]
    entry = {
        "occurred_at": date,
        "odometer": odo,
        "description": notes,
        "kind": "fuel" if is_fuel else "expense",
        "currency": data.get("currency", ""),
    }
    if is_fuel:
        if data.get("tanknumber", "") not in {"", "0", "1"}:
            raise ValueError(ERROR)
        amount = data.get("price") or data.get("total", "")
        volume = data.get("fuel") or data.get("fuelamount", "")
        try:
            if (not amount or decimal(amount) == 0) and data.get("volumeprice"):
                amount = str(
                    (decimal(volume) * decimal(data["volumeprice"])).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                )
        except (ValueError, ArithmeticError):
            amount = "?"
        entry.update(
            liters=volume,
            amount=amount,
            full=data.get("full", ""),
            gap=data.get("missed", ""),
            station=data.get("stationname") or data.get("station", ""),
            fuel=data.get("fuelname", ""),
        )
    else:
        title = data.get("costtitle", "")
        entry.update(
            amount=data.get("cost", ""),
            description="\n".join(filter(None, (title, notes))),
            category=categories.get(data.get("costtypeid"), ""),
            odometer="" if odo in {"0", "0.0"} else odo,
        )
        if data.get("istemplate", "").lower() not in {"", "0", "false", "no"}:
            # Never turn a repeating template into a payment. Keep it visible for review.
            entry["kind"] = "template"
    # Stable across file order, export time and the operator's unit or date choices.
    identity = json.dumps(entry, sort_keys=True, ensure_ascii=False)
    entry["external_id"] = "fuelio:" + hashlib.sha256(identity.encode()).hexdigest()
    return [entry.get(field, "") for field in COLUMNS]


def fuelio_table(content: str) -> tuple[list[str], list[list[str]], dict] | None:
    first = content.lstrip().partition("\n")[0].strip().strip('"').lower()
    sectioned = first.startswith(("## vehicle", "## log", "## costs"))
    if not sectioned and not (
        "odo" in first and "fuel" in first and "full" in first and "volumeprice" in first
    ):
        return None
    lines = io.StringIO(content.lstrip(), newline="")
    if sectioned:
        next(lines)
    header = next(lines, "")
    delim = max((",", ";", "\t"), key=header.count)
    lines.seek(0)
    section = "" if sectioned else "log"
    fields = None
    keys: set[str] = set()
    vehicle = {}
    categories = {}
    records = []
    units = "km_l"
    try:
        for cells in csv.reader(lines, delimiter=delim, strict=True):
            if not cells or not any(cells):
                continue
            if len(cells) == 1 and cells[0].strip().startswith("##"):
                section = _key(cells[0].strip()[2:])
                if section in keys:
                    raise ValueError(ERROR)
                keys.add(section)
                fields = None
                continue
            if section not in {"log", "vehicle", "costcategories", "costs"}:
                continue
            if fields is None:
                fields = _header(cells)
                if section == "log":
                    units = _units(cells)
                continue
            if len(cells) != len(fields):
                raise ValueError(ERROR)
            row = dict(zip(fields, (value.strip() for value in cells)))
            if section == "vehicle":
                if vehicle or row.get("tankcount", "") not in {"", "0", "1"}:
                    raise ValueError(ERROR)
                vehicle = row
            elif section == "costcategories":
                if len(categories) >= 1000:
                    raise ValueError(ERROR)
                categories[row.get("costtypeid")] = row.get("name", "")
            else:
                if len(records) >= 1000:
                    raise ValueError("Не более 1000 строк")
                records.append((section, row))
    except csv.Error:
        raise ValueError(ERROR) from None
    if not records:
        raise ValueError(ERROR)
    rows = [_normalize(section, data, categories) for section, data in records]
    defaults = {"fuelio": units}
    pattern = vehicle.get("importcsvdateformat", "").lower()
    if pattern.startswith("m"):
        defaults["date_format"] = "mdy"
    return COLUMNS, rows, defaults
