"""Pure, exact vehicle-history calculations. No persistence or HTTP dependencies."""

from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import re

CATEGORIES = [
    "Топливо",
    "Плановое ТО",
    "Ремонт",
    "Запчасти",
    "Шины и диски",
    "Страхование",
    "Налоги",
    "Мойка и детейлинг",
    "Парковки и дороги",
    "Штрафы",
    "Аксессуары",
    "Прочее",
]
KINDS = {"expense", "fuel", "maintenance", "odometer", "note"}
MAINTENANCE_GROUPS = {
    "engine_oil": "Моторное масло",
    "gearbox": "Коробка передач",
    "brakes": "Тормоза",
    "spark_plugs": "Свечи зажигания",
    "timing": "ГРМ",
}
CURRENCIES = (
    "RUB",
    "USD",
    "EUR",
    "GBP",
    "CNY",
    "INR",
    "KZT",
    "BYN",
    "TRY",
    "AED",
    "CHF",
    "CAD",
    "AUD",
    "PLN",
    "BRL",
)
DISTANCE_UNITS = {"km", "mi"}
VOLUME_UNITS = {"l", "gal_us", "gal_uk"}
CONSUMPTION_UNITS = {"l_100km", "mpg_uk", "mpg_us", "km_l", "l_100mi"}
KM_PER_MILE = Decimal("1.609344")
LITERS_PER_GAL_US = Decimal("3.785411784")
LITERS_PER_GAL_UK = Decimal("4.54609")


def decimal(value, name="Значение", positive=False):
    try:
        result = Decimal(str(value).replace(",", "."))
    except (InvalidOperation, ValueError):
        raise ValueError(f"{name}: требуется число") from None
    if not result.is_finite() or abs(result) > Decimal("10000000000"):
        raise ValueError(f"{name}: недопустимое число")
    if positive and result <= 0:
        raise ValueError(f"{name} должно быть больше нуля")
    return result


def minor(value):
    return int((decimal(value) * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def integer(value, name="Пробег", maximum=3000000):
    n = decimal(value, name)
    if n != int(n) or n < 0 or n > maximum:
        raise ValueError(f"{name}: целое число от 0 до {maximum}")
    return int(n)


def text(value, name="Название", maximum=100, required=False):
    value = str(value or "").strip()
    if len(value) > maximum or (required and not value):
        raise ValueError(f"{name}: от {1 if required else 0} до {maximum} символов")
    return value


def iso(value, optional=False):
    if not value and optional:
        return ""
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed.isoformat(timespec="seconds")
    except (ValueError, TypeError):
        raise ValueError("Укажите корректную дату") from None


def currency(value):
    result = str(value or "RUB").upper()
    if not re.fullmatch("[A-Z]{3}", result):
        raise ValueError("Валюта: трёхбуквенный код")
    return result


def normalize_vehicle(data):
    r = dict(data)
    r["name"] = text(r.get("name"), required=True)
    for key in (
        "brand",
        "model",
        "generation",
        "trim",
        "plate",
        "vin",
        "engine",
        "transmission",
        "drive",
        "fuel",
        "notes",
        "photo_id",
    ):
        r[key] = text(r.get(key), maximum=2000 if key == "notes" else 100)
    if r.get("year"):
        r["year"] = integer(r["year"], "Год", date.today().year + 1)
        if r["year"] < 1886:
            raise ValueError("Год выпуска должен быть не ранее 1886")
    r["purchase_odometer"] = integer(r.get("purchase_odometer", 0))
    if "purchase_odometer_known" in r:
        if not isinstance(r["purchase_odometer_known"], bool):
            raise ValueError("Проверьте пробег при покупке")
        if r["purchase_odometer"]:
            r["purchase_odometer_known"] = True
    r["currency"] = currency(r.get("currency"))
    for key in ("purchase", "sale"):
        if key + "_amount" in r:
            r[key + "_minor"] = minor(r[key + "_amount"] or 0)
        r[key + "_minor"] = integer(r.get(key + "_minor", 0), "Цена", 10**12)
        if r[key + "_minor"] < 0:
            raise ValueError("Цена не может быть отрицательной")
        r[key + "_date"] = iso(r.get(key + "_date"), True)[:10]
    r["status"] = r.get("status", "active")
    if r["status"] not in {"active", "archived", "sold"}:
        raise ValueError("Неизвестный статус автомобиля")
    return r


def _normalize_renewal(renewal, kind, paid_on):
    if kind != "expense":
        raise ValueError("Продление должно быть расходом")
    if not isinstance(renewal, dict) or set(renewal) - {"type", "expires_on", "inspection_status"}:
        raise ValueError("Некорректные сведения о продлении")
    renewal_type = renewal.get("type")
    if renewal_type not in ("registration", "insurance"):
        raise ValueError("Укажите тип продления: регистрация или страховка")
    expires_on = renewal.get("expires_on")
    try:
        expires = date.fromisoformat(expires_on).isoformat()
    except (TypeError, ValueError):
        raise ValueError("Укажите корректный срок действия продления") from None
    if expires != expires_on or expires < paid_on:
        raise ValueError("Срок действия должен быть датой не раньше даты оплаты")
    result = {"type": renewal_type, "expires_on": expires}
    status = renewal.get("inspection_status")
    if renewal_type == "registration":
        if status is None:
            status = "pending"
        if status not in ("pending", "passed", "failed"):
            raise ValueError("Укажите корректный статус техосмотра")
        result["inspection_status"] = status
    elif status is not None:
        raise ValueError("Статус техосмотра указывается в записи о регистрации")
    return result


def normalize_event(data):
    r = dict(data)
    if r.get("kind") not in KINDS:
        raise ValueError("Неизвестный тип записи")
    if r.get("charge_kwh") not in (None, ""):
        energy = decimal(r["charge_kwh"], "кВт·ч", True)
        if r["kind"] != "expense" or r.get("renewal") or energy > 10000 or energy < Decimal("0.001") or energy != energy.quantize(Decimal("0.001")):
            raise ValueError("Проверьте объём зарядки")
        r["charge_kwh"] = str(energy.quantize(Decimal("0.001")))
    else:
        r.pop("charge_kwh", None)
    r["occurred_at"] = iso(r.get("occurred_at"))
    if r["occurred_at"][:10] > date.today().isoformat():
        raise ValueError("Будущее событие: используйте напоминание")
    r["currency"] = currency(r.get("currency"))
    for key in ("description", "vendor", "payment", "tags", "station", "fuel", "category"):
        r[key] = text(r.get(key), maximum=4000 if key == "description" else 300)
    if r["kind"] == "maintenance" and "report_comment" in r:
        r["report_comment"] = text(r["report_comment"], maximum=300)
    else:
        r.pop("report_comment", None)
    if r["kind"] == "maintenance" and "maintenance_groups" in r:
        groups = r["maintenance_groups"]
        if not isinstance(groups, list) or len(groups) > len(MAINTENANCE_GROUPS) or any(
            not isinstance(group, str) or group not in MAINTENANCE_GROUPS for group in groups
        ):
            raise ValueError("Неизвестный узел обслуживания")
        r["maintenance_groups"] = list(dict.fromkeys(groups))
    else:
        r.pop("maintenance_groups", None)
    renewal = r.pop("renewal", None)
    if renewal is not None:
        r["renewal"] = _normalize_renewal(renewal, r["kind"], r["occurred_at"][:10])
        if not r["category"]:
            r["category"] = "Налоги" if r["renewal"]["type"] == "registration" else "Страхование"
    r["service_address"] = text(r.get("service_address"), maximum=500)
    lat, lon = r.get("service_latitude"), r.get("service_longitude")
    if (lat not in (None, "")) != (lon not in (None, "")):
        raise ValueError("Для точки сервиса укажите и широту, и долготу")
    if lat not in (None, ""):
        lat, lon = decimal(lat, "Широта"), decimal(lon, "Долгота")
        if not -90 <= lat <= 90 or not -180 <= lon <= 180:
            raise ValueError("Координаты сервиса вне допустимого диапазона")
        r["service_latitude"], r["service_longitude"] = str(lat), str(lon)
    else:
        r["service_latitude"], r["service_longitude"] = None, None
    r["odometer"] = integer(r["odometer"]) if r.get("odometer") not in (None, "") else None
    if r["kind"] in {"fuel", "odometer"} and r["odometer"] is None:
        raise ValueError("Для этой записи нужен пробег")
    items = []
    raw_items = r.get("items", [])
    if (
        not isinstance(raw_items, list)
        or len(raw_items) > 100
        or any(not isinstance(item, dict) for item in raw_items)
    ):
        raise ValueError("Позиции: список до 100 объектов")
    for item in raw_items:
        qty = decimal(item.get("quantity", "1"), "Количество", True)
        price = decimal(item.get("unit_price", "0"), "Цена")
        discount = decimal(item.get("discount", "0"), "Скидка")
        if price < 0 or discount < 0 or discount > qty * price:
            raise ValueError("Некорректная цена или скидка позиции")
        items.append(
            {
                "name": text(item.get("name"), required=True, maximum=200),
                "part_number": text(item.get("part_number"), maximum=100),
                "quantity": str(qty),
                "unit_price": str(price),
                "discount": str(discount),
                "amount_minor": minor(qty * price - discount),
                **{
                    key: text(item[key], maximum=maximum)
                    for key, maximum in (("unit", 24), ("brand", 100), ("specification", 150))
                    if key in item
                },
            }
        )
    if len(items) > 100:
        raise ValueError("Не более 100 позиций")
    r["items"] = items
    if r["kind"] == "fuel":
        values = {
            k: decimal(r[k], k, True)
            for k in ("liters", "price", "amount")
            if r.get(k) not in (None, "")
        }
        if len(values) < 2:
            raise ValueError("Заполните любые два: литры, цена литра, сумма")
        liters = values.get("liters")
        price = values.get("price")
        amount = values.get("amount")
        if liters is None:
            liters = (amount / price).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)
        if price is None:
            price = (amount / liters).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
        if len(values) == 3 and abs(minor(liters * price) - minor(amount)) > 1:
            raise ValueError("Литры, цена и сумма не совпадают")
        r.update(
            liters=str(liters),
            price=str(price),
            amount_minor=minor(amount if amount is not None else liters * price),
            full=bool(r.get("full")),
            gap=bool(r.get("gap")),
            category=r["category"] or "Топливо",
        )
    elif r["kind"] in {"expense", "maintenance"}:
        adjustment = minor(r.get("adjustment", "0") or "0")
        r["amount_minor"] = (
            sum(i["amount_minor"] for i in items) + adjustment
            if items
            else minor(r.get("amount", "0") or "0")
        )
        r["category"] = r["category"] or ("Плановое ТО" if r["kind"] == "maintenance" else "Прочее")
    else:
        r["amount_minor"] = 0
    if not 0 <= r["amount_minor"] <= 10**12:
        raise ValueError("Сумма должна быть от 0 до 10 млрд")
    if r["kind"] == "note" and not r["description"]:
        raise ValueError("Введите текст заметки")
    r["amount"] = str(Decimal(r["amount_minor"]) / 100)
    return r


def normalize_reminder(data):
    r = dict(data)
    if "assignee" in r:
        r["assignee"] = text(r.get("assignee"), maximum=100)
    if "estimated_cost" in r:
        raw = r.pop("estimated_cost")
        if raw in (None, ""):
            r["estimated_cost_minor"] = None
        else:
            amount = decimal(raw, "Ориентировочная стоимость") * 100
            if amount < 0 or amount != amount.to_integral_value():
                raise ValueError("Стоимость: неотрицательная сумма с точностью до копеек")
            r["estimated_cost_minor"] = int(amount)
    raw = r.get("estimated_cost_minor")
    if raw is not None:
        try:
            amount = Decimal(str(raw))
            if (
                not amount.is_finite()
                or not 0 <= amount <= 10**12
                or amount != amount.to_integral_value()
            ):
                raise ValueError()
            r["estimated_cost_minor"] = int(amount)
        except (InvalidOperation, ValueError):
            raise ValueError("Некорректная ориентировочная стоимость") from None
    else:
        r["estimated_cost_minor"] = None
    r["cost_currency"] = currency(r.get("cost_currency"))
    r["title"] = text(r.get("title"), maximum=120, required=True)
    r["due_date"] = iso(r.get("due_date"), True)[:10]
    r["due_odometer"] = (
        integer(r["due_odometer"]) if r.get("due_odometer") not in (None, "") else None
    )
    if not r["due_date"] and r["due_odometer"] is None:
        raise ValueError("Укажите дату или пробег напоминания")
    for key, default in (
        ("warning_days", 30),
        ("warning_km", 1000),
        ("repeat_days", 0),
        ("repeat_km", 0),
    ):
        r[key] = integer(r.get(key, default) or 0, key)
    r["enabled"] = bool(r.get("enabled", True))
    return r


def current_odometer(vehicle, events):
    return max(
        [vehicle.get("purchase_odometer", 0)]
        + [
            e["odometer"]
            for e in events
            if not e.get("deleted")
            and e.get("vehicle_id") == vehicle.get("id")
            and e.get("odometer") is not None
        ]
    )


def reminder_status(reminder, odometer, today=None):
    today = date.fromisoformat(today or date.today().isoformat())
    km = reminder["due_odometer"] - odometer if reminder.get("due_odometer") is not None else None
    days = (
        (date.fromisoformat(reminder["due_date"][:10]) - today).days
        if reminder.get("due_date")
        else None
    )
    status = "normal"
    if (km is not None and km <= 0) or (days is not None and days <= 0):
        status = "overdue"
    elif (km is not None and km <= reminder.get("warning_km", 1000)) or (
        days is not None and days <= reminder.get("warning_days", 30)
    ):
        status = "soon"
    if not reminder.get("enabled", True) or reminder.get("renewal_active") is False:
        status = "disabled"
    if reminder.get("completed_at"):
        status = "completed"
    return {"status": status, "remaining_km": km, "remaining_days": days}


def convert_consumption(
    volume,
    distance,
    distance_unit="km",
    volume_unit="l",
    consumption_unit="l_100km",
):
    vol = Decimal(str(volume))
    dist = Decimal(distance)
    if vol <= 0 or dist <= 0:
        return None
    if distance_unit == "km" and volume_unit == "l" and consumption_unit == "l_100km":
        return round(float(vol * 100 / dist), 2)
    dist_km = dist * KM_PER_MILE if distance_unit == "mi" else dist
    dist_mi = dist if distance_unit == "mi" else dist / KM_PER_MILE
    vol_l = (
        vol * LITERS_PER_GAL_US
        if volume_unit == "gal_us"
        else vol * LITERS_PER_GAL_UK
        if volume_unit == "gal_uk"
        else vol
    )
    if consumption_unit == "l_100mi":
        val = vol_l * 100 / dist_mi
    elif consumption_unit == "mpg_uk":
        val = dist_mi / (vol_l / LITERS_PER_GAL_UK)
    elif consumption_unit == "mpg_us":
        val = dist_mi / (vol_l / LITERS_PER_GAL_US)
    elif consumption_unit == "km_l":
        val = dist_km / vol_l
    else:
        val = vol_l * 100 / dist_km
    return round(float(val), 2)


def fuel_cycles(
    events, distance_unit="km", volume_unit="l", consumption_unit="l_100km"
):
    groups = defaultdict(list)
    for e in events:
        if e.get("kind") == "fuel" and not e.get("deleted"):
            groups[e.get("vehicle_id", "")].append(e)
    result = []
    for rows in groups.values():
        base, liters, cost = None, Decimal(0), 0
        # CSV imports and date-only entries can share a timestamp. Their
        # confirmed odometers determine the order, independently of storage order.
        for e in sorted(rows, key=lambda e: (e["occurred_at"], e["odometer"], e.get("id", ""))):
            if e.get("gap") or (
                base
                and (base.get("fuel") != e.get("fuel") or base.get("currency") != e.get("currency"))
            ):
                base, liters, cost = None, Decimal(0), 0
            if base:
                liters += decimal(e["liters"])
                cost += e["amount_minor"]
                distance = e["odometer"] - base["odometer"]
                if e.get("full"):
                    if distance > 0:
                        result.append(
                            {
                                "vehicle_id": e.get("vehicle_id"),
                                "currency": e.get("currency", "RUB"),
                                "date": e["occurred_at"][:10],
                                "occurred_at": e["occurred_at"],
                                "start_odometer": base["odometer"],
                                "end_odometer": e["odometer"],
                                "distance": distance,
                                "liters": float(liters),
                                "consumption": convert_consumption(
                                    liters,
                                    distance,
                                    distance_unit,
                                    volume_unit,
                                    consumption_unit,
                                ),
                                "cost_minor": cost,
                            }
                        )
                    base, liters, cost = e, Decimal(0), 0
            elif e.get("full"):
                base = e
    return sorted(result, key=lambda c: (c["occurred_at"], c["end_odometer"]))


def observed_mileage(vehicle, events, start="", end=""):
    if vehicle.get("purchase_odometer_known") is False:
        # Never charge the current owner's expenses against the previous owner's distance.
        rows = [e for e in events if e.get("vehicle_id") == vehicle["id"] and not e.get("deleted")
                and (not end or e["occurred_at"][:10] <= end)]
        measured = sorted((e["occurred_at"], e["odometer"]) for e in rows if e.get("odometer") is not None)
        if not measured:
            return None
        before_start = [r for r in measured if start and r[0][:10] < start]
        first_date, baseline = before_start[-1] if before_start else measured[0]
        if any(e.get("amount_minor") and (not start or e["occurred_at"][:10] >= start)
               and e["occurred_at"][:10] < first_date[:10] for e in rows):
            return None
        return max(v for _, v in measured) - baseline or None
    ownership_start = vehicle.get("purchase_date") or "0001-01-01"
    purchase_odometer = vehicle.get("purchase_odometer", 0)
    readings = [(ownership_start, purchase_odometer)] + [
        (e["occurred_at"][:10], e["odometer"])
        for e in events
        if e.get("vehicle_id") == vehicle["id"] and e.get("odometer") is not None
    ]
    before = [
        r
        for r in readings
        if r[0] >= ownership_start and (not start or r[0] <= max(start, ownership_start))
    ]
    within = [
        r for r in readings if r[0] >= ownership_start and (not end or r[0] <= end)
    ]
    baseline = max(before)[1] if start and before else purchase_odometer
    if (start and not before) or not within:
        return None
    mileage = max(r[1] for r in within) - baseline
    return mileage if mileage >= 0 else None


def fuel_cycle_totals(cycles):
    return (
        sum(c["distance"] for c in cycles),
        sum((Decimal(str(c["liters"])) for c in cycles), Decimal(0)),
    )


def cost_per_distance(total_minor, distance):
    return round(total_minor / 100 / distance, 2) if distance else None


def garage_statistics(state):
    settings = state["settings"]
    distance_unit = settings.get("distance_unit") or "km"
    volume_unit = settings.get("volume_unit") or "l"
    consumption_unit = settings.get("consumption_unit") or "l_100km"
    events = defaultdict(list)
    for event in state["events"]:
        if not event.get("deleted"):
            events[event["vehicle_id"]].append(event)
    stats = {}
    for vehicle in state["vehicles"]:
        vehicle_id = vehicle["id"]
        rows = events[vehicle_id]
        totals = defaultdict(int)
        for event in rows:
            if event.get("amount_minor"):
                totals[event.get("currency") or "RUB"] += event["amount_minor"]
        if not totals:
            totals[vehicle.get("currency") or settings.get("currency") or "RUB"] = 0
        mileage = observed_mileage(vehicle, rows)
        cycles = fuel_cycles(rows, distance_unit, volume_unit, consumption_unit)
        cycle_distance, cycle_volume = fuel_cycle_totals(cycles)
        stats[vehicle_id] = {
            "expenses": [
                {
                    "currency": code,
                    "total_minor": total,
                    "cost_per_distance": cost_per_distance(total, mileage),
                }
                for code, total in sorted(totals.items())
            ],
            "consumption": convert_consumption(
                cycle_volume, cycle_distance, distance_unit, volume_unit, consumption_unit
            ),
        }
    return {
        "vehicles": stats,
        "distance_unit": distance_unit,
        "consumption_unit": consumption_unit,
    }


def analytics(
    vehicles,
    events,
    start="",
    end="",
    category="",
    kind="",
    currency_code="RUB",
    distance_unit="km",
    volume_unit="l",
    consumption_unit="l_100km",
):
    active = [e for e in events if not e.get("deleted")]
    selected = [
        e
        for e in active
        if (not start or e["occurred_at"][:10] >= start)
        and (not end or e["occurred_at"][:10] <= end)
        and (not category or e.get("category") == category)
        and (not kind or e["kind"] == kind)
        and e.get("currency", "RUB") == currency_code
    ]
    months, cats, years, cars = (
        defaultdict(int),
        defaultdict(int),
        defaultdict(int),
        defaultdict(int),
    )
    for e in selected:
        amount = e.get("amount_minor", 0)
        months[e["occurred_at"][:7]] += amount
        cats[e.get("category") or "Прочее"] += amount
        years[e["occurred_at"][:4]] += amount
        cars[e.get("vehicle_id")] += amount
    total = sum(e.get("amount_minor", 0) for e in selected)
    mileages = [observed_mileage(v, active, start, end) for v in vehicles]
    distance = sum(m or 0 for m in mileages) if None not in mileages else 0
    cycles = fuel_cycles(
        active,
        distance_unit=distance_unit,
        volume_unit=volume_unit,
        consumption_unit=consumption_unit,
    )
    cycles = [
        c
        for c in cycles
        if c["currency"] == currency_code
        and (not start or c["date"] >= start)
        and (not end or c["date"] <= end)
    ]
    fuel = [e for e in selected if e["kind"] == "fuel"]
    liters = sum((decimal(e["liters"]) for e in fuel), Decimal(0))
    fuel_total = sum(e["amount_minor"] for e in fuel)
    cycle_km, cycle_volume = fuel_cycle_totals(cycles)
    dates = [e["occurred_at"][:10] for e in selected]
    first = start or (min(dates) if dates else date.today().isoformat())
    last = end or date.today().isoformat()
    span = max(1, (date.fromisoformat(last) - date.fromisoformat(first)).days + 1)
    purchases = sum(
        v.get("purchase_minor", 0) for v in vehicles if v.get("currency", "RUB") == currency_code
    )
    sales = sum(
        v.get("sale_minor", 0) for v in vehicles if v.get("currency", "RUB") == currency_code
    )
    trend = []
    accumulated = 0
    for month in sorted(months):
        accumulated += months[month]
        cutoff = month + "-31"
        observed, known = 0, True
        for vehicle in vehicles:
            traveled = observed_mileage(vehicle, active, start, min(cutoff, end) if end else cutoff)
            if traveled is None:
                known = False
            else:
                observed += traveled
        trend.append(
            {
                "name": month,
                "cost": float(
                    (Decimal(accumulated) / 100 / observed).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                )
                if known and observed
                else None,
            }
        )
    return {
        "total_minor": total,
        "cost_trend": trend,
        "fuel_minor": fuel_total,
        "maintenance_minor": sum(
            e["amount_minor"]
            for e in selected
            if e["kind"] == "maintenance" or e.get("category") == "Ремонт"
        ),
        "mileage": distance or None,
        "cost_per_km": cost_per_distance(total, distance),
        "average_month_minor": int(
            (Decimal(total) * Decimal("30.4375") / span).quantize(
                Decimal("1"), rounding=ROUND_HALF_UP
            )
        ),
        "average_year_minor": int(
            (Decimal(total) * Decimal("365.25") / span).quantize(
                Decimal("1"), rounding=ROUND_HALF_UP
            )
        ),
        "average_liter_price": round(float(Decimal(fuel_total) / 100 / liters), 2)
        if liters
        else None,
        "consumption": convert_consumption(
            cycle_volume, cycle_km, distance_unit, volume_unit, consumption_unit
        )
        if cycle_km
        else None,
        "fuel_cost_per_km": round(sum(c["cost_minor"] for c in cycles) / 100 / cycle_km, 2)
        if cycle_km
        else None,
        "purchase_minor": purchases,
        "sale_minor": sales,
        "ownership_minor": total + purchases - sales,
        "months": [{"name": k, "amount": v / 100} for k, v in sorted(months.items())],
        "categories": [
            {"name": k, "amount": v / 100}
            for k, v in sorted(cats.items(), key=lambda x: -x[1])
            if v
        ],
        "years": [{"name": k, "amount": v / 100} for k, v in sorted(years.items())],
        "cars": [{"name": v["name"], "amount": cars[v["id"]] / 100} for v in vehicles],
        "cycles": cycles,
        "fuel_prices": [
            {"date": e["occurred_at"][:10], "price": float(decimal(e["price"]))}
            for e in sorted(fuel, key=lambda e: e["occurred_at"])
        ],
        "currency": currency_code,
        "distance_unit": distance_unit,
        "volume_unit": volume_unit,
        "consumption_unit": consumption_unit,
        "missing_reason": "Недостаточно подтверждённых показаний пробега на границах периода"
        if distance == 0
        else "",
    }

