from uuid import uuid4

import pytest

from backend.tests.test_api import mutate


def identity():
    return str(uuid4())


def vehicle(client):
    return mutate(client, "vehicle", {"name": "Roadster"}).json()["record"]


def service(client, car):
    return mutate(
        client,
        "event",
        {
            "vehicle_id": car["id"],
            "kind": "maintenance",
            "amount": "123.45",
            "occurred_at": "2026-02-01",
            "odometer": 32000,
        },
    ).json()["record"]


def edit(client, car, care, **kwargs):
    return mutate(
        client,
        "vehicle",
        {"care": care},
        action="update",
        id=car["id"],
        expected_version=car["version"],
        **kwargs,
    )


def upload(client, car):
    return client.post(
        "/api/v1/attachments",
        data={"vehicle_id": car["id"]},
        files={"file": ("bill.pdf", b"%PDF-1.4", "application/pdf")},
    ).json()["id"]


def test_care_retry_legacy_patch_and_money(client, tmp_path):
    car = vehicle(client)
    work = service(client, car)
    file = upload(client, car)
    part = {
        "id": identity(),
        "name": "Filter",
        "slot": "Air",
        "event_id": work["id"],
        "cost_minor": 2700,
        "currency": "EUR",
        "number": "123",
        "manufacturer": "Factory",
    }
    data = {
        "specs": [{"id": identity(), "name": "Oil", "value": "5W-30"}],
        "schedules": [
            {
                "id": identity(),
                "name": "Filter",
                "km": 15000,
                "months": 12,
                "event_ids": [work["id"]],
            }
        ],
        "parts": [part],
        "warranties": [
            {
                "id": identity(),
                "name": "Filter",
                "event_id": work["id"],
                "files": [file],
                "part_id": part["id"],
                "until": "2027-01-31",
                "history": [],
            }
        ],
        "faults": [
            {
                "id": identity(),
                "name": "Noise",
                "date": "2026-01-01",
                "system": "Engine",
                "symptoms": "At idle",
                "priority": "normal",
                "status": "fixed",
                "repair_id": work["id"],
                "history": [{"date": "2026-02-01", "text": "Replaced"}],
                "files": [],
            }
        ],
        "fluids": [
            {
                "id": identity(),
                "name": "Oil",
                "date": "2026-04-01",
                "odometer": 33000,
                "ml": 200,
                "event_id": work["id"],
            }
        ],
    }
    op = identity()
    saved = edit(client, car, data, operation_id=op)
    assert saved.status_code == 200, saved.text
    result = saved.json()["record"]
    assert result["care"] == data
    assert edit(client, car, data, operation_id=op).json()["record"] == result
    assert edit(client, car, {}).status_code == 409
    updated = mutate(
        client,
        "vehicle",
        {"name": "Classic"},
        action="update",
        id=car["id"],
        expected_version=result["version"],
    )
    assert updated.json()["record"]["care"] == data
    state = client.get("/api/v1/state").json()
    assert [row["amount_minor"] for row in state["events"]] == [12345]
    assert state["vehicles"][0]["care"] == data
    from backend.backup import restore_backup
    from backend.storage import Store

    restored = Store(tmp_path / "restored-care")
    try:
        restore_backup(restored, client.get("/api/v1/backup").content)
        owner = restored.query("SELECT id FROM users")[0]["id"]
        recovered = restored.state(owner)
        assert recovered["vehicles"][0]["care"] == data
        assert [e["amount_minor"] for e in recovered["events"]] == [12345]
        meta = restored.query("SELECT filename FROM attachments WHERE id=?", (file,))[0]
        assert (restored.uploads / meta["filename"]).read_bytes() == b"%PDF-1.4"
    finally:
        restored.close()


def test_cross_vehicle_links(client):
    car, other = vehicle(client), vehicle(client)
    work = service(client, other)
    plan = {"id": identity(), "name": "Oil", "months": 3, "event_ids": [work["id"]]}
    assert edit(client, car, {"schedules": [plan]}).status_code == 422
    warranty = {
        "id": identity(),
        "name": "Repair",
        "event_id": service(client, car)["id"],
        "km": 1000,
        "files": [upload(client, other)],
    }
    assert edit(client, car, {"warranties": [warranty]}).status_code == 422


def test_linked_deadlines_follow_corrections(client):
    car = vehicle(client)
    work = service(client, car)
    warranty = {"id": identity(), "name": "Pump", "event_id": work["id"], "km": 2000}
    car = edit(client, car, {"warranties": [warranty]}).json()["record"]
    link = {"vehicle_id": car["id"], "title": "Pump", "warranty_id": warranty["id"]}
    assert mutate(client, "reminder", link).json()["record"]["due_odometer"] == 34000
    assert mutate(client, "reminder", link).status_code == 409
    assert (
        mutate(
            client,
            "event",
            {"odometer": 31000},
            action="update",
            id=work["id"],
            expected_version=work["version"],
        ).status_code
        == 200
    )
    assert client.get("/api/v1/state").json()["reminders"][0]["due_odometer"] == 33000
    assert edit(client, car, {}).status_code == 200
    assert not client.get("/api/v1/state").json()["reminders"][0]["enabled"]


@pytest.mark.parametrize(
    "changes",
    [
        {},
        {"months": 0},
        {"km": True},
        {"km": 10, "cost_minor": 1.5, "currency": "EUR"},
        {"months": 6, "unknown": True},
        {"km": 100, "cost_minor": 3},
    ],
)
def test_bad_intervals(client, changes):
    car = vehicle(client)
    assert (
        edit(client, car, {"schedules": [{"id": identity(), "name": "Oil", **changes}]}).status_code
        == 422
    )
