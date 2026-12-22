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


def test_demo_report_honors_initial_locale_and_only_translates_fixtures(client):
    from backend.tests.test_reports import pdf_text

    demo = TestClient(client.app)
    assert demo.post("/api/v1/demo", json={"locale": "ja"}).status_code == 422
    session = demo.post("/api/v1/demo", json={"locale": "fr"}).json()
    demo.headers["X-CSRF-Token"] = session["csrf"]
    state = demo.get("/api/v1/state").json()
    assert state["settings"]["locale"] == "fr"
    work = next(e for e in state["events"] if e["kind"] == "maintenance")
    endpoint = f"/api/v1/vehicles/{work['vehicle_id']}/sale-report"
    options = {"include_workshops": True, "include_descriptions": True}
    text, _ = pdf_text(demo.post(endpoint, json=options))
    for label in ("DONNÉES DE DÉMONSTRATION", "Automatique", "Filtre à huile", "Garage spécialisé"):
        assert label in text
    assert "Масляный фильтр" not in text and "Замена масла и фильтров" not in text
    assert work["description"] == "Замена масла и фильтров"
    mutate(
        demo, "event", {"description": "Моторное масло"}, action="update",
        id=work["id"], expected_version=work["version"],
    ).raise_for_status()
    text, _ = pdf_text(demo.post(endpoint, json=options))
    assert "Моторное масло" in text
    assert client.get("/api/v1/state").json()["settings"].get("locale", "ru") == "ru"
    demo.post("/api/v1/logout")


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
