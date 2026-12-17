import json

import pytest

from backend.tests.test_care import vehicle, service, edit, identity
from backend.tests.test_machine_access import MACHINE, issue, machine


def test_telemetry(client):
    client.app.state.machine_enabled = True
    car = vehicle(client)
    work = service(client, car)
    plan = {"id": identity(), "name": "Oil", "km": 1000, "event_ids": [work["id"]]}
    assert edit(client, car, {"schedules": [plan]}).status_code == 200
    other = vehicle(client)
    path = MACHINE + "/vehicles/" + car["id"]
    body = {"value": 21000, "unit": "mi", "measured_at": "2026-03-01T10:00:00Z"}
    for cars, write in [
        ([other["id"]], True),
        ([car["id"]], False),
        ([car["id"], other["id"]], True),
    ]:
        api = machine(client, issue(client, cars, write_enabled=write).json()["secret"])
        assert api.post(path + "/odometer", json=body).status_code == 403
    api = machine(client, issue(client, [car["id"]], write_enabled=True).json()["secret"])
    assert api.get(path + "/dashboard").json()["remaining_km"] == 1000
    for _ in range(2):
        response = api.post(path + "/odometer", json=body)
        assert response.status_code == 200, response.text
    summary = api.get(path + "/dashboard").json()
    assert (
        summary["odometer"] == 33796
        and summary["overdue"] == 1
        and summary["next_service"] == "Oil"
    )
    assert api.post(path + "/odometer", json={**body, "value": 22000}).status_code == 409
    assert (
        api.post(
            path + "/odometer", json={**body, "value": 20000, "measured_at": "2026-04-01T10:00:00Z"}
        ).status_code
        == 422
    )
    assert len(client.get("/api/v1/state").json()["events"]) == 2


@pytest.mark.parametrize("kind", ["fuel", "maintenance", "expense"])
def test_lubelogger(client, kind):
    car = vehicle(client)
    columns = {
        "occurred_at": "Date",
        "odometer": "Odometer",
        "amount": "Cost",
        "description": "Description",
    }
    csv = "Date,Description,Cost,Notes,Odometer,Tags\n2/13/2026,Oil,40.25,Shop,1000,Oil"
    if kind == "fuel":
        csv = "Date,Odometer,FuelConsumed,Cost,FuelEconomy,IsFillToFull,MissedFuelUp,Notes,Tags\n2/13/2026,1000,10,40.25,30,True,False,Shop,Fuel"
        columns.update(
            description="Notes", liters="FuelConsumed", full="IsFillToFull", gap="MissedFuelUp"
        )
    mapping = dict(
        columns=columns,
        default_kind=kind,
        default_currency="USD",
        date_format="mdy",
        lubelogger="mi_us",
    )

    def preview():
        response = client.post(
            "/api/v1/import/csv/preview",
            data={"vehicle_id": car["id"], "mapping": json.dumps(mapping)},
            files={"file": ("test.csv", csv.encode(), "text/csv")},
        )
        return response.json()["rows"][0]

    row = preview()
    assert row["data"]["amount_minor"] == 4025
    assert row["data"]["odometer"] == 1609
    assert "Shop" in row["data"]["description"]
    if kind == "fuel":
        assert row["data"]["liters"] == "37.854" and row["data"]["full"]
    payload = dict(
        vehicle_id=car["id"], rows=[row["source"]], default_currency="USD", confirm_odometer=True
    )
    assert client.post("/api/v1/import/csv/commit", json=payload).status_code == 200
    assert preview()["duplicate"]
