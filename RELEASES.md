# MASHINA 1.24.0

- Start a record in an empty garage, add the car and continue. Leave unknown purchase mileage blank. Record electricity in kWh and track fuel and charging costs together by currency.
- Save attachments offline with their records. Retries keep operation IDs. A failed list refresh after a successful save no longer invites a duplicate payment.
- Record one workshop bill against several tasks and schedules. Check past parts, prepare for service, assign a reminder and invite a driver with a single-use code.
- Review Fuelio CSV data before importing, undo an unchanged batch and check the new spending breakdown and 90-day outlook.
- Preview a sale PDF before downloading the same file. Check backup failures and the most recent notification dispatch run.

Back up first and sync all devices. Keep the same data directory, origin, browser storage and account. Schema 007 and the Home Assistant component at 1.22.1 are unchanged. The iOS package requires signing.

[Feature guide](docs/journeys.md) · [Update and rollback](docs/updating.md#release-1240) · [Что изменилось](docs/journeys.ru.md) · [Обновление и откат](docs/updating.ru.md#релиз-1240)

---

# MASHINA 1.23.0

- Create the first owner in your browser. Set a private, random `MASHINA_BOOTSTRAP_TOKEN` in your container dashboard, then enter it once with your username and a separate password. An empty installation stays locked without a valid code. Existing accounts need no setup.
- Choose a free listening port with `MASHINA_PORT` in the container. The built-in health check follows the port. NAS platforms can use their own HTTP check at `/api/v1/health`.
- Run under a non-root UID and GID of your choice with a dedicated data directory owned by that user. The defaults remain 10001:10001 and port 8000. The supplied Compose files retain their host port setting.

Back up before updating. Keep the same data mount, account, origin and browser storage. Schema 007 and offline operations remain compatible. The bundled Home Assistant component remains at 1.22.1. The iOS package requires signing.

[Browser setup](docs/container-image.md) · [Upgrade and rollback](docs/updating.md#release-1230) · [Установка через браузер](docs/container-image.ru.md) · [Обновление и откат](docs/updating.ru.md#релиз-1230)

---

# MASHINA 1.22.1

- Set up Home Assistant, renew a read-only key and read all six sensor names per vehicle in English, Russian, German, French, Spanish, Arabic, Hindi or Simplified Chinese. Thank you to [@lejacobdev](https://github.com/lejacobdev) for contributing the German setup messages in [#62](https://github.com/kosavan/mashina/pull/62).
- Use your language for sale PDFs, readable CSV exports, calendar entries and notifications. Reports include local fonts for Arabic, Hindi and Chinese.
- Get translated prompts on Android and iOS, localized PWA installation details and offline validation messages. The website, getting-started instructions and command-line tools now cover the same eight languages.

Schema 007, user-entered records, currency settings, sensor unique IDs and pending offline operations are preserved. Back up before updating. Update the Home Assistant component separately, then restart Home Assistant. The iOS package requires signing.

[Validation](docs/release-validation-1.22.1.md) · [Languages](docs/languages.md) · [Home Assistant](docs/integrations.md#home-assistant) · [Update and rollback](docs/updating.md#release-1221) · [Обновление и откат](docs/updating.ru.md#релиз-1221)

---

# MASHINA 1.22.0

- See the garage, upcoming service and spending together. Local Onest and Unbounded fonts load offline in both themes.
- Explore the redesigned vehicle pages, analytics, reports and quick entry forms.
- Browse the new website, multilingual guides and interactive fill-up demo. The GitHub screenshots and 20-second walkthrough use the isolated demo garage.

Schema 007, API payloads and offline queues stay compatible. See the [upgrade and rollback guide](docs/updating.md). [Validation notes](docs/release-validation-1.22.md) cover the standalone ZIP, container restore and remaining device checks.

The iOS package requires signing. [Обновление и откат](docs/updating.ru.md) · [Новый гараж](docs/roadmap.ru.md)

---

# MASHINA 1.21.0

- Repeat everyday expenses, apply keyboard dictation to a form, reuse a fuel price or save a receipt for later review.
- Search the garage, configure dashboard sections and mobile shortcuts, and browse maintenance by vehicle system.
- Compare energy costs, estimate depreciation and maintenance reserves, and export a monthly or yearly PNG with optional totals and a vehicle photo.
- Android adds a home screen widget, incoming photo/PDF sharing and optional biometric or device-credential lock on Android 11+. Native device behavior still needs hardware validation.

Schema 007 is unchanged. Back up before upgrading. The iOS package requires signing.

[Guide](docs/everyday.md) · [Инструкция](docs/everyday.ru.md) · [Update and rollback](docs/updating.md#release-1210) · [Обновление и откат](docs/updating.ru.md#релиз-1210)

---

# MASHINA 1.20.0

- **Home Assistant.** Add `kosavan/mashina` as a custom integration repository in HACS. Each vehicle gets six sensors for mileage, service, distance, days remaining, overdue tasks and the last fill-up. A dashboard example and optional private CA support are included.
- **Odometer updates.** Send timestamped km or miles from Home Assistant using a separate single-vehicle write key. The API stays off by default. See the ignition-off automation and ESPHome example.
- **LubeLogger CSV.** Review fuel, maintenance and expense exports, choose units and date order, and check duplicates before saving. Keep the original export.

Schema 007 is unchanged. Back up before upgrading. The iOS package requires signing.

[Setup guide](docs/integrations.md) · [Инструкция](docs/integrations.ru.md) · [Update and rollback](docs/updating.md#release-1200) · [Обновление и откат](docs/updating.ru.md#релиз-1200)

---

# MASHINA 1.19.0

- **Service schedule.** Set intervals by time and distance, select completed work and see the next estimated date. The garage groups upcoming costs by currency.
- **Technical specifications and parts.** Copy specifications, track installed parts by position and compare completed service lives by manufacturer.
- **Warranties and faults.** Keep receipts, claims and diagnostic notes together. Set a warranty reminder, add a workshop task and link the repair to the fault.
- **Fluid top-ups.** Review consumption between readings, set an alert threshold and link stock and expenses without posting another charge.

[Guide](docs/care.md) · [Инструкция](docs/care.ru.md) · [Update and rollback](docs/updating.md#release-1190) · [Обновление и откат](docs/updating.ru.md#релиз-1190)

---

# MASHINA 1.18.1

- **Offline sync.** Conflicted edits are projected once. Settings drafts can be retried, and temporary server failures preserve their operation IDs.
- **Backups.** Attachments captured by a snapshot remain available during export. If an attachment is damaged, the scheduled backup preserves the previous verified archive.
- **Garage and demo.** Odometer calculation handles very long histories. Demo logout invalidates the session immediately and removes temporary files after accepted requests finish.

Schema remains 007. Synchronize pending entries and keep a verified backup with the previous runtime. [Update and rollback](docs/updating.md#release-1181) · [Обновление и откат](docs/updating.ru.md#релиз-1181)

---

# MASHINA 1.18.0

- **Offline vehicle catalogue.** Choose from 63 makes and 630 models, including 37 Chrysler models. Add your own make, model or engine at any time. Chrysler model names were checked against [NHTSA vPIC](https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMake/chrysler?format=json). Engine suggestions cover 26 Chrysler models and draw on [EPA/DOE listings](https://www.fueleconomy.gov/feg/download.shtml) and manufacturer specifications. [#54](https://github.com/kosavan/mashina/issues/54)
- **Vehicle sale PDF.** See the purchase odometer and recent work up front. Mark work against components such as engine oil, brakes or the gearbox for the component summary. Specify item quantities, units, manufacturers and approvals. Choose whether to show workshop names, attachment indicators, sale comments or the last six VIN characters. [#53](https://github.com/kosavan/mashina/issues/53)
- **Server version.** Open Settings to check the release running on your server.

Schema remains 007. Synchronize pending entries and keep a verified backup with the previous runtime. [Update and rollback](docs/updating.md#release-1180) · [Обновление и откат](docs/updating.ru.md#релиз-1180)

Vibecoded with love

---

# MASHINA 1.17.0

- **Sign-in and navigation.** Sign-in fits screens from 360 px. Mobile navigation has clearer labels and contrast, supports the keyboard, and restores the garage scroll position when returning from a car profile.
- **Garage and vehicle profile.** See the nearest service reminder earlier and jump to body damage, supplies, trips or history from the vehicle profile.
- **Maintenance, receipts and import.** Switch sections with the arrow keys and find the receipt and CSV pickers above reference material.
- **Fuel, analytics and backups.** Enter volume and total or let MASHINA calculate the missing fuel amount. Keep the save action visible while entering details. Open advanced analytics filters as needed and check scheduled backup status before editing the schedule.

Schema remains 007. Synchronize pending entries and retain a verified backup with the previous runtime. [Update and rollback](docs/updating.md#release-1170) · [Обновление и откат](docs/updating.ru.md#релиз-1170)

---

# MASHINA 1.16.0

- **Renewals and calendar.** Set reminders for registration and insurance 7, 14 or 30 days ahead. Linked reminders follow the latest renewal. Download a private `.ics` calendar event.
- **Receipts and CSV templates.** Capture receipt photos offline and confirm them later to save an expense and attachment. Reuse named column mappings for history and bank CSV imports.
- **Service visits.** Prepare a workshop checklist, close selected tasks by saving the service record, and copy or download the repair report.
- **Supplies and stock.** Pin parts from service history, keep a shopping list, and track stock receipts and quantities used on a service record.
- **Trips and saved places.** Group existing expenses into trips with totals by currency. Explore places from your records without automatically loading an external map.
- **Backups and VIN.** Administrators can schedule verified daily backups with retention. Vehicle owners can explicitly request NHTSA vPIC suggestions and choose which fields to save.

Schema remains 007. Synchronize pending entries and retain a verified full backup paired with the previous Docker image or standalone package. [Update and rollback](docs/updating.md) · [Обновление и откат](docs/updating.ru.md)

---

# MASHINA 1.15.0

- **Flexible history CSV import.** Map spreadsheet columns, choose the date format and default currency, and review rows before importing. Fuel records preserve supported details and custom categories. The preview flags duplicates. [#31](https://github.com/kosavan/mashina/issues/31)
- **Registration and insurance.** See payments, expiration dates and renewal history for each car. Record inspection results, attach reports or policies, and prefill a renewal reminder. Payments also appear in spending analytics. [#45](https://github.com/kosavan/mashina/issues/45)

Schema remains 007. Synchronize pending entries and keep a complete backup paired with the previous runtime. [Update and rollback](docs/updating.md) · [Обновление и откат](docs/updating.ru.md)

---

# MASHINA 1.14.0

- Install the signed Android APK on Android 8.0 or later, or self-sign the unsigned IPA for iOS and iPadOS 16 or later.
- Connect to your own MASHINA server using its HTTPS address or a private LAN IPv4 address. Android supports a private CA explicitly installed through device settings.
- Use your existing account and garage. Each installation keeps its own browser storage and pending operations.

Schema remains 007. Synchronize pending changes before switching clients and keep a complete server backup paired with the previous runtime. [Mobile installation](docs/mobile-clients.md) · [Update and rollback](docs/updating.md) · [Русская инструкция](docs/mobile-clients.ru.md)

---

# MASHINA 1.13.0

- New fill-ups open with the device’s local date and 24-hour time. Existing fill-ups open with their saved timestamp. [Issue #38](https://github.com/kosavan/mashina/issues/38)
- Install from the [MASHINA container registry](docs/container-image.md) or run in the background on Linux, macOS or Windows with the [Docker-free distribution](docs/standalone.md). [Issue #39](https://github.com/kosavan/mashina/issues/39)
- The shared API transport and [mobile client architecture](docs/mobile-clients.md) prepare future iOS and Android development. Installable mobile apps are planned.

Schema remains 007. Synchronize pending offline entries and retain a complete backup paired with the previous image or standalone release. [Update and rollback](docs/updating.md) · [Русская инструкция](docs/updating.ru.md)

---

# MASHINA 1.12.1

- Multiple fill-ups with the same date and time are ordered by confirmed odometer, preserving completed full-tank cycles regardless of import/storage order. The cycle list includes starting and ending odometers in kilometres or miles. ([#35](https://github.com/kosavan/mashina/issues/35))
- Fuel unit prices accept three or more decimal places, such as GBP 1.759 per litre. Existing imported prices can be saved and edited online or offline. Totals keep exact rounding to currency minor units. ([#36](https://github.com/kosavan/mashina/issues/36))

Schema stays at 007, with no migration, dependency or configuration change. Existing records, attachments, IDs, settings and pending offline operations remain compatible. Existing fuel history is recalculated automatically; do not reimport or recreate entries. A full-tank baseline is still required, and partial fills, missing-entry flags, fuel types and currencies retain their existing calculation rules.

Synchronize every device and retain a verified full backup plus the previous image before updating. Follow the [update and matching data/image rollback guide](docs/updating.md) or [Russian guide](docs/updating.ru.md). Use tag `v1.12.1`, rebuild and restart, check `/api/v1/health` for version `1.12.1` and schema `007`, then reopen the browser/PWA online and check fuel analytics and a fractional unit price. Never clear browser storage with pending entries.

---

# MASHINA 1.12.0

- Vehicle creation and operation IDs work in browsers that provide secure random bytes but lack `crypto.randomUUID`, including browsers on HTTP LAN installations. ([#32](https://github.com/kosavan/mashina/issues/32))
- The fuel form localizes the default fuel, suggests fuel types and previously used stations, accepts custom names, and uses explicit 24-hour time fields. Changing the vehicle refreshes the odometer suggestion. ([#33](https://github.com/kosavan/mashina/issues/33))
- Garage cards show spending, cost per distance and average consumption when the history supports those calculations. Vehicle options on the Maintenance page are readable in both themes. ([#33](https://github.com/kosavan/mashina/issues/33))

Schema stays at 007. Existing installations keep their records, attachments, settings and pending offline operations.

[Update and rollback](docs/updating.md) · [Russian update guide](docs/updating.ru.md) · [Roadmap](docs/roadmap.md)

---

# MASHINA 1.11.0

Global unit and currency preferences for international garages:

- **Global Default Currency (`#29`)**: Choose a global default currency in **Settings** (`settings.currency`, default `RUB`) alongside per-vehicle currency overrides (`vehicle.currency`). New vehicles inherit the global currency, and new financial records (fuel, expenses, maintenance, reminders, budgets, recurring costs, body damage estimates and bank CSV imports) inherit `vehicle.currency` or fall back to `settings.currency` -> `RUB`.
- **Popular World Currencies**: Added built-in support and symbols for the 15 most popular two-decimal currencies (`RUB`, `USD`, `EUR`, `GBP`, `CNY`, `INR`, `KZT`, `BYN`, `TRY`, `AED`, `CHF`, `CAD`, `AUD`, `PLN`, `BRL`) across vehicle/record forms, analytics currency selector and bank CSV statement review, while continuing to accept any 3-letter ISO currency code `[A-Z]{3}`. Currencies are never implicitly converted or summed across codes.
- **Distance, Fuel Volume and Independent Fuel Consumption Units (`#30`)**: Configure distance (`km` or `mi`), fuel volume (`l`, `gal_us` or `gal_uk`) and fuel consumption (`l_100km`, `mpg_uk`, `mpg_us`, `km_l` or `l_100mi`) independently in **Settings**. Supports regional combinations such as UK miles (`mi`) paired with litres (`l`) and either `mpg (UK)` or `L / 100 km`.
- **Complete Localization**: All new unit and currency labels and messages are localized across all eight supported languages (`ru`, `en`, `de`, `zh`, `hi`, `es`, `ar`, `fr`), as well as PDF sale reports and readable CSV exports (`RU`/`EN`/`DE`).

Schema remains 007. Existing records, attachments, exact money arithmetic and offline operation queues remain fully backward compatible.

[Update instructions](docs/updating.md) · [Russian update instructions](docs/updating.ru.md) · [Roadmap](docs/roadmap.md)

---

# MASHINA 1.10.1

A quality, performance and polish release refining the classic MASHINA graphite and lime interface and strengthening system resilience:

- **Visual and UX Polish**: Dedicated semantic category icons and color coding (wash, tires, insurance, parking/tolls, fines, taxes, accessories, parts) in events feed and expense history; relocated '+ Add record' action to the top navigation bar; relocated vehicle card actions button with blurred background; consolidated single-row analytics filter toolbar with high-contrast chart palettes; mobile History API integration for seamless modal closing and subpage navigation via browser and hardware Back buttons; WCAG AA contrast enhancements and tabular numbers.
- **Security Hardening**: Enforced streaming request body size limits in `secure_headers` for chunked uploads without `Content-Length` (4 MB default, 22 MB for attachments/OCR, 201 MB for restores, 256 KB for machine endpoints); protected rate limiter against eviction denial-of-service using an OrderedDict LRU cache; enabled Strict-Transport-Security (HSTS) when secure cookies are configured; added immutable long-term caching for static web assets.
- **Performance and Durability**: Off-lock WebP card preview generation and backup ZIP64/SHA-256 compression outside SQLite `store.lock`; physical cleanup of deleted attachment and preview files from disk; automatic retention rotation of pre-migration backup archives; eliminated N+1 SQL queries on attachment cover lookups; batched offline synchronization fetching updated state once after flushing pending operations.
- **OCR and Demo Reliability**: Strict Tesseract OCR language verification preventing silent degradation when language packs are missing; updated synthetic demo history ensuring realistic current-month fuel and expense metrics throughout the entire calendar month.

Schema remains 007. API payloads, database models, exact money arithmetic, settings, attachments and offline operation formats remain fully backward compatible.

[Update instructions](docs/updating.md) · [Russian update instructions](docs/updating.ru.md) · [Roadmap](docs/roadmap.md)

---

# MASHINA 1.9.0

Local OCR first reads native PDF text and uses complementary image-recognition passes for scans/photos. Review conflicting candidates and reconciled service lines with tax/discounts; the experimental seven-segment reader only suggests values for cropped panels. Nothing creates financial or odometer records without review and save.

Sale PDFs, readable CSV and generic notifications support RU/EN/DE while preserving user text. Other output languages fall back to English. Machine JSON and legacy CSV retain their existing formats.

ZIP64 backup, recovery snapshots and restore stream through disk with a 20 GiB compressed/expanded bound. Browser restore uploads directly to the data volume rather than the small temporary tmpfs. Old format-1 backups remain supported. Local searchable make/model/engine suggestions work offline, include saved custom values and always allow manual entry. The starter catalogue is not a fitment database.

Schema remains 007; released migrations, stable IDs, authorization, exact sums and offline queues remain compatible. Keep the verified pre-update data backup and previous image for rollback; an older image cannot restore a new archive above its old 200 MiB bound.

[Feature scope and limits](docs/ocr-results-archives.md) · [Russian guide](docs/ocr-results-archives.ru.md) · [Update and rollback](docs/updating.md)

---

# MASHINA 1.8.1

Vehicle profiles now display the same compact, authorized WebP preview as garage
cards, avoiding another full-size download when opening a car. Existing photos work
without uploading them again. Original attachment bytes, downloads and report photos
are unchanged. Images decode asynchronously.

A browser regression uploads a large synthetic photo, opens the mobile profile,
verifies that the image renders through the preview endpoint and confirms that the
download still returns the original. No schema, API, dependency or configuration
change; preserve browser storage and offline queues when updating.

[Update and rollback](docs/updating.md) · [Russian update guide](docs/updating.ru.md)

---

# MASHINA 1.8.0

A clearer installed PWA, lighter garage photos, eight languages and more capable local OCR.

- Safe-area-aware header/menu/title in portrait and landscape, with Chromium and WebKit regression coverage.
- Compact authorized WebP card previews for existing and new photos. Original files, hashes, IDs, downloads and report images stay intact.
- Simplified Chinese, Hindi, Spanish, Arabic (RTL) and French join Russian, English and German. New catalogs load on demand; offline switching remains available.
- Clockwise rotation, crop preview, up to three selected PDF pages and editable, opt-in line items from simple labelled service tables. Normal Save remains the only financial write.
- Preserve supported old payloads, schemas 001-007, settings, attachment references, exact amounts and offline operation IDs. No schema/configuration/dependency change from 1.7.

[Update and rollback](docs/updating.md) · [Russian update guide](docs/updating.ru.md) · [Languages](docs/languages.md) · [Local OCR](docs/local-ocr.md) · [Validation](docs/release-validation-1.8.md)

Back up the complete garage and retain the old image before updating. Old servers do not accept the new language/OCR options: update backend and frontend together. Preview caches are rebuildable and not operational backups. OCR uses local rus/eng data; complex tables and difficult instrument displays still need review. Physical iPhone validation remains separate from automated WebKit coverage.

---

# MASHINA 1.7.0

German joins your garage, following [community request #20](https://github.com/kosavan/mashina/issues/20).

- Choose **Deutsch** before setup/sign-in/demo or in Settings.
- Complete German interface and isolated demo, including forms, validation, body damage, sharing and import; German date/number formatting.
- Save account language through the durable offline queue without changing personal records, exact money, currency or units.
- German README and update/rollback walkthrough; updated English/Russian guides, roadmap and product-page language metadata.
- Bundled translation catalogs are cached with the app shell for offline switching. No external translation service.
- Scroll the sidebar on shorter screens so longer German labels keep the theme and account controls reachable.

[German introduction](README.de.md) · [German update instructions](docs/updating.de.md) · [English update guide](docs/updating.md) · [Russian update guide](docs/updating.ru.md) · [Validation](docs/release-validation-1.7.md)

No schema change from 1.6.0 (007), new dependency or configuration. Update backend and frontend together; old servers reject German settings. Older installations still apply the intervening migrations. Keep a full backup and the previous image. PDF/CSV output labels, external notification payloads and OCR recognition languages retain their existing scope; German OCR is not added. User-entered content is never translated.

---

# MASHINA 1.6.0

A bodywork history for every car.

- Five interactive body views with panel/point markers and multiple issues per panel.
- Damage types, owner-assessed severity, discovery/repair dates, notes and optional contextual mileage.
- Status filters, dated repair/reopening history, soft deletion and undo.
- Local before/after photos, existing image reuse and same-car service links. Estimates remain separate from actual costs; damage never creates an expense or odometer reading.
- Mobile English/Russian dark/light UI, keyboard controls, accessible list and isolated fictional demo issues.
- Durable offline text/marker create/edit and idempotent synchronization. New photo files require an online upload and stay only in the open editor until uploaded.
- JSON/CSV and full database/file backup include damage history. Additive schema 007 preserves supported installations and snapshots older schemas before upgrade.
- Fix sequential create/photo-link saves to check authorization against the latest client state.

[Body condition guide](docs/body-damage.md) · [Russian guide](docs/body-damage.ru.md) · [Update / rollback](docs/updating.md) · [Roadmap](docs/roadmap.md)

Read the update guide first. Older images cannot open schema 007: rollback requires the matching pre-upgrade data and image. No new dependencies, external services or infrastructure changes. Generic diagrams and owner observations; physical iPhone/arm64 validation remains open.

---

# MASHINA 1.5.1

Maintenance audit, safe updates and a living bilingual roadmap.

- Fix backup restoration inside read-only non-root containers and recover from failures during every initial file swap.
- Preserve unrelated and future preferences on partial settings updates; language changes send only their own field.
- Before an installed schema upgrades, retain a private full recovery snapshot. Refuse newer/unknown/unversioned existing schemas without resetting data.
- Test actual Alembic upgrades for every supported schema 001–006 and retain immutable fingerprints of released migrations.
- Serialize overlapping offline/reconnect synchronization requests so pending records are not stranded.
- Serve bundled fonts as local files compatible with the existing self-only font policy.
- Publish shipped/planned/research roadmap, complete English user guides with separate Russian versions, and update/rollback walkthroughs for Linux, macOS and Windows.
- Extend CI with English documentation/link checks and a real production-container restore drill. Include the prior offline lazy-module caching fix.

[Roadmap](docs/roadmap.md) · [Update / rollback](docs/updating.md) · [Russian update guide](docs/updating.ru.md) · [Audit and remaining limits](docs/audit-1.5.1.md)

No schema revision, external service or infrastructure change. Preserve your existing data and environment; read the update guide before switching versions. Publication requires full Linux/native OCR/browser/container CI. Hardware-specific validation and large-archive streaming remain open.

---

# MASHINA 1.5.0

Fully local text OCR for receipts, workshop invoices/work orders, dashboard photographs and arbitrary screenshots.

- Read JPEG/PNG/WebP or a selected PDF page on the owner's server using bundled Tesseract rus+eng and Poppler. No external provider, paid API, cloud fallback or runtime model download.
- Inspect text, edit suggestions and explicitly select fields to apply to fuel, expense, maintenance or odometer drafts. All checkboxes start unchecked. Original attachment is opt-in.
- Recognition never saves a financial/mileage record. Normal Save preserves exact validation, historical mileage warnings and idempotency. Full tank, currency, trip/range/miles and ambiguous numbers are not guessed.
- Bounded on-demand processing, one job/CPU thread, private temporary files, time/resource limits, authorization and post-processing revocation checks.
- Updated roadmap includes general screenshots, workshop line-item extraction, crop/rotation and local-only future improvements.

[Local OCR guide and limits](docs/local-ocr.md) · [Roadmap](docs/roadmap.md)

First local text-recognition slice, not universal document understanding. One PDF page per request; workshop line items remain manual from extracted text. Seven-segment/unlabelled/glare-heavy dashboards may require manual input. Offline OCR needs the local server; ordinary manual offline entry continues. No schema migration or infrastructure change. Real-engine Linux CI is mandatory before publication; Windows local native OCR is not installed.

---

# MASHINA 1.4.0

English and Russian, from the first setup to daily use.

- Choose the interface language before setup/sign-in/demo and change it in Settings.
- Local UI resources cover navigation, forms, feedback, accessibility labels, date/number formatting and analytics. Account preferences synchronize safely after offline changes.
- User names, notes, documents, canonical categories, exact monetary values and units remain unchanged. The isolated demo has a separate localized presentation.
- English and Russian READMEs now have matching screenshots and Hyperframes infographics. Analytics screenshots select Volvo XC60 to avoid connecting different vehicles' fuel histories.
- Fixed administrator backup controls being hidden in Settings.
- Both README footers: Vibecoded with love ❤️

[Validation and limitations](docs/release-validation-1.4.md) · [macOS / Windows testing](docs/testing-release.md)

Russian remains the default. No schema migration, translation API or infrastructure change. Export/PDF contents and external notification payloads keep their existing language; no currency/unit conversion. Physical iPhone and separate macOS/arm64 Docker remain unverified. Existing OCR/AI and other future integrations are outside this release.

---

# MASHINA 1.3.0

A more personal garage: dedicated tire care, clearer fuel analytics and a new green Apex M identity.

- Fixed Fuel → charts to keep the selected vehicle and fuel filter, including demo and mobile.
- Reworked welcome artwork, replaced branding with the owner-approved green logo, favicon and iOS/PWA icons.
- Added dedicated Tires navigation, oldest-tire DOT, dated tread measurements and a personal replacement threshold. Unknown condition stays unknown; guidance distinguishes manufacture age from service life.
- Added private service addresses and optional coordinates. Styled OpenStreetMap view loads only after an explicit disclosed action; no automatic geocoding or GPS tracking.
- Improved per-vehicle fuel defaults and receipt/payment entry guidance. Full tank requires confirmation; no automatic screenshot recognition is claimed.
- Rebuilt the GitHub landing page in English with a Russian option, a local Hyperframes infographic and isolated demo screenshots.
- Included macOS/Windows testing, self-hosting, capture strategy and tire/location documentation.

[Installation and testing](docs/testing-release.md) · [Validation evidence and limitations](docs/release-validation-1.3.md)

Source-only release. Back up database and attachments before updating; new JSON fields are additive and no destructive migration is added. Physical iPhone, separate arm64/macOS Docker and real external notifications remain unverified. OCR and the remaining 2.0 integrations are still future work.

---

# MASHINA 1.2.0

Проверенный текущий срез персонального self-hosted гаража. Релиз фиксирует готовый
функционал по просьбе владельца; дальнейшее расширение временно остановлено.
Это не полный запланированный релиз 2.0.

## Что входит

Всё из 1.1: несколько автомобилей и их история, точные расходы/заправки/ТО,
файлы/документы, напоминания, аналитика, офлайн-очередь/PWA, изолированное демо,
шины/детали, бюджеты/план затрат, CSV, совместный доступ, локальный PDF для продажи,
опциональные Push/Telegram-напоминания, полный бэкап/восстановление/экспорт.

Дополнительно:

- Локальный банковский CSV с явным сопоставлением, проверкой совпадений и подтверждением
  связи с уже учтённой заправкой/ТО. Стабильные ID и транзакционные receipts защищают
  от повторного учёта; банковские данные приватны.
- Выключенный по умолчанию ограниченный API: ключи с выбранными автомобилями,
  сроком жизни, чтением по умолчанию и отдельным разрешением записи. Секрет показывается
  один раз. Отзыв, смена пароля, отключение аккаунта и restore аннулируют доступ.
- Необязательный read-only MCP через STDIO: машины, ограниченная история, напоминания
  и эксплуатационная аналитика. Современный 2026-07-28 и совместимый 2025-11-25 протоколы,
  проверяемый TLS, лимиты запросов/ответов и отмена. Документы/учётные записи/банковская
  сверка/бэкапы этим ключам недоступны.

## Как проверить и развернуть

[Подробная инструкция с тестовыми сценариями](docs/testing-release.md).
Исходники не содержат паролей, API-ключей, личной истории и вложений.
Перед обновлением обязательно скачайте полный бэкап на другой диск.
Миграция 006 аддитивная; восстановление проверяет архивы старых схем 001–005.
После restore внешние уведомления на паузе, machine-ключи отозваны.

## Проверки

Локально прошли 159 Pytest, 17 Vitest и все 21 headless Playwright, статические проверки
и production-сборка. Основной JS 129,1 КиБ gzip при бюджете 180 КиБ.
[Отчёт проверки](docs/release-validation-1.2.md); успешный финальный Linux Docker CI
обязателен перед публикацией тега. Ссылка на него прилагается к GitHub-релизу.
Физический iPhone, реальные внешние уведомления и отдельная arm64-машина не проверялись.

## Не включено

AI-распознавание документов с подтверждением черновика, поиск естественным языком,
Telegram-ввод расходов, OBD-II, Passkeys. Незавершённая основа распознавания сохранена
отдельно в `codex/mashina-document-review`; не подключена к стабильному UI/API.
Банковский импорт — CSV с явным сопоставлением, без прямого банковского доступа,
распознавания PDF/XLSX или автоматического принятия совпадений.

Предыдущий релиз: [MASHINA 1.1.0](https://github.com/kosavan/mashina/releases/tag/v1.1.0).
