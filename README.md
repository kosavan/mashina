<p align="center">
  <img src="design/identity/exports/mashina-header.svg" width="320" alt="MASHINA" />
</p>

<p align="center">
  <strong>A self-hosted car logbook that works offline.</strong><br />
  Track service, fuel and costs on your phone. Keep your receipts and history on your server.
</p>

<p align="center">
  <strong><a href="https://kosavan.github.io/mashina/guides/en/demo.html">Try a fill-up without installing</a></strong> ·
  <a href="https://kosavan.github.io/mashina/#fill-up-demo">Watch the app in 20 seconds</a> ·
  <a href="docs/container-image.md">Install with Docker</a> ·
  <a href="docs/standalone.md">Run without Docker</a>
</p>

<p align="center">
  English · <a href="README.ru.md">Russian</a> · <a href="README.de.md">Deutsch</a> ·
  <a href="https://github.com/kosavan/mashina/releases">Releases</a> ·
  <a href="docs/roadmap.md">Roadmap</a> ·
  <a href="docs/updating.md">Update</a> ·
  <a href="docs/self-hosting.md">Hosting guide</a>
</p>

**Coming from LubeLogger?** [Preview a CSV import](docs/integrations.md#lubelogger) before saving. **Using Home Assistant?** [Add six sensors per car](docs/integrations.md#home-assistant) or [use the dashboard card](docs/mashina-card.yaml).

![MASHINA: capture, understand and maintain your vehicles. Actual product with isolated synthetic demo data.](docs/assets/en/mashina-overview.png)

[Everyday features in 1.21](docs/everyday.md) · [Work out your running costs](https://kosavan.github.io/mashina/car-cost.html) · [Compare self-hosted logbooks](https://kosavan.github.io/mashina/guides/en/self-hosted-lubelogger-alternatives.html)

If MASHINA fits your garage, use **Star** at the top of this page to find it again.

## A garage worth keeping up to date

MASHINA is a modern, open-source, self-hosted vehicle maintenance tracker and car
logbook. Keep service history, repairs, mileage, fuel and expenses on your own
server, with a mobile-friendly interface and private local storage.

- **Every vehicle, one history.** Photos, ownership, mileage, service, parts and private documents.
- **Quick fuel and expense entry.** Exact money, itemized costs, receipts and vehicle-specific defaults.
- **Analytics you can trust.** Full-to-full fuel consumption, separate purchase/sale values and clear missing-data states.
- **Bodywork with a memory.** [Interactive damage map](docs/body-damage.md), before/after photos, repair status and linked service history.
- **Tires deserve their own space.** Mounting history, manufacture codes, dated tread measurements and care guidance.
- **Built for your phone.** Dark/light themes, touch-friendly controls and an installable PWA. English, German, Russian, Simplified Chinese, Hindi, Spanish, Arabic and French UI, selectable at setup and in Settings. See [languages](docs/languages.md) and the [German update guide](docs/updating.de.md).
- **Local by default.** Durable offline entries, safe synchronization, SQLite + local files and complete backup/restore.

Sharing, budgets, sale-history PDFs and reviewed CSV imports are included. Notifications and a scoped API/local MCP are optional. Service addresses stay local; external maps load only when you choose. No required cloud, paid API or telemetry.

## Try it before adding your own data

In the [browser example](https://kosavan.github.io/mashina/guides/en/demo.html), log 39 litres over 520 km or try a partial fill followed by a full tank. Entries stay in the tab and disappear on reload.

For the full app, start MASHINA and choose **Explore the demo garage** (select English first) on the welcome screen. Explore two fictional vehicles, costs, fuel, tires and service history. Each demo session has its own temporary database and files, isolated from your real garage.

<details>
<summary>See the actual garage and analytics</summary>

![Garage with fictional demo cars](docs/assets/en/garage.png)
![Analytics calculated from isolated demo history](docs/assets/en/analytics.png)

</details>

## Self-host in a few commands

Use the [pre-built container](docs/container-image.md) with Docker Engine or Docker Desktop, or install [without Docker](docs/standalone.md) as a background service on Linux, macOS or Windows.

Linux with Docker Engine + Compose:

~~~sh
git clone https://github.com/kosavan/mashina.git
cd mashina
cp .env.example .env
mkdir -p data
sudo chown 10001:10001 data
docker compose up -d --build
docker compose exec mashina /app/.venv/bin/python -m backend.cli create-admin
~~~

Open **http://localhost:8000**. Your data live in **./data**. Use HTTPS for remote access and iPhone PWA installation.

See the [mobile client guide](docs/mobile-clients.md) for PWA installation,
Android APKs and iOS IPA self-signing.

**[Full deployment & backup guide](docs/self-hosting.md)** · **[macOS Terminal / Windows PowerShell](docs/testing-release.md)**

## Questions from car owners

### How do I track car maintenance?

Add your vehicle, then record each service with its date, odometer reading, parts
and cost. Attach receipts, review the history and set date or mileage reminders.
See the [installation guide](docs/self-hosting.md) to start your own garage.

### How do I remember when I last changed my oil?

Save the oil change as a service entry and search your vehicle history for it.
The recorded date, mileage and parts stay together. Set the next reminder using
your vehicle's service schedule; estimated mileage is not a measured reading.

### Can I use miles, GBP and litres per 100 km together?

Yes. In **Settings**, choose **GBP** as the default currency, **Miles (mi)**
for distance, **Liters (L)** for fuel volume and **L / 100 km** for fuel
consumption. You can set a different currency for each vehicle. Changes to
the default currency leave the currencies on saved records intact.

### Where do I find upcoming registration and insurance renewals?

Open **Registration and insurance** and select a vehicle. The section shows
the current expiration dates and previous payments. Registration records can
also include the inspection result and its report. The same payments appear
in spending analytics.

### How do I import existing fuel records from a spreadsheet?

Save the spreadsheet as UTF-8 CSV and open **Maintenance → Import**. Check the
suggested column mapping, choose the date format and set the default currency
for rows without one. For a fuel-only file, choose **Fill-up** as the default
record type. Include the odometer reading in kilometres and fuel volume in
litres where applicable. Review the amounts and dates before confirming the
import.

### What can I do from the vehicle and maintenance screens?

Use the service checklist to prepare a visit, then save the work and export its
report. Pin a part from service history, mark it for purchase, or link a used
quantity to a service record. Group existing expenses into a trip to see the
totals by currency. On the places map, open the external map only for a place
you choose. Vehicle owners can also explicitly request VIN suggestions from
NHTSA vPIC and choose which fields to save.

### Is this a self-hosted alternative to vehicle maintenance apps?

Yes. MASHINA runs on your own computer or server with Docker. It stores your
garage in SQLite and local files, supports complete backups and includes a
phone-friendly PWA. You manage HTTPS and backups. Some actions, including photo
uploads, require a connection; physical iPhone validation remains open.

### MASHINA and LubeLogger

Both projects cover self-hosted maintenance and fuel tracking. Compare the
workflows you actually need, rather than assuming feature parity.

| Consideration | MASHINA | LubeLogger |
|---|---|---|
| Main stack | React / FastAPI / SQLite | ASP.NET Core; LiteDB and PostgreSQL dependencies |
| Installation | Docker or standalone on Linux, macOS and Windows | Docker image or standalone Windows executable |
| Try it | [Browser fill-up example](https://kosavan.github.io/mashina/guides/en/demo.html) and an isolated demo inside your installation | Public hosted demo linked from its README |
| License | MIT | MIT |

MASHINA emphasizes a mobile PWA, durable offline entries, a body-damage map and
dedicated tire history. This does not assert that LubeLogger lacks those features.
LubeLogger facts were checked against its
[official repository](https://github.com/hargata/lubelog) on 2026-10-12; consult
its current documentation before choosing. The [1.20.0 guide](docs/integrations.md) covers the LubeLogger CSV preset, Home Assistant and odometer updates. Keep the original export.

## License

MASHINA's original code is available under the [MIT license](LICENSE).
Third-party components and assets retain their respective licenses.

## Under the hood

React + TypeScript + Vite · FastAPI · SQLite/WAL · local attachments. A modular monolith in one non-root application container, designed for a small home server.

**[Development & tests](docs/development.md)** · **[Architecture](specs/001-mashina-platform)** · **[Fuel capture](docs/fuel-capture.md)** · **[Tires & service locations](docs/tires-and-locations.md)** · **[API & MCP](docs/machine-access.md)**

[Roadmap: shipped, next and research](docs/roadmap.md). Local OCR includes crop/rotation, up to three PDF pages and reviewed simple invoice line items. Garage cards use compact private previews without changing original photos.
complex invoice layouts, specialized dashboard recognition, natural-language search,
an expense-entry bot, OBD-II and reviewed VIN/parts lookup are planned.
For existing installations, follow the [backup, update and rollback guide](docs/updating.md).

Built with [Spec Kit](https://github.com/github/spec-kit); identity developed with [logo-design-skill](https://github.com/kaankiziltug/logo-design-skill), infographic authored with [Hyperframes](https://github.com/heygen-com/hyperframes).

Vibecoded with love ❤️
