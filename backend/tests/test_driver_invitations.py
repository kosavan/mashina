from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient

from backend.tests.test_access import account, grant
from backend.tests.test_api import mutate

JOIN = "/api/v1/invitations/join"
ACCEPT = "/api/v1/invitations/accept"


def new_car(client):
    car = mutate(client, "vehicle", {"name": "Family"}).json()["record"]["id"]
    return car, f"/api/v1/vehicles/{car}/invitation"


def issue(client, path):
    result = client.post(path)
    assert result.status_code == 200, result.text
    return result.json()["code"]


def details(code, username="new-driver"):
    return {"code": code, "username": username, "password": "test-invited-user"}


def test_new_driver_one_car_no_role_injection_or_secret_disclosure(client):
    car, path = new_car(client)
    new_car(client)
    code = issue(client, path)
    driver = TestClient(client.app)
    store = client.app.state.store
    assert code not in str(store.query("SELECT * FROM audit"))
    rows = store.query("SELECT * FROM sessions WHERE token_hash LIKE 'driver-invite:%'")
    assert len(rows) == 1 and code not in str(rows)
    for token in [code, rows[0]["token_hash"], rows[0]["token_hash"].split(":")[-1]]:
        cookie = TestClient(client.app)
        cookie.cookies.set(next(iter(client.cookies)), token)
        assert cookie.get("/api/v1/state").status_code == 401
    malicious = driver.post(JOIN, json={**details(code), "role": "owner"})
    assert malicious.status_code == 422 and code not in malicious.text
    assert "test-invited-user" not in malicious.text
    assert driver.post(JOIN, json=details(code, "owner")).status_code == 409
    session = driver.post(JOIN, json=details(code))
    assert session.status_code == 200 and not session.json()["is_admin"]
    driver.headers["X-CSRF-Token"] = session.json()["csrf"]
    vehicles = driver.get("/api/v1/state").json()["vehicles"]
    assert [(v["id"], v["role"]) for v in vehicles] == [(car, "driver")]
    assert driver.post(path).status_code == 403
    assert driver.delete(path).status_code == 403
    assert TestClient(client.app).post(JOIN, json=details(code, "second")).status_code == 403
    assert len(client.get("/api/v1/users").json()) == 2
    user = session.json()["id"]
    assert client.delete(f"/api/v1/vehicles/{car}/access/{user}").status_code == 200
    assert driver.get("/api/v1/state").json()["vehicles"] == []
    assert code not in str(store.query("SELECT * FROM audit"))


def test_reissue_expiry_revocation_demo_existing_account_and_privilege_boundaries(client):
    driver, user = account(client, "existing")
    car, path = new_car(client)
    old = issue(client, path)
    code = issue(client, path)
    assert driver.post(ACCEPT, json={"code": old}).status_code == 403
    info = client.get(f"/api/v1/vehicles/{car}/access")
    assert info.json()["invitation_expires"] and code not in info.text
    assert client.delete(path).status_code == 200
    assert driver.post(ACCEPT, json={"code": code}).status_code == 403
    code = issue(client, path)
    with client.app.state.store.transaction() as c:
        c.exec_driver_sql("UPDATE sessions SET expires=0 WHERE token_hash LIKE 'driver-invite:%'")
    assert driver.post(ACCEPT, json={"code": code}).status_code == 403
    code = issue(client, path)
    demo = TestClient(client.app)
    demo.headers["X-CSRF-Token"] = demo.post("/api/v1/demo").json()["csrf"]
    assert demo.post(ACCEPT, json={"code": code}).status_code == 403
    assert demo.post(JOIN, json=details(code)).status_code == 403
    assert demo.post(path).status_code == 403
    assert client.post(ACCEPT, json={"code": code}).status_code == 409
    assert driver.post(ACCEPT, json={"code": code}).status_code == 200
    assert driver.get("/api/v1/state").json()["vehicles"][0]["role"] == "driver"
    assert grant(client, car, user, "owner").status_code == 200
    assert driver.post(path).status_code == 403
    code = issue(client, path)
    assert driver.post(ACCEPT, json={"code": code}).status_code == 409
    assert driver.get("/api/v1/state").json()["vehicles"][0]["role"] == "owner"


def test_concurrent_redemption_creates_only_one_account(client):
    _, path = new_car(client)
    code = issue(client, path)

    def join(name):
        return TestClient(client.app).post(JOIN, json=details(code, name)).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(join, ["one", "two"])) == [200, 403]
    assert len(client.get("/api/v1/users").json()) == 2
