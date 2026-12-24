"""Verify first-owner setup and restart on the NAS-style CI container."""

from http.client import HTTPConnection
import json
import os
import sys


def request(path: str, data: dict | None = None, expected: int = 200) -> dict:
    connection = HTTPConnection("127.0.0.1", 31009, timeout=5)
    try:
        connection.request(
            "GET" if data is None else "POST",
            f"/api/v1/{path}",
            body=None if data is None else json.dumps(data),
            headers={"Content-Type": "application/json", "Origin": "http://127.0.0.1:31009"},
        )
        response = connection.getresponse()
        assert response.status == expected, (path, response.status)
        return json.load(response)
    finally:
        connection.close()


def main() -> None:
    first = sys.argv[1] == "first"
    status = request("setup")
    assert status["required"] is first
    owner = {"username": "nas-owner", "password": os.environ["NAS_TEST_PASSWORD"]}
    setup = {**owner, "bootstrap_token": os.environ["MASHINA_BOOTSTRAP_TOKEN"]}
    if first:
        assert status["method"] == "installer"
        request("setup", owner, expected=403)
        assert request("setup", setup)["is_admin"] is True
    assert request("setup")["required"] is False
    request("setup", {**setup, "username": "second-owner"}, expected=409)
    assert request("login", owner)["is_admin"] is True
    print(f"NAS container: owner setup and registration lock passed ({sys.argv[1]})")


if __name__ == "__main__":
    main()
