"""Run with python -m tools.check_homeassistant in an isolated HA Core environment."""

import asyncio
import json
from datetime import date
from pathlib import Path
from secrets import token_hex
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from aiohttp import web, ClientSession
from aiohttp.test_utils import TestServer
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from custom_components.mashina import async_setup_entry, fetch
from custom_components.mashina.config_flow import MashinaFlow
from custom_components.mashina.sensor import async_setup_entry as sensors


async def run():
    token = token_hex()
    cars = [{"name": "Roadster", "id": "a"}, {"name": "Tourer", "id": "b"}]

    async def api(request):
        if request.headers.get("Authorization") != "Bearer " + token:
            raise web.HTTPUnauthorized()
        if request.path.endswith("/vehicles"):
            return web.json_response(cars)
        return web.json_response(
            dict(
                odometer=123,
                overdue=1,
                last_fill="2026-01-01",
                next_service="Oil",
                remaining_days=3,
                remaining_km=-2,
            )
        )

    app = web.Application()
    app.router.add_get("/api/machine/v1/vehicles", api)
    app.router.add_get("/api/machine/v1/vehicles/{car}/dashboard", api)
    with TemporaryDirectory() as root:
        hass = HomeAssistant(root)
        hass.config_entries = Mock(async_forward_entry_setups=AsyncMock())
        async with TestServer(app) as server, ClientSession() as session:
            client = patch(
                "custom_components.mashina.async_get_clientsession", return_value=session
            )
            client.start()
            data = {"url": str(server.make_url("/")).rstrip("/"), "token": token}
            flow = MashinaFlow()
            flow.hass = hass
            assert (await flow.async_step_user())["type"] == "form"
            try:
                await fetch(hass, {**data, "token": token_hex()}, "")
            except ConfigEntryAuthFailed:
                pass
            else:
                raise AssertionError("Invalid key accepted")
            entry = SimpleNamespace(
                data=data,
                state=ConfigEntryState.SETUP_IN_PROGRESS,
                entry_id="test",
                async_on_unload=Mock(),
                pref_disable_polling=True,
            )
            assert await async_setup_entry(hass, entry)
            entities = []
            await sensors(hass, entry, entities.extend)
            assert len({e.unique_id for e in entities}) == 12
            assert all(e.translation_key == e.field for e in entities)
            assert all(e.unique_id == f"test_{e.vehicle}_{e.field}" for e in entities)
            assert {e.field: e.native_value for e in entities} == dict(
                odometer=123,
                overdue=1,
                last_fill=date(2026, 1, 1),
                next_service="Oil",
                remaining_days=3,
                remaining_km=-2,
            )
            folder = Path(__file__).resolve().parents[1] / "custom_components/mashina/translations"
            for path in folder.glob("*.json"):
                labels = json.loads(path.read_bytes())["entity"]["sensor"]
                translations = {
                    f"component.mashina.entity.sensor.{field}.name": value["name"]
                    for field, value in labels.items()
                }
                localized = []
                await sensors(hass, entry, localized.extend)
                assert len(localized) == 12
                for entity in localized:
                    entity.platform = SimpleNamespace(
                        domain="sensor",
                        platform_name="mashina",
                        platform_translations=translations,
                        component_translations={},
                    )
                    assert entity.name == labels[entity.field]["name"], path
                    assert entity.device_info["name"] in {"Roadster", "Tourer"}
            cars.pop()
            await entry.runtime_data.async_refresh()
            assert sum(e.available for e in entities) == 6
            await entry.runtime_data.async_shutdown()
            client.stop()
    print("Home Assistant Core sensor checks passed")


if __name__ == "__main__":
    asyncio.run(run())
