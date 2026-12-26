"""Financial and authorization regressions for offline attachment retries."""

import hashlib
from uuid import uuid4

import pytest

from backend.backup import restore_backup
from backend.receipt_inbox import _save_file
from backend.storage import Store, dumps
from backend.tests.test_access import account, event_data, grant
from backend.tests.test_api import mutate
from backend.tests.test_receipt_intake import photo

ATTACH = "/api/v1/receipt-inbox/attach"
CONFIRM = "/api/v1/receipt-inbox/confirm"


def test_legacy_expense_fingerprint_is_still_accepted_after_upgrade(client):
    car = mutate(client, "vehicle", {"name": "Older client"}).json()["record"]["id"]
    draft = str(uuid4())
    fields = {
        "kind": "expense", "vehicle_id": car, "occurred_at": "2025-02-15",
        "amount": "43.81", "currency": "EUR", "description": "Older receipt", "category": "",
    }
    legacy = {
        "operation_id": draft, "id": draft, "entity": "event", "action": "create", "data": fields,
    }
    body = {"draft_id": draft, **fields}
    del body["kind"]
    response = client.post(CONFIRM, data=body, files=photo())
    response.raise_for_status()
    with client.app.state.store.transaction() as c:
        c.exec_driver_sql(
            "UPDATE receipts SET payload_hash=? WHERE operation_id=?",
            (hashlib.sha256(dumps(legacy).encode()).hexdigest(), draft),
        )
    assert client.post(CONFIRM, data=body, files=photo()).json() == response.json()
    after = client.get("/api/v1/state").json()
    assert len(after["events"]) == len(after["attachments"]) == 1


def test_attach_rechecks_scope_and_survives_lost_response_and_restore(client, tmp_path):
    driver, user = account(client, "receipt-upload-driver")
    car = mutate(client, "vehicle", {"name": "First car"}).json()["record"]["id"]
    wrong = mutate(client, "vehicle", {"name": "Wrong car"}).json()["record"]["id"]
    grant(client, car, user).raise_for_status()
    grant(client, wrong, user).raise_for_status()
    event = mutate(driver, "event", event_data(car)).json()["record"]["id"]
    body = {"draft_id": str(uuid4()), "vehicle_id": car, "event_id": event}
    bad_car = {**body, "vehicle_id": wrong}
    assert driver.post(ATTACH, data=bad_car, files=photo()).status_code == 403
    result = driver.post(ATTACH, data=body, files=photo())
    result.raise_for_status()
    assert driver.post(ATTACH, data=body, files=photo()).json() == result.json()
    changed = {"file": ("receipt.png", b"%PDF-1.4 extra", "application/pdf")}
    assert driver.post(ATTACH, data=body, files=changed).status_code == 409
    second = driver.post(ATTACH, data={**body, "draft_id": str(uuid4())}, files=changed)
    second.raise_for_status()
    assert second.json()["attachment_id"] != result.json()["attachment_id"]
    state = client.get("/api/v1/state").json()
    [original] = state["events"]
    assert original["amount_minor"] == 10001
    assert len(state["attachments"]) == 2
    assert all(a["event_id"] == event and a["visibility"] == "owner" for a in state["attachments"])
    restored = Store(tmp_path / "restored-files")
    try:
        restore_backup(restored, client.get("/api/v1/backup").content)
        name, raw, _ = photo()["file"]
        replay = _save_file(restored, user, car, event, body["draft_id"], raw, name, "Чек")
        assert replay == result.json()
        assert len(restored.state(user)["attachments"]) == 2
    finally:
        restored.close()
    client.delete(f"/api/v1/vehicles/{car}/access/{user}").raise_for_status()
    assert driver.post(ATTACH, data=body, files=photo()).status_code == 403


@pytest.mark.parametrize("kind", ["expense", "fuel", "maintenance"])
def test_receipt_kinds_bind_money_and_photo_once(client, kind):
    car = mutate(client, "vehicle", {"name": "Receipt car"}).json()["record"]["id"]
    body = {
        "draft_id": str(uuid4()), "kind": kind, "vehicle_id": car, "occurred_at": "2025-02-15",
        "amount": "43.81", "currency": "EUR", "description": "Review receipt",
    }
    if kind == "fuel":
        body.update(liters="27.25", station="Test station", fuel="95", full="true")
        assert client.post(CONFIRM, data=body, files=photo()).status_code == 422
        assert client.get("/api/v1/state").json()["attachments"] == []
        body.update(odometer="5000")
    result = client.post(CONFIRM, data=body, files=photo())
    result.raise_for_status()
    assert client.post(CONFIRM, data=body, files=photo()).json() == result.json()
    changed = {**body, "amount": "43.82"}
    assert client.post(CONFIRM, data=changed, files=photo()).status_code == 409
    name, raw, mime = photo()["file"]
    changed_photo = {"file": (name, raw + b"extra", mime)}
    assert client.post(CONFIRM, data=body, files=changed_photo).status_code == 409
    state = client.get("/api/v1/state").json()
    [event] = state["events"]
    [attachment] = state["attachments"]
    assert event["kind"] == kind and event["amount_minor"] == 4381
    assert event["id"] == body["draft_id"] == attachment["event_id"]
    if kind == "fuel":
        assert event["odometer"] == 5000 and event["full"]
        assert event["station"] == "Test station"
