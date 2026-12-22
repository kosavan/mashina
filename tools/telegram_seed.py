"""Rebuild the Telegram fixture with python -m tools.telegram_seed [--check].

Only the synthetic backend.demo seed is projected. There is deliberately no
option to point this generator at an installation, a backup or a data dump.
"""

import argparse
from contextlib import closing
from datetime import date, datetime
from itertools import count
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch
from uuid import UUID

from backend import demo, domain, storage

TARGET = Path(__file__).resolve().parents[1] / "frontend/telegram/seed.json"
ANCHOR = date(2025, 6, 15)


class FixtureDate(date):
    @classmethod
    def today(cls):
        return ANCHOR


class FixtureTime(datetime):
    @classmethod
    def now(cls, tz=None):
        return datetime.combine(ANCHOR, datetime.min.time(), tzinfo=tz)


def fixture():
    # Freeze all variable input, including IDs used across linked records.
    ids = count(1)
    identities = SimpleNamespace(uuid4=lambda: UUID(int=next(ids), version=4))
    with (
        TemporaryDirectory(prefix="mashina-demo-") as directory,
        closing(storage.Store(directory)) as store,
        patch.object(demo, "uuid", identities),
        patch.object(demo, "date", FixtureDate),
        patch.object(domain, "date", FixtureDate),
        patch.object(storage, "datetime", FixtureTime),
    ):
        state = store.state(demo.seed(store))
    if state["attachments"] or state["settings"]:
        raise ValueError("Unexpected files or account settings in the synthetic garage")
    return {"day": ANCHOR.isoformat(), "state": state}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = fixture()
    if TARGET.exists() and json.loads(TARGET.read_text(encoding="utf-8")) == data:
        raise SystemExit(0)
    if args.check:
        raise SystemExit(
            "Telegram seed is out of date. Rebuild and review saved delta compatibility."
        )
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    output = json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    TARGET.write_text(output, encoding="utf-8", newline="\n")
