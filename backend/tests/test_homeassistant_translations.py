"""Regression checks for the installable Home Assistant catalogs."""

import json
from pathlib import Path
import re

import pytest

COMPONENT = Path(__file__).resolve().parents[2] / "custom_components" / "mashina"
TRANSLATIONS = COMPONENT / "translations"
LANGUAGES = {"ar", "de", "en", "es", "fr", "hi", "ru", "zh-Hans"}
SENSORS = {"odometer", "next_service", "remaining_km", "remaining_days", "overdue", "last_fill"}


def read_catalog(path):
    def unique(items):
        assert len(dict(items)) == len(items), path
        return dict(items)

    return json.loads(path.read_bytes(), object_pairs_hook=unique)


def labels(node, prefix=()):
    if isinstance(node, dict):
        for key, child in node.items():
            yield from labels(child, (*prefix, key))
        return
    assert isinstance(node, str) and node.strip(), prefix
    yield prefix, sorted(re.findall(r"{[^{}]+}", node))


def test_component_languages_and_source():
    assert {p.stem for p in TRANSLATIONS.glob("*.json")} == LANGUAGES
    assert read_catalog(COMPONENT / "strings.json") == read_catalog(TRANSLATIONS / "en.json")


@pytest.mark.parametrize("language", sorted(LANGUAGES))
def test_component_setup_and_sensor_names(language):
    base = read_catalog(COMPONENT / "strings.json")
    catalog = read_catalog(TRANSLATIONS / f"{language}.json")
    assert dict(labels(catalog)) == dict(labels(base))
    steps = catalog["config"]["step"]
    assert steps["user"]["data"]["token"] == steps["reauth_confirm"]["data"]["token"]
    sensors = catalog["entity"]["sensor"]
    assert sensors.keys() == SENSORS
    assert len({sensor["name"] for sensor in sensors.values()}) == len(SENSORS)
    if language != "en":
        assert catalog["config"]["error"] != base["config"]["error"]
        assert sensors != base["entity"]["sensor"]
