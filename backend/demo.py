"""Entirely synthetic fixture data in separate per-session databases."""

from datetime import date, timedelta
import json
import uuid

from backend.output_locale import Locale, translate


def seed(store, locale: Locale | None = None):
    owner = str(uuid.uuid4())
    settings = json.dumps({"locale": locale} if locale else {})
    with store.transaction() as c:
        c.exec_driver_sql(
            "INSERT INTO users(id,username,password_hash,settings) VALUES(?,?,?,?)",
            (owner, "Демо-гараж", "!no-login", settings),
        )
    today = date.today()
    cars = [
        ("Volvo XC60", "Volvo", "XC60", 2021, 48320, "А777АА 777", "petrol", "volvo-demo.webp"),
        (
            "Porsche 911",
            "Porsche",
            "911 Carrera",
            2019,
            22150,
            "М911ММ 197",
            "petrol",
            "porsche-demo.webp",
        ),
    ]
    for idx, (name, brand, model, year, base, plate, fuel, image) in enumerate(cars):
        vehicle_id = str(uuid.uuid4())
        vehicle = {
            "name": name,
            "brand": brand,
            "model": model,
            "year": year,
            "plate": plate,
            "purchase_odometer": base,
            "purchase_date": (today - timedelta(days=360)).isoformat(),
            "purchase_amount": "4200000" if idx == 0 else "8500000",
            "currency": "RUB",
            "engine": "2.0 · 249 л.с." if idx == 0 else "3.0 · 385 л.с.",
            "transmission": "Автомат",
            "drive": "Полный" if idx == 0 else "Задний",
            "fuel": "АИ-95" if idx == 0 else "АИ-100",
            "demo_image": image,
        }
        store.mutate(
            owner,
            {
                "operation_id": str(uuid.uuid4()),
                "entity": "vehicle",
                "action": "create",
                "id": vehicle_id,
                "data": vehicle,
            },
        )
        services = []
        for month in range(8):
            for fill in range(3):
                days = 223 - month * 29 - fill * 8
                km = base + (month * 3 + fill) * (470 if idx == 0 else 320)
                data = {
                    "vehicle_id": vehicle_id,
                    "kind": "fuel",
                    "occurred_at": (today - timedelta(days=days)).isoformat(),
                    "odometer": km,
                    "liters": str(42 + (month + fill) % 7),
                    "price": str(64 + month * 0.7 + idx * 9),
                    "fuel": vehicle["fuel"],
                    "station": "Лукойл" if fill % 2 else "Газпромнефть",
                    "full": fill != 1,
                    "description": "Заправка · вымышленные данные",
                }
                store.mutate(
                    owner,
                    {
                        "operation_id": str(uuid.uuid4()),
                        "entity": "event",
                        "action": "create",
                        "id": str(uuid.uuid4()),
                        "data": data,
                    },
                )
            data = {
                "vehicle_id": vehicle_id,
                "kind": "maintenance" if month % 3 == 0 else "expense",
                "occurred_at": (today - timedelta(days=223 - month * 29 - 20)).isoformat(),
                "description": "Замена масла и фильтров"
                if month % 3 == 0
                else "Бережная мойка кузова",
                "category": "Плановое ТО" if month % 3 == 0 else "Мойка и детейлинг",
                "amount": str((18500 + idx * 16000) if month % 3 == 0 else 2200),
                "vendor": "Специализированный сервис",
                "items": [
                    {
                        "name": "Моторное масло",
                        "part_number": "DEMO-5W30",
                        "quantity": "6",
                        "unit": "L",
                        "specification": "5W-30",
                        "unit_price": "1800",
                    },
                    {"name": "Масляный фильтр", "part_number": "DEMO-FILTER", "unit_price": "2400"},
                    {"name": "Работы", "unit_price": "5300"},
                ]
                if month % 3 == 0
                else [],
            }
            event_id = str(uuid.uuid4())
            if data["kind"] == "maintenance":
                services.append(event_id)
                data["odometer"] = km
                data["maintenance_groups"] = ["engine_oil"]
            store.mutate(
                owner,
                {
                    "operation_id": str(uuid.uuid4()),
                    "entity": "event",
                    "action": "create",
                    "id": event_id,
                    "data": data,
                },
            )
        if idx == 0:
            store.mutate(owner, {
                "operation_id": str(uuid.uuid4()), "entity": "vehicle", "action": "update",
                "id": vehicle_id, "expected_version": 1,
                "data": {"care": demo_care(services, today, km)},
            })
        current = store.state(owner)["vehicles"][-1]["current_odometer"]
        for title, days, offset in [
            ("Замена моторного масла", 18, 750),
            ("Продлить ОСАГО", 65, None),
        ]:
            store.mutate(
                owner,
                {
                    "operation_id": str(uuid.uuid4()),
                    "entity": "reminder",
                    "action": "create",
                    "id": str(uuid.uuid4()),
                    "data": {
                        "vehicle_id": vehicle_id,
                        "title": title,
                        "due_date": (today + timedelta(days=days)).isoformat(),
                        "due_odometer": current + offset if offset else None,
                        "repeat_days": 365,
                        "repeat_km": 10000 if offset else 0,
                        "estimated_cost": "12500" if offset else "",
                        "cost_currency": "RUB",
                    },
                },
            )
        for entity, data in [
            (
                "tire_set",
                {
                    "brand": "Michelin",
                    "model": "Pilot Alpin",
                    "size": "235/55 R19",
                    "season": "winter",
                    "manufacture_code": f"34{(today.year - 3) % 100:02d}",
                    "tread_threshold_mm": "4",
                    "tread_measurements": [
                        {
                            "id": str(uuid.uuid4()),
                            "measured_at": (today - timedelta(days=30)).isoformat(),
                            "depth_mm": "6.4",
                            "notes": "Вымышленный замер демогаража",
                        }
                    ],
                    "intervals": [
                        {
                            "mounted_at": (today - timedelta(days=200)).isoformat(),
                            "mounted_km": current - 6000,
                            "removed_at": (today - timedelta(days=110)).isoformat(),
                            "removed_km": current - 1800,
                        }
                    ],
                },
            ),
            ("budget", {"month": today.isoformat()[:7], "amount": "20000", "currency": "RUB"}),
            (
                "recurring_cost",
                {
                    "title": "Парковка · демо",
                    "amount": "3500",
                    "currency": "RUB",
                    "next_date": (today + timedelta(days=14)).isoformat(),
                    "interval_months": 1,
                    "category": "Парковки и дороги",
                },
            ),
        ]:
            store.mutate(
                owner,
                {
                    "operation_id": str(uuid.uuid4()),
                    "entity": entity,
                    "action": "create",
                    "id": str(uuid.uuid4()),
                    "data": {**data, "vehicle_id": vehicle_id},
                },
            )
        for title, view, panel, x, y, status in [
            ("Царапина на двери · демо", "left", "left_front_door", 0.43, 0.55, "needs_repair"),
            ("Скол бампера · демо", "front", "front_bumper", 0.58, 0.77, "planned"),
            ("Устранённая вмятина · демо", "top", "hood", 0.5, 0.2, "repaired"),
        ]:
            store.mutate(
                owner,
                {
                    "operation_id": str(uuid.uuid4()),
                    "id": str(uuid.uuid4()),
                    "entity": "body_damage",
                    "action": "create",
                    "data": {
                        "vehicle_id": vehicle_id,
                        "title": title,
                        "view": view,
                        "panel": panel,
                        "x": x,
                        "y": y,
                        "status": status,
                        "damage_type": "dent"
                        if status == "repaired"
                        else "chip"
                        if view == "front"
                        else "scratch",
                        "discovered_on": (today - timedelta(days=40)).isoformat(),
                        "repaired_on": (today - timedelta(days=10)).isoformat()
                        if status == "repaired"
                        else None,
                        "estimate": "8500" if status != "repaired" else None,
                        "notes": "Вымышленное повреждение демогаража",
                    },
                },
            )
    # Keep the identities of unmodified examples in this ephemeral store only.
    # A user-created or edited record can have exactly the same title.
    store.demo_report_versions = {
        row["id"]: row["version"]
        for row in store.query(
            "SELECT id,version FROM vehicles UNION ALL SELECT id,version FROM events"
        )
    }
    return owner


def localize_demo_report(store, locale, car, vehicle, works, entries):
    """Translate only already-allowlisted text from untouched fictional fixtures."""
    versions = getattr(store, "demo_report_versions", {})
    if versions.get(car["id"]) == car["version"]:
        for field in ("engine", "transmission", "drive", "fuel", "plate"):
            if vehicle.get(field):
                vehicle[field] = translate(vehicle[field], locale)
    for work, entry in zip(works, entries, strict=True):
        if versions.get(work["id"]) != work["version"]:
            continue
        for field in ("description", "workshop"):
            if entry.get(field):
                entry[field] = translate(entry[field], locale)
        for item in entry["items"]:
            if item.get("name"):
                item["name"] = translate(item["name"], locale)


def demo_care(services, today, current):
    def item(name, **values):
        return {"id": str(uuid.uuid4()), "name": name, **values}

    def day(delta):
        return (today + timedelta(days=delta)).isoformat()

    parts = [
        item("Масляный фильтр", slot="A1", manufacturer=brand, number="DEMO-FILTER",
             event_id=event, cost_minor=240000, currency="RUB")
        for event, brand in zip(services, ["M1", "M2", "M1"])
    ]
    return {
        "specs": [item("Моторное масло", value="5W-30")],
        "schedules": [item("Масляный фильтр", event_ids=services, months=12,
                           km=2000, cost_minor=240000, currency="RUB")],
        "parts": parts,
        "warranties": [item("Масляный фильтр", part_id=parts[-1]["id"],
                            event_id=services[-1], until=day(24), km=10000)],
        "faults": [item("Царапина на двери · демо", date=day(-7), system="Body",
                        symptoms="Царапина на двери · демо", status="open", priority="low")],
        "fluids": [
            item("Моторное масло", date=day(-25 + 10*i), odometer=current-1000+500*i,
                 ml=volume, threshold_ml=500)
            for i, volume in enumerate([150, 100, 120])
        ],
    }
