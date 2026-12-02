from concurrent.futures import ThreadPoolExecutor
from threading import Event

from fastapi.testclient import TestClient

from backend.storage import Store
from backend.tests.test_api import mutate


def test_demo_isolated_from_real_and_each_other(client):
    real = mutate(client, "vehicle", {"name": "Private vehicle"}).json()["record"]
    first = TestClient(client.app)
    second = TestClient(client.app)
    demo = first.post("/api/v1/demo").json()
    first.headers["X-CSRF-Token"] = demo["csrf"]
    other = second.post("/api/v1/demo").json()
    second.headers["X-CSRF-Token"] = other["csrf"]
    state = first.get("/api/v1/state").json()
    assert len(state["vehicles"]) == 2
    assert len(state["events"]) > 30
    assert all(v["id"] != real["id"] for v in state["vehicles"])
    assert first.get("/api/v1/backup").status_code == 403
    assert first.get("/api/v1/export.json").status_code == 403
    assert mutate(first, "vehicle", {"name": "Changed demo"}).status_code == 200
    assert len(second.get("/api/v1/state").json()["vehicles"]) == 2
    assert len(client.get("/api/v1/state").json()["vehicles"]) == 1
    assert first.get("/api/v1/analytics").json()["consumption"] > 0
    first.post("/api/v1/logout")
    second.post("/api/v1/logout")


def test_demo_logout_waits_to_remove_data_until_inflight_request_finishes(client, monkeypatch):
    entered, release = Event(), Event()
    paths = []
    original_state = Store.state

    def held_state(store, owner):
        paths.append(store.path)
        entered.set()
        assert release.wait(5)
        return original_state(store, owner)

    demo = TestClient(client.app)
    session = demo.post("/api/v1/demo").json()
    cookies = dict(demo.cookies)
    monkeypatch.setattr(Store, "state", held_state)
    with ThreadPoolExecutor(max_workers=1) as pool:
        inflight = pool.submit(demo.get, "/api/v1/state")
        try:
            assert entered.wait(5)
            response = demo.post("/api/v1/logout", headers={"X-CSRF-Token": session["csrf"]})
            assert response.status_code == 200
            assert paths[0].is_dir()
            former_session = TestClient(client.app, cookies=cookies)
            assert former_session.get("/api/v1/session").status_code == 401
        finally:
            release.set()
        response = inflight.result(timeout=5)

    assert response.status_code == 200
    assert len(response.json()["vehicles"]) == 2
    assert not paths[0].exists()
