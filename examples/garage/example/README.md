# Three checks for a self-hosted car logbook

[Русский](README.ru.md)

These examples use [MASHINA 1.22.1](https://github.com/kosavan/mashina/releases/tag/v1.22.1) and fictional data. A fresh test garage keeps the mileage and receipts in your personal garage untouched. Install with [Docker](https://github.com/kosavan/mashina/blob/v1.22.1/docs/container-image.md) or [a standalone archive](https://github.com/kosavan/mashina/blob/v1.22.1/docs/standalone.md). Use localhost or trusted HTTPS for the offline test.

## 1. Does an expense survive a reload without a signal?

Open the English demo garage on your installation and wait for the service worker to finish installing. Reload once online. Disconnect the client, save one expense for 777.77 and reload while still offline. Check that the entry is visible, reconnect, wait for **All saved**, then reload again. In the [browser test](https://github.com/kosavan/mashina/blob/v1.22.1/frontend/tests/app.spec.ts#L173-L217), one matching event remains on the server and the stored amount is 77,777 minor units. Keep the app open when reconnecting. Clearing browser storage can discard unsynced entries.

[Watch the test and inspect the screenshots](../demo/)

## 2. Can you catch a unit mistake before importing a fill-up?

Download the [one-row LubeLogger CSV](lubelogger-fuel-us.csv). It uses the project’s synthetic test fixture. It contains a US date, miles, US gallons and a US dollar total. On your own test installation, create an empty vehicle with a starting odometer below 1,609 km. Open **Maintenance → Import**, select the vehicle and CSV, and choose **Import from LubeLogger**. Set the date order to month/day/year, currency to USD and units to miles and US gallons.

| Source | Expected preview |
| --- | --- |
| 2/13/2026 | 13 February 2026 |
| 1,000 mi | 1,609 km |
| 10 US gal | 37.854 L |
| $40.25 | 4,025 cents in storage |

Confirm the row once, then preview the same file with the same mapping. It should be marked as a duplicate. Stop at that second preview. [See the integration test](https://github.com/kosavan/mashina/blob/v1.22.1/backend/tests/test_integrations.py#L45-L91).

Back up before importing personal data. Identical rows without IDs may collapse. The preset does not transfer custom fields, attachments or electric charging history. Keep your original export.

## 3. What changes on a service dashboard?

Use a private test vehicle. Log an oil change at 32,000 km. Link that visit to a 10,000 km maintenance schedule, then record a fill-up at 40,720 km. The target is 42,000 km and the dashboard should show **1,280 km left**. A later reading of 41,000 km leaves 1,000 km.

![Glance with a fictional maintenance schedule](glance.png)

The preview was rendered by Glance 0.8.8 from the MASHINA dashboard response for this test garage. [Install the Glance widget](https://github.com/kosavan/community-widgets/tree/catalog/mashina-vehicle/widgets/mashina-kosavan) or use the [Home Assistant integration](https://github.com/kosavan/mashina-home-assistant) and its [example card](https://github.com/kosavan/mashina-home-assistant/blob/main/mashina-card.yaml). Each integration needs a private, read-only key for the vehicles you choose. Never put the key in a URL or screenshot. Use a separate key per client.

Home Assistant refreshes every five minutes. Check the odometer, next service, remaining kilometres, remaining days, overdue count and last fill date. A missing time limit stays unknown. No OBD reader is needed for an entry made in the logbook.

The public [browser calculator](https://kosavan.github.io/mashina/guides/en/demo.html) only demonstrates fuel calculations. The full tests use an installed server. The examples, tests and documentation were prepared with AI assistance.
