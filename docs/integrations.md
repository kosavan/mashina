# MASHINA 1.20.0 guide

English · [Russian](integrations.ru.md)

## LubeLogger

Keep the original export and back up MASHINA. Export one vehicle and one record type per UTF-8 CSV (up to 1,000 rows and 2 MiB). Under Maintenance → Import select the vehicle and CSV, then **Import from LubeLogger**. FuelConsumed identifies fuel. Select maintenance for service/repair or expense for other costs. Check the source currency, date order (including MM/DD/YYYY) and units. US and imperial gallons differ. Review converted km, litres and totals before confirming. Repeating the same mapping and file skips duplicates. Identical rows without IDs may collapse. Check those manually.

Tested with synthetic rows matching [LubeLogger export headers](https://github.com/hargata/lubelog/blob/b515838/Helper/StaticHelper.cs). Electric charging, supplies, attachments and custom fields are outside this preset.

## Home Assistant

Setup, reauthentication and the six sensor names support all [eight languages](languages.md). Home Assistant chooses the translations independently of your MASHINA account. The component keeps vehicle names, service titles and existing unique IDs. When adapting the example card, use the actual entity IDs shown in Home Assistant.

For a private HTTPS certificate authority, place its verified public PEM certificate in the Home Assistant configuration directory as `mashina-ca.crt`. Only the MASHINA client uses this additional trust. Keep the private key off the client.

Enable `MASHINA_API_ENABLED=1` and restart MASHINA. Issue a read-only key for selected vehicles. Use a trusted HTTPS server.

- For a new installation, [open MASHINA in Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=kosavan&repository=mashina-home-assistant&category=integration) or add [kosavan/mashina-home-assistant](https://github.com/kosavan/mashina-home-assistant) to HACS as a custom repository of type Integration. Download the integration and restart Home Assistant. For manual testing, copy only [the bundled component](../custom_components/mashina) into `config/custom_components/mashina`.
- If you already use `kosavan/mashina` as a custom HACS repository, [switch sources safely](updating.md#home-assistant). Never install both copies.
- Add MASHINA in Devices & services, enter the server base URL without `/api` and supply the key. Renew expired keys via reauthentication.

Adapt [the card](mashina-card.yaml) to your entity IDs. Every five minutes the component reads GET /api/machine/v1/vehicles and /api/machine/v1/vehicles/{id}/dashboard. Missing values stay unknown. The next task includes active reminders and schedules with linked maintenance. Overdue tasks come first. Days and kilometres are ranked relative to the 30-day and 1,000-km warning windows. Negative values indicate a passed limit.

## Optional mileage updates

Create a separate write key for exactly one vehicle. This key also allows event and reminder changes. Keep the full Bearer header in Home Assistant secrets.yaml under mashina_authorization. Never include it in URLs. Get the vehicle UUID from the vehicles endpoint. Merge [the automation](mashina-ha.yaml) with your configuration, replacing the host, UUID, ignition and total odometer entities. Use a trusted vehicle sensor, never the MASHINA output. [ESPHome example](mashina-esphome.yaml) requires an existing decoded OBD-II total and ignition signal. Keep the node online until the final update arrives and retain existing encrypted API settings.

POST /api/machine/v1/vehicles/{id}/odometer accepts JSON such as
`{"value":42000,"unit":"km","measured_at":"2026-03-01T10:00:00Z"}`.
Use whole km or mi and a timezone. Retry with the same timestamp and key. A conflicting value in the same second returns 409. Verify one new odometer entry, no expense and updated service distance. Disable the automation and revoke the key to stop writes.
