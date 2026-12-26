from uuid import uuid4

from backend.tests.test_access import account, grant
from backend.tests.test_api import mutate
from backend.tests.test_service_visits import concern


def make(client, entity, **data):
    res = mutate(client, entity, data)
    assert res.status_code == 200, res.text
    return res.json()["record"]


def amend(client, entity, record, action="update", **data):
    res = mutate(
        client, entity, data, action=action, expected_version=record["version"], id=record["id"]
    )
    assert res.status_code == 200, res.text
    return res.json()["record"]


def fixture(client):
    plans = [{"id": str(uuid4()), "name": label, "km": 5000} for label in ("Oil", "Filter")]
    car = make(client, "vehicle", name="Family", care={"schedules": plans})
    km = make(
        client, "reminder", vehicle_id=car["id"], title="Oil", due_odometer=3000, repeat_km=5000
    )
    days = make(
        client,
        "reminder",
        vehicle_id=car["id"],
        title="Filter",
        due_date="2025-03-01",
        repeat_days=30,
    )
    note = concern(client, car["id"])
    links = {
        "vehicle_version": car["version"],
        "schedules": [{"id": p["id"], "selected": True} for p in plans],
        "reminders": [
            {"id": r["id"], "version": r["version"], "selected": True} for r in (km, days)
        ],
    }
    visit = {
        "kind": "maintenance",
        "vehicle_id": car["id"],
        "occurred_at": "2025-10-10",
        "odometer": 5210,
        "amount": "234.56",
        "description": "Replaced oil and filter",
        "service_visit": {"concern_ids": [note["id"]]},
        "visit_links": links,
    }
    return car, visit


def read(client):
    s = client.get("/api/v1/state").json()
    return (
        s["vehicles"][0],
        {r["title"]: r for r in s["reminders"]},
        [e for e in s["events"] if e["kind"] == "maintenance" and not e["deleted"]],
    )


def test_atomic_visit_retries_edits_delete_restore(client):
    car, visit = fixture(client)
    keys = {"operation_id": str(uuid4()), "id": str(uuid4())}
    saved = mutate(client, "event", visit, **keys)
    assert saved.status_code == 200, saved.text
    assert mutate(client, "event", visit, **keys).json() == saved.json()
    vehicle, rules, events = read(client)
    assert vehicle["version"] == car["version"] + 1
    assert all(p["event_ids"] == [keys["id"]] for p in vehicle["care"]["schedules"])
    assert rules["Oil"]["due_odometer"] == 10210
    assert rules["Filter"]["due_date"] == "2025-11-09"
    assert len(events) == 1 and events[0]["amount_minor"] == 23456
    assert "visit_links" not in events[0]
    assert events[0]["service_visit"]["concern_ids"] == visit["service_visit"]["concern_ids"]
    edited = amend(client, "event", events[0], occurred_at="2025-10-09", odometer=5150)
    _, rules, _ = read(client)
    assert rules["Oil"]["due_odometer"] == 10150
    assert rules["Filter"]["due_date"] == "2025-11-08"
    deleted = amend(client, "event", edited, "delete")
    _, rules, events = read(client)
    assert rules["Oil"]["due_odometer"] == 3000
    assert rules["Filter"]["due_date"] == "2025-03-01"
    assert not events
    restored = amend(client, "event", deleted, "restore")
    _, rules, events = read(client)
    assert rules["Oil"]["due_odometer"] == 10150
    assert len(events) == 1
    amend(
        client,
        "event",
        restored,
        visit_links={
            "vehicle_version": vehicle["version"],
            "schedules": [{"id": vehicle["care"]["schedules"][0]["id"], "selected": False}],
            "reminders": [
                {"id": rules["Oil"]["id"], "version": rules["Oil"]["version"], "selected": False}
            ],
        },
    )
    vehicle, rules, _ = read(client)
    assert not vehicle["care"]["schedules"][0]["event_ids"]
    assert rules["Oil"]["due_odometer"] == 3000
    assert rules["Filter"]["due_date"] == "2025-11-08"


def test_reject_stale_cross_vehicle_driver_and_missing_odometer_before_any_effect(client):
    car, visit = fixture(client)
    other = make(client, "vehicle", name="Other")
    foreign = make(client, "reminder", vehicle_id=other["id"], due_odometer=42, title="Private")
    driver, user_id = account(client, "driver")
    assert grant(client, car["id"], user_id).status_code == 200
    assert mutate(driver, "event", {**visit, "service_visit": None}).status_code == 403
    assert mutate(client, "event", {**visit, "odometer": None}).status_code == 422
    links = visit["visit_links"]
    original = links["reminders"][0]
    links["reminders"].append({"id": foreign["id"], "version": 1, "selected": True})
    assert mutate(client, "event", visit).status_code == 422
    links["reminders"].pop()
    original["version"] = 2
    assert mutate(client, "event", visit).status_code == 409
    original["version"] = 1
    links["vehicle_version"] = 2
    assert mutate(client, "event", visit).status_code == 409
    s = client.get("/api/v1/state").json()
    assert all(v["version"] == 1 for v in s["vehicles"])
    assert all(r["version"] == 1 for r in s["reminders"])
    assert len(s["events"]) == 1


def test_order_independent_deadlines_and_manual_override(client):
    _, visit = fixture(client)
    newest = make(client, "event", **visit)
    _, rules, _ = read(client)
    links = {
        "reminders": [
            {"id": r["id"], "version": r["version"], "selected": True} for r in rules.values()
        ]
    }
    earlier = make(
        client,
        "event",
        **{
            **visit,
            "occurred_at": "2025-10-02",
            "odometer": 3500,
            "service_visit": None,
            "visit_links": links,
        },
    )
    assert read(client)[1]["Oil"]["due_odometer"] == 10210
    amend(client, "event", newest, "delete")
    _, rules, _ = read(client)
    assert rules["Oil"]["due_odometer"] == 8500
    assert rules["Filter"]["due_date"] == "2025-11-01"
    amend(client, "reminder", rules["Oil"], due_odometer=9000)
    amend(client, "event", earlier, "delete")
    _, rules, _ = read(client)
    assert rules["Oil"]["due_odometer"] == 9000
    assert "visit_history" not in rules["Oil"]
    assert rules["Filter"]["due_date"] == "2025-03-01"
