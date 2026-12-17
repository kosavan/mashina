"""Local MASHINA vehicle dashboards."""

from datetime import timedelta

from aiohttp import ClientError
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
import logging

DOMAIN = "mashina"


async def fetch(hass, config, path):
    session = async_get_clientsession(hass)
    try:
        async with session.get(
            config["url"] + "/api/machine/v1/vehicles" + path,
            headers={"Authorization": "Bearer " + config["token"]},
            allow_redirects=False,
            timeout=12,
        ) as response:
            if response.status in (401, 403):
                raise ConfigEntryAuthFailed
            if response.status != 200:
                raise UpdateFailed(f"HTTP {response.status}")
            return await response.json()
    except (TimeoutError, ClientError, ValueError) as err:
        raise UpdateFailed("Cannot read MASHINA") from err


async def async_setup_entry(hass, entry):
    async def update():
        results = {}
        for car in await fetch(hass, entry.data, ""):
            vehicle = car["id"]
            results[vehicle] = {
                "name": car["name"],
                **await fetch(hass, entry.data, f"/{vehicle}/dashboard"),
            }
        return results

    entry.runtime_data = DataUpdateCoordinator(
        hass,
        logging.getLogger(__name__),
        name=DOMAIN,
        config_entry=entry,
        update_method=update,
        update_interval=timedelta(minutes=5),
    )
    await entry.runtime_data.async_config_entry_first_refresh()
    await hass.config_entries.async_forward_entry_setups(entry, ["sensor"])
    return True


async def async_unload_entry(hass, entry):
    return await hass.config_entries.async_unload_platforms(entry, ["sensor"])
