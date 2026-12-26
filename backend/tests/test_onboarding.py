from uuid import uuid4

import pytest

from backend.domain import garage_statistics, observed_mileage
from backend.tests.test_api import mutate


def test_new_vehicle_uses_observations_and_replays_once(client):
    op, car = str(uuid4()), str(uuid4())
    data = {"name": "First car", "purchase_odometer_known": False,
            "initial_reading": {"occurred_at": "2025-01-01", "odometer": "84520"}}
    for _ in range(2):
        result = mutate(client, "vehicle", data, id=car, operation_id=op)
        assert result.status_code == 200, result.text
    state = client.get("/api/v1/state").json()
    assert len(state["events"]) == 1
    vehicle = state["vehicles"][0]
    assert vehicle["current_odometer"] == 84520
    assert "initial_reading" not in vehicle
    assert observed_mileage(vehicle, state["events"]) is None
    expense = {"vehicle_id": car, "kind": "expense", "occurred_at": "2025-01-02",
               "charge_kwh": "31.125", "amount": "250.01", "station": "Home", "odometer": 84620}
    saved = mutate(client, "event", expense)
    assert saved.status_code == 200, saved.text
    assert saved.json()["record"]["charge_kwh"] == "31.125"
    state = client.get("/api/v1/state").json()
    assert observed_mileage(vehicle, state["events"]) == 100
    assert garage_statistics(state)["vehicles"][car]["expenses"][0]["total_minor"] == 25001
    earlier = dict(saved.json()["record"], occurred_at="2024-12-01", odometer=None)
    assert observed_mileage(vehicle, [*state["events"], earlier]) is None
    assert observed_mileage(vehicle, [*state["events"], earlier], "2025-01-01") == 100


def test_legacy_or_explicit_zero_is_preserved(client):
    for extra in ({}, {"purchase_odometer_known": True}):
        car = mutate(client, "vehicle", {"name": "New", "purchase_odometer": 0, **extra}).json()["record"]
        assert observed_mileage(car, [{"vehicle_id": car["id"], "occurred_at": "2025-01-01", "odometer": 70}]) == 70


def test_invalid_reading_rolls_back_whole_car(client):
    data = {"name": "Rollback", "initial_reading": {"occurred_at": "2025-01-01", "odometer": -7}}
    assert mutate(client, "vehicle", data).status_code in (400, 422)
    assert client.get("/api/v1/state").json()["vehicles"] == []


@pytest.mark.parametrize("energy", ["0", "-1", "3.3456", "10001"])
def test_validate_charge_precision_and_bounds(client, energy):
    car = mutate(client, "vehicle", {"name": "Hybrid"}).json()["record"]
    assert mutate(client, "event", {"vehicle_id":car["id"], "occurred_at":"2025-01-01",
        "amount":"100", "charge_kwh":energy, "kind":"expense"}).status_code in (400, 422)
