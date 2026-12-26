"""Bounded column mapping for history spreadsheets."""

import csv
from decimal import Decimal, ROUND_HALF_UP
from backend.domain import decimal
import io
import re
from collections.abc import Iterator
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.ownership import CSV_COLUMNS
from backend.fuelio_csv import fuelio_table

MAX_CSV = 2 * 1024 * 1024
HEADER_NAMES = {
    "external_id": ("id", "row id", "transaction id", "внешний id", "идентификатор"),
    "occurred_at": ("date", "datetime", "date time", "fill up date", "дата", "дата и время"),
    "kind": ("type", "record type", "тип", "тип записи"),
    "amount": ("total", "total cost", "cost", "total paid", "сумма", "стоимость", "итого"),
    "description": ("notes", "comment", "memo", "описание", "примечание", "комментарий"),
    "category": ("category name", "категория"),
    "odometer": ("odometer km", "odometer reading", "mileage", "пробег", "одометр", "пробег км"),
    "currency": ("currency code", "валюта", "код валюты"),
    "liters": ("litres", "volume", "fuel volume", "литры", "литров", "объём топлива"),
    "price": ("unit price", "price per litre", "price per liter", "цена", "цена за литр"),
    "full": ("full tank", "tank full", "полный бак", "до полного бака"),
    "gap": ("missed fill up", "пропуск", "пропущена заправка"),
    "fuel": ("fuel type", "вид топлива", "тип топлива", "марка топлива"),
    "station": ("fuel station", "gas station", "petrol station", "азс", "бензоколонка"),
    "vendor": ("merchant", "supplier", "продавец", "поставщик"),
    "tags": ("labels", "теги", "метки"),
}
KIND_NAMES = {
    "заправка": "fuel",
    "топливо": "fuel",
    "fuel fill up": "fuel",
    "refueling": "fuel",
    "refuel": "fuel",
    "fuelup": "fuel",
    "repair": "maintenance",
    "fill up": "fuel",
    "расход": "expense",
    "трата": "expense",
    "то": "maintenance",
    "обслуживание": "maintenance",
    "service": "maintenance",
    "пробег": "odometer",
    "заметка": "note",
}
BOOLEAN_NAMES = {"yes": "true", "y": "true", "no": "false", "n": "false"}
CURRENCY_NAMES = {"£": "GBP", "€": "EUR", "₽": "RUB", "руб": "RUB"}
DMY = re.compile(r"(\d{1,2})([./])(\d{1,2})\2(\d{4})([ T]\d{2}:\d{2}(?::\d{2})?)?")
Header = Annotated[str, Field(min_length=1, max_length=120)]
Kind = Literal["expense", "fuel", "maintenance", "odometer", "note"]
DateFormat = Literal["iso", "dmy", "mdy"]


class HistoryMapping(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lubelogger: Literal["km_l", "mi_l", "mi_us", "mi_uk", "km_us"] | None = None
    fuelio: Literal["km_l", "mi_l", "mi_us", "mi_uk", "km_us", "km_uk"] | None = None
    columns: dict[str, Header] = Field(max_length=len(CSV_COLUMNS))
    default_kind: Kind | None = None
    date_format: DateFormat = "iso"
    default_currency: str = Field(pattern=r"^[A-Za-z]{3}$")


def _header_name(value: str) -> str:
    return re.sub(r"[\W_]+", " ", value.casefold().replace("ё", "е")).strip()


def _history_table(blob: bytes) -> tuple[list[str], list[list[str]], dict]:
    if len(blob) > MAX_CSV:
        raise ValueError("CSV превышает 2 МБ")
    try:
        content = blob.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ValueError("Сохраните CSV в UTF-8") from None
    if not content or "\x00" in content:
        raise ValueError("Некорректная структура CSV")
    fuelio = fuelio_table(content)
    if fuelio:
        return fuelio
    choices = []
    for delimiter in (",", ";", "\t"):
        reader = csv.reader(io.StringIO(content, newline=""), delimiter=delimiter, strict=True)
        try:
            headers = [value.strip() for value in next(reader)]
        except (csv.Error, StopIteration):
            continue
        choices.append((headers, reader))
    if not choices:
        raise ValueError("Некорректная структура CSV")
    headers, reader = max(choices, key=lambda choice: len(choice[0]))
    if not 1 <= len(headers) <= 50 or any(not value or len(value) > 120 for value in headers):
        raise ValueError("CSV: от 1 до 50 непустых заголовков длиной до 120 символов")
    if len(headers) != len(set(headers)):
        raise ValueError("Заголовки CSV должны различаться")
    rows = []
    try:
        for row in reader:
            if not row:
                continue
            if len(row) != len(headers):
                raise ValueError("Количество ячеек не совпадает с заголовками CSV")
            if len(rows) >= 1000:
                raise ValueError("Не более 1000 строк")
            rows.append(row)
    except csv.Error:
        raise ValueError("Некорректная структура CSV") from None
    return headers, rows, {}


def read_history_csv(blob: bytes) -> tuple[list[str], list[list[str]]]:
    headers, rows, _ = _history_table(blob)
    return headers, rows


def inspect_history_csv(blob: bytes) -> dict:
    headers, rows, defaults = _history_table(blob)
    normalized = {header: _header_name(header) for header in headers}
    columns = {}
    for field, aliases in HEADER_NAMES.items():
        names = {_header_name(field), *(_header_name(alias) for alias in aliases)}
        matches = [header for header in headers if normalized[header] in names]
        if field in matches:
            columns[field] = field
        elif len(matches) == 1:
            columns[field] = matches[0]
    date_index = headers.index(columns["occurred_at"]) if "occurred_at" in columns else None
    dates = [row[date_index].strip() for row in rows[:20] if date_index is not None]
    dates = [value for value in dates if value]
    return {
        "headers": headers,
        "row_count": len(rows),
        "columns": columns,
        "default_kind": "fuel" if "kind" not in columns and "liters" in columns else None,
        "date_format": "dmy" if dates and all(DMY.fullmatch(value) for value in dates) else "iso",
        **defaults,
    }


def mapped_sources(blob: bytes, mapping: HistoryMapping) -> Iterator[dict[str, str]]:
    headers, rows, defaults = _history_table(blob)
    columns = mapping.columns
    if bool(mapping.fuelio) != bool(defaults.get("fuelio")) or (
        mapping.fuelio and (
            mapping.lubelogger or columns != {key: key for key in headers} or mapping.default_kind
        )
    ):
        raise ValueError("Проверьте сопоставление колонок CSV")
    selected = list(columns.values())
    if (
        set(columns) - CSV_COLUMNS
        or set(selected) - set(headers)
        or len(set(selected)) != len(selected)
    ):
        raise ValueError("Проверьте сопоставление колонок CSV")
    if "occurred_at" not in columns or ("kind" not in columns and not mapping.default_kind):
        raise ValueError("Сопоставьте дату и тип записи или выберите тип по умолчанию")
    if mapping.lubelogger:
        if {"StartingSoc", "EndingSoc", "PartNumber"}.intersection(headers):
            raise ValueError("Этот экспорт LubeLogger не поддерживается")
        if "amount" not in columns or (
            "FuelConsumed" in headers
            and (mapping.default_kind != "fuel" or "liters" not in columns)
        ):
            raise ValueError("Проверьте сумму, тип записи и объём топлива")
    indices = {field: headers.index(header) for field, header in columns.items()}
    for row in rows:
        source = {field: row[index].strip() for field, index in indices.items()}
        raw_kind = source.get("kind") or mapping.default_kind or ""
        kind_name = _header_name(raw_kind)
        source["kind"] = KIND_NAMES.get(kind_name, kind_name)
        if mapping.lubelogger:
            if "Notes" in headers and "Notes" not in selected:
                source["description"] = "\n".join(
                    filter(None, [source.get("description"), row[headers.index("Notes")].strip()])
                )
        units = mapping.lubelogger or mapping.fuelio
        if units:
            distance, volume = units.split("_")
            try:
                if distance == "mi" and source.get("odometer"):
                    miles = decimal(source["odometer"])
                    if miles < 0:
                        raise ValueError()
                    source["odometer"] = str(
                        (miles * Decimal("1.609344")).quantize(Decimal(1), rounding=ROUND_HALF_UP)
                    )
                if volume != "l" and source.get("liters"):
                    factor = Decimal("3.785411784" if volume == "us" else "4.54609")
                    source["liters"] = str(
                        (decimal(source["liters"]) * factor).quantize(
                            Decimal("0.001"), rounding=ROUND_HALF_UP
                        )
                    )
            except (ValueError, ArithmeticError):
                source["odometer"] = "?"
        if mapping.date_format in ("dmy", "mdy") and (
            match := DMY.fullmatch(source["occurred_at"])
        ):
            day, _, month, year, clock = match.groups()
            if mapping.date_format == "mdy":
                month, day = day, month
            source["occurred_at"] = f"{year}-{int(month):02d}-{int(day):02d}{clock or ''}"
        if source.get("currency") in CURRENCY_NAMES:
            source["currency"] = CURRENCY_NAMES[source["currency"]]
        for field in ("full", "gap"):
            if field in source:
                source[field] = BOOLEAN_NAMES.get(source[field].casefold(), source[field])
        yield source
