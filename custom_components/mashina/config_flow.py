"""Connect using an owner-issued read key."""

from urllib.parse import urlsplit
import voluptuous as vol
from homeassistant.config_entries import ConfigFlow
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.selector import TextSelector, TextSelectorConfig, TextSelectorType
from homeassistant.helpers.update_coordinator import UpdateFailed
from . import DOMAIN, fetch


class MashinaFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        errors = {}
        if user_input:
            url = user_input["url"].strip().rstrip("/")
            try:
                parts = urlsplit(url)
                if (
                    parts.scheme not in ("https", "http")
                    or not parts.hostname
                    or parts.username
                    or parts.query
                    or parts.fragment
                ):
                    raise ValueError()
                data = {"url": url, "token": user_input["token"].strip()}
                cars = await fetch(self.hass, data, "")
                if not isinstance(cars, list):
                    raise ValueError()
                for car in cars:
                    if not isinstance(car, dict) or not car.get("id"):
                        raise ValueError()
                if cars:
                    await fetch(self.hass, data, "/" + cars[0]["id"] + "/dashboard")
            except ConfigEntryAuthFailed:
                errors["base"] = "invalid_auth"
            except (UpdateFailed, ValueError):
                errors["base"] = "cannot_connect"
            else:
                await self.async_set_unique_id(url)
                self._abort_if_unique_id_configured()
                return self.async_create_entry(title=parts.hostname, data=data)
        return self.async_show_form(
            step_id="user",
            errors=errors,
            data_schema=vol.Schema(
                {
                    vol.Required("url"): str,
                    vol.Required("token"): TextSelector(
                        TextSelectorConfig(type=TextSelectorType.PASSWORD)
                    ),
                }
            ),
        )

    async def async_step_reauth(self, entry_data):
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(self, user_input=None):
        errors = {}
        entry = self._get_reauth_entry()
        if user_input:
            data = {**entry.data, "token": user_input["token"].strip()}
            try:
                await fetch(self.hass, data, "")
            except ConfigEntryAuthFailed:
                errors["base"] = "invalid_auth"
            except UpdateFailed:
                errors["base"] = "cannot_connect"
            else:
                return self.async_update_reload_and_abort(entry, data_updates=data)
        return self.async_show_form(
            step_id="reauth_confirm",
            errors=errors,
            data_schema=vol.Schema(
                {
                    vol.Required("token"): TextSelector(
                        TextSelectorConfig(type=TextSelectorType.PASSWORD)
                    ),
                }
            ),
        )
