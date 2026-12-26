import json
from uuid import uuid4

import pytest

from backend.tests.test_api import mutate

SAMPLE = b""""## Vehicle"
"Name","TankCount","ImportCSVDateFormat"
"Compact","1","yyyy-MM-dd"
"## Log"
"Data","Odo (mi)","Fuel (us gallons)","Full","Price (optional)","Missed","TankNumber","VolumePrice"
"2025-01-02","1000","10","1","40.25","0","1","4.025"
"## CostCategories"
"CostTypeID","Name"
"5","Parking"
"## Costs"
"CostTitle","Date","Odo","CostTypeID","Notes","Cost","isTemplate"
"City","2025-01-10","0","5","","10","0"
"""

API = "/api/v1/import/csv/"


def inspect(client, vehicle, blob=SAMPLE):
    files = {"file": ("sample.csv", blob, "text/csv")}
    data = {"vehicle_id": vehicle}
    return files, data, client.post(API + "inspect", files=files, data=data)


def preview(client, vehicle, blob=SAMPLE):
    files, data, response = inspect(client, vehicle, blob)
    assert response.status_code == 200, response.text
    mapping = response.json()
    assert mapping.pop("row_count") == 2
    mapping.pop("headers")
    assert mapping["fuelio"] == "mi_us"
    data["mapping"] = json.dumps(mapping)
    result = client.post(API + "preview", files=files, data=data)
    assert result.status_code == 200, result.text
    return result.json()["rows"]


@pytest.fixture
def imported(client):
    car = mutate(client, "vehicle", {"name": "Compact", "currency": "USD"}).json()["record"]
    rows = preview(client, car["id"])
    fuel, cost = [row["data"] for row in rows]
    assert fuel["amount_minor"] == 4025 and fuel["odometer"] == 1609
    assert 37.85 < float(fuel["liters"]) < 37.86 and fuel["full"]
    assert cost["category"] == "Parking" and cost["amount_minor"] == 1000
    payload = {
        "batch_id": str(uuid4()),
        "vehicle_id": car["id"],
        "default_currency": "USD",
        "confirm_odometer": True,
        "rows": [r["source"] for r in rows],
    }
    result = client.post(API + "commit", json=payload)
    assert result.status_code == 200, result.text
    entries = result.json()["records"]
    assert all(r["csv_batch_id"] == payload["batch_id"] for r in entries)
    retry = client.post(API + "commit", json={**payload, "batch_id": str(uuid4())})
    assert retry.json() == result.json()
    assert all(r["duplicate"] for r in preview(client, car["id"]))
    return {
        "batch_id": payload["batch_id"],
        "vehicle_id": car["id"],
        "action": "delete",
        "ids": [r["id"] for r in entries],
    }


def test_undo_and_restore_entire_batch_only(client, imported):
    url = API + "batch"
    for invalid in [{"ids": imported["ids"][:1]}, {"action": "restore"}, {"batch_id": str(uuid4())}]:
        assert client.post(url, json={**imported, **invalid}).status_code == 409
    for action, deleted, version in (("delete", True, 2), ("restore", False, 3)):
        for _ in range(2):
            result = client.post(url, json={**imported, "action": action})
            assert result.status_code == 200, result.text
        entries = client.get("/api/v1/state").json()["events"]
        assert len(entries) == 2
        assert all(bool(e.get("deleted")) == deleted and e["version"] == version for e in entries)
    assert client.post(url, json=imported).status_code == 409


def test_a_changed_entry_keeps_entire_batch(client, imported):
    event = client.get("/api/v1/state").json()["events"][0]
    event["description"] = "Edited after import"
    changed = mutate(client, "event", event, id=event["id"], action="update", expected_version=1)
    assert changed.status_code == 200, changed.text
    assert client.post(API + "batch", json=imported).status_code == 409
    entries = client.get("/api/v1/state").json()["events"]
    assert len(entries) == 2 and not any(e.get("deleted") for e in entries)


def test_fuelio_rejects_mixed_tanks_and_vehicles_and_skips_templates(client):
    vehicle = mutate(client, "vehicle", {"name": "Test"}).json()["record"]["id"]
    for blob in (SAMPLE * 2, SAMPLE.replace(b'"Compact","1"', b'"Compact","2"')):
        assert inspect(client, vehicle, blob)[2].status_code == 422
    rows = preview(client, vehicle, SAMPLE.replace(b'"10","0"\n', b'"10","1"\n'))
    assert rows[-1]["error"]
    assert not client.get("/api/v1/state").json()["events"]
