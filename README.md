<p align="center">
  <strong>English</strong> · <a href="README.ru.md">Russian</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a> · <a href="README.es.md">Español</a> · <a href="README.hi.md">हिन्दी</a> · <a href="README.ar.md">العربية</a> · <a href="README.zh.md">简体中文</a>
</p>

[![MASHINA — a self-hosted car logbook with offline entry. The garage shown uses fictional demo data.](docs/assets/en/mashina-overview.png)](https://kosavan.github.io/mashina/)

**MASHINA is an open-source car logbook you host on your own server.** Log a fill-up on your phone, check when you last changed the oil and see what each car costs to run. Your records, photos and receipts stay on your server. The full app works without Telegram.

<p align="center">
  <strong><a href="docs/container-image.md">Install with Docker</a></strong> ·
  <a href="docs/standalone.md">Without Docker</a>
</p>

<p align="center">
  <a href="https://t.me/mashinademobot?startapp"><img src="docs/assets/en/telegram.svg" alt="Open Telegram demo" height="40" /></a><br />
  The demo uses fictional data and runs separately from your server.
</p>

[1.23.0](RELEASES.md) · [Releases](https://github.com/kosavan/mashina/releases) · [Update an installation](docs/updating.md) · [Roadmap](docs/roadmap.md) · [Hosting guide](docs/self-hosting.md)

## A record for every car

| From your phone | What you can do |
| --- | --- |
| [At the pump](docs/fuel-capture.md) | Enter any two of volume, price per litre and total. MASHINA calculates the third and tracks consumption between full tanks. |
| [At the workshop](docs/everyday.md) | Prepare a checklist, record parts and labour, attach receipts and set reminders by date or mileage. |
| [After a dent](docs/body-damage.md) | Mark the damage on a body diagram, attach before and after photos and link the repair. |
| [At a tire change](docs/tires-and-locations.md) | Keep mounting dates, manufacture codes, tread measurements and care notes for each set. |
| [At the end of the month](https://kosavan.github.io/mashina/car-cost.html) | Review spending by category and currency. Purchase and sale amounts stay separate from running costs. |

You can also share a vehicle, track budgets, review bank CSV imports and export a PDF history for a buyer. The installable app includes light and dark themes and [eight interface languages](docs/languages.md).

**Moving from LubeLogger?** Keep the original export and [review your CSV before importing](docs/integrations.md#lubelogger). [Compare self-hosted logbooks](https://kosavan.github.io/mashina/guides/en/self-hosted-lubelogger-alternatives.html).

**Using Home Assistant?** [Add six sensors per car](docs/integrations.md#home-assistant) or [use the dashboard card](docs/mashina-card.yaml).

## Install on your own server

Use the [pre-built container](docs/container-image.md) with Docker Engine or Docker Desktop, or [run without Docker](docs/standalone.md) on Linux, macOS or Windows. If you already have a garage, follow the [backup, update and rollback guide](docs/updating.md).

**Installing from a NAS dashboard?** [Set a one-time code and create the first owner in the browser](docs/container-image.md). No terminal is needed for account setup.

### Build from source on Linux

With Docker Engine and Compose installed, run the following commands. The last one creates your administrator account interactively.

~~~sh
git clone https://github.com/kosavan/mashina.git
cd mashina
cp .env.example .env
mkdir -p data
sudo chown 10001:10001 data
docker compose up -d --build
docker compose exec mashina /app/.venv/bin/python -m backend.cli create-admin
~~~

Open **http://localhost:8000**. Keep the **./data** directory and your private **.env** file. Use HTTPS for remote access and iPhone PWA installation.

[Deployment and backups](docs/self-hosting.md) · [macOS and Windows](docs/testing-release.md) · [PWA, Android APK and iOS self-signing](docs/mobile-clients.md) · [German update guide](docs/updating.de.md)

## Take a test drive

The **Telegram demo** gives each account its own garage with a Volvo XC60 and a Porsche 911. [Log a car wash for the Volvo](https://kosavan.github.io/mashina/guides/en/telegram-demo.html) or [correct a fuel price](https://kosavan.github.io/mashina/guides/en/correcting-logbook-entries.html) and check the charts. Use fictional data only. You can reset the garage at any time. The demo is available in English and Russian.

[Watch the 20-second video](https://kosavan.github.io/mashina/#fill-up-demo) or try the [browser demo](https://kosavan.github.io/mashina/guides/en/demo.html). Enter 39 litres over 520 km to get **7.5 L/100 km**. Try a partial fill followed by a full tank. Entries disappear when you reload the tab.

**On your own server**, select **English → Explore the demo garage** on the welcome screen. Each session has a temporary database and its own files, isolated from your personal garage.

<details>
<summary><strong>See the garage and a single car’s running costs</strong></summary>

![The two demo cars, with mileage and upcoming service](docs/assets/en/garage.png)

![Spending and fuel analytics for the demo Volvo XC60](docs/assets/en/analytics.png)

</details>

## Everyday questions

<details>
<summary><strong>What works offline?</strong></summary>

You can save entries on your device. Keep the app open when you reconnect so pending entries can sync. New attachments and receipt recognition need a connection to your server. Wait for synchronization before clearing browser data. Physical iPhone validation is still pending.

MASHINA uses SQLite and local files with full backup and restore. It requires no cloud account or paid API and sends no telemetry. External maps open only when you choose a place. Notifications, scoped API access and local MCP are optional.

</details>

<details>
<summary><strong>When did I last change the oil?</strong></summary>

Save each oil change as a service entry with its date, odometer reading, parts and cost. Search the vehicle history to see the last change. Set the next reminder from the service schedule. Estimated mileage and measured readings are shown separately.

</details>

<details>
<summary><strong>Can I use miles, GBP and litres per 100 km together?</strong></summary>

In **Settings**, choose **GBP** as the default currency, **Miles (mi)** for distance, **Liters (L)** for fuel volume and **L / 100 km** for consumption. Each car can have a different currency. Changing the default leaves the currencies on saved records intact.

</details>

<details>
<summary><strong>Where are registration and insurance renewals?</strong></summary>

Open **Registration and insurance** and select a car to see expiration dates and past payments. Registration records can also include the inspection result and its report. The same payments appear in spending analytics.

</details>

<details>
<summary><strong>Can I import fuel records from a spreadsheet?</strong></summary>

Save a UTF-8 CSV and open **Maintenance → Import**. Check the suggested columns and date format. Set the currency for rows without one. For a fuel-only file, choose **Fill-up** as the default record type. Include kilometre readings and litres where applicable. Review amounts and dates before confirming.

</details>

<details>
<summary><strong>Can I track a workshop visit, parts or a trip?</strong></summary>

Save the work from a service checklist and export the visit report. Pin a part from service history, mark it for purchase or link a used quantity to a service record. Group existing expenses into a trip for totals by currency. Vehicle owners can request VIN suggestions from NHTSA vPIC and choose which fields to keep.

</details>

<details>
<summary><strong>How does MASHINA compare with LubeLogger?</strong></summary>

Both support self-hosted maintenance and fuel tracking. Try the workflows that matter to you.

| | MASHINA | LubeLogger |
| --- | --- | --- |
| Stack | React, FastAPI, SQLite | ASP.NET Core, LiteDB and PostgreSQL dependencies |
| Installation | Docker or standalone on Linux, macOS and Windows | Docker image or standalone Windows executable |
| Demo | [Browser fill-up](https://kosavan.github.io/mashina/guides/en/demo.html) and an isolated garage on your installation | Hosted demo linked from its README |
| License | MIT | MIT |

LubeLogger details were checked against its [official repository](https://github.com/hargata/lubelog) on 2026-10-12. Consult its current documentation before choosing. The [1.20.0 integration guide](docs/integrations.md) covers the LubeLogger CSV preset, Home Assistant and odometer updates.

</details>

## Development

The frontend uses React, TypeScript and Vite. The FastAPI backend uses SQLite/WAL and local attachments. The modular monolith runs in one non-root application container on a small home server.

[Development and tests](docs/development.md) · [Architecture](specs/001-mashina-platform) · [API and MCP](docs/machine-access.md) · [Roadmap](docs/roadmap.md)

Local OCR supports cropping, rotation, up to three PDF pages and review of simple invoice line items. The garage uses private previews and keeps original photos intact. Complex invoices, specialised dashboard recognition, natural-language search, an expense-entry bot, OBD-II and reviewed VIN/parts lookup remain on the roadmap.

If MASHINA fits your garage, use **Star** at the top of the repository to find it again.

## License and credits

MASHINA's original code is available under the [MIT license](LICENSE). Third-party components and assets retain their licenses, including [Onest](frontend/public/fonts/Onest-OFL.txt) and [Unbounded](frontend/public/fonts/Unbounded-OFL.txt).

Built with [Spec Kit](https://github.com/github/spec-kit). The identity was developed with [logo-design-skill](https://github.com/kaankiziltug/logo-design-skill) and the original infographic with [Hyperframes](https://github.com/heygen-com/hyperframes).

Vibecoded with love ❤️
