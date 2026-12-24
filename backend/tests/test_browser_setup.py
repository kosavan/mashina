"""First-owner enrollment must stay private, single-use and independent of demo data."""

from concurrent.futures import ThreadPoolExecutor
import secrets
from threading import Barrier

from fastapi.testclient import TestClient
import pytest

from backend.app import create_app

SETUP = "/api/v1/setup"
ENV = "MASHINA_BOOTSTRAP_TOKEN"


def credentials(code):
    return {"username": "owner", "password": secrets.token_urlsafe(24), "bootstrap_token": code}


@pytest.mark.parametrize("kind", ["absent", "short", "whitespace", "overlong", "invalid-file"])
def test_locked_without_valid_configuration(tmp_path, monkeypatch, kind):
    monkeypatch.delenv(ENV, raising=False)
    code = secrets.token_urlsafe(24)
    if kind == "invalid-file":
        (tmp_path / ".bootstrap-token").write_bytes(b"\xff")
    elif kind != "absent":
        code = {"short": code[:15], "whitespace": code + " ", "overlong": code * 9}[kind]
        monkeypatch.setenv(ENV, code)
        (tmp_path / ".bootstrap-token").write_text(secrets.token_urlsafe(24))
    with TestClient(create_app(tmp_path)) as client:
        status = client.get(SETUP)
        assert status.headers["cache-control"] == "no-store"
        assert status.json() == {
            "required": True,
            "method": "unconfigured" if kind == "absent" else "invalid",
        }
        assert client.post(SETUP, json=credentials(code[:256])).status_code == 403
        assert client.get("/api/v1/session").status_code == 401


def test_installer_secret_is_not_a_login_or_reset(tmp_path, monkeypatch):
    code = secrets.token_urlsafe(24)
    monkeypatch.setenv(ENV, code)
    body = credentials(code)
    with TestClient(create_app(tmp_path)) as client:
        assert client.get(SETUP).json() == {"required": True, "method": "installer"}
        assert client.post("/api/v1/demo", json={}).json()["demo"]
        assert client.get(SETUP).json()["required"]
        assert (
            client.post(SETUP, json=body, headers={"Origin": "https://other.invalid"}).status_code
            == 403
        )
        assert client.post(SETUP, json=credentials("ошибочный код")).status_code == 403
        for changes in ({"username": "  x "}, {"password": code}, {"bootstrap_token": code * 9}):
            response = client.post(SETUP, json={**body, **changes})
            assert response.status_code == 422
            assert code not in response.text and body["password"] not in response.text
        result = client.post(SETUP, json={**body, "username": " owner "})
        assert result.status_code == 200 and result.json()["username"] == "owner"
        assert result.json()["is_admin"] and not result.json()["demo"]
        assert code not in result.text and body["password"] not in result.text
        assert not client.get("/api/v1/state").json()["vehicles"]
    with TestClient(create_app(tmp_path)) as client:
        assert client.get(SETUP).json() == {"required": False}
        assert client.post(SETUP, json=body).status_code == 409
        assert client.post("/api/v1/login", json={**body, "password": code}).status_code == 401
        assert client.post("/api/v1/login", json=body).json()["id"] == result.json()["id"]


def test_existing_local_file_and_rate_limit(tmp_path, monkeypatch):
    monkeypatch.delenv(ENV, raising=False)
    path = tmp_path / ".bootstrap-token"
    code = secrets.token_urlsafe(32)
    path.write_text(code)
    with TestClient(create_app(tmp_path)) as client:
        assert client.get(SETUP).json() == {"required": True, "method": "file"}
        for _ in range(10):
            assert client.post(SETUP, json=credentials("")).status_code == 403
        assert client.post(SETUP, json=credentials(code)).status_code == 429
        assert path.exists()
    with TestClient(create_app(tmp_path)) as client:
        assert client.post(SETUP, json=credentials(code)).status_code == 200
        assert not path.exists()


def test_only_one_owner_across_independent_connections(tmp_path, monkeypatch):
    code = secrets.token_urlsafe(24)
    monkeypatch.setenv(ENV, code)
    start = Barrier(2, timeout=10)

    def enroll(client, name):
        start.wait()
        return client.post(SETUP, json={**credentials(code), "username": name}).status_code

    with TestClient(create_app(tmp_path)) as first, TestClient(create_app(tmp_path)) as second:
        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(enroll, [first, second], ["alex", "sam"]))
        assert sorted(outcomes) == [200, 409]
        assert first.app.state.store.query("SELECT is_admin FROM users") == [{"is_admin": 1}]
