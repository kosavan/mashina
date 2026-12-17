"""One device per granted vehicle."""

from datetime import date
from homeassistant.components.sensor import SensorEntity, SensorDeviceClass
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from . import DOMAIN

FIELDS = {
    "odometer": ("Odometer", "km"),
    "next_service": ("Next service", None),
    "remaining_km": ("Service distance", "km"),
    "remaining_days": ("Service days", "d"),
    "overdue": ("Overdue", None),
    "last_fill": ("Last fill", None),
}


async def async_setup_entry(hass, entry, async_add_entities):
    coordinator = entry.runtime_data
    known = set()

    def discover():
        new = set(coordinator.data) - known
        known.update(new)
        if new:
            async_add_entities(
                [VehicleSensor(entry, vehicle, field) for vehicle in new for field in FIELDS]
            )

    discover()
    entry.async_on_unload(coordinator.async_add_listener(discover))


class VehicleSensor(CoordinatorEntity, SensorEntity):
    _attr_has_entity_name = True

    def __init__(self, entry, vehicle, field):
        super().__init__(entry.runtime_data)
        self.vehicle = vehicle
        self.field = field
        prefix = f"{entry.entry_id}_{vehicle}"
        self._attr_unique_id = f"{prefix}_{field}"
        self._attr_device_info = {
            "identifiers": {(DOMAIN, prefix)},
            "name": self.coordinator.data[vehicle]["name"],
            "manufacturer": "MASHINA",
        }
        self._attr_name, self._attr_native_unit_of_measurement = FIELDS[field]
        if field == "last_fill":
            self._attr_device_class = SensorDeviceClass.DATE

    @property
    def available(self):
        return super().available and self.vehicle in self.coordinator.data

    @property
    def native_value(self):
        value = self.coordinator.data.get(self.vehicle, {}).get(self.field)
        return date.fromisoformat(value) if self.field == "last_fill" and value else value
