"""Use the same unprivileged port for the image's listener and local probe."""

import argparse
from http.client import HTTPConnection, HTTPException
import json
import os


def configured_port() -> int:
    value = os.getenv("MASHINA_PORT", "8000")
    if value.isascii() and value.isdecimal() and len(value) <= 5 and 1024 <= int(value) <= 65535:
        return int(value)
    raise SystemExit("MASHINA_PORT must be a decimal port between 1024 and 65535")


def check_health(port: int) -> None:
    # A NAS may set an outbound HTTP proxy. Never send this local probe through it.
    connection = HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        connection.request("GET", "/api/v1/health")
        response = connection.getresponse()
        if response.status != 200 or json.load(response).get("status") != "ok":
            raise SystemExit("MASHINA is not healthy")
    except (OSError, HTTPException, ValueError) as error:
        raise SystemExit("MASHINA health endpoint unavailable") from error
    finally:
        connection.close()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--healthcheck", action="store_true")
    args = parser.parse_args()
    port = configured_port()
    if args.healthcheck:
        check_health(port)
        return

    import uvicorn

    uvicorn.run("backend.app:app", host="0.0.0.0", port=port, workers=1, proxy_headers=False)


if __name__ == "__main__":
    main()
