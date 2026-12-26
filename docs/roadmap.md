# MASHINA roadmap

English · [Russian](roadmap.ru.md) · [Update guide](updating.md)

## 1.24.0 · Everyday records and service

[Release 1.24.0](https://github.com/kosavan/mashina/releases/tag/v1.24.0) adds first-entry vehicle creation, measured mileage, charging sessions, import review and undo, queued event attachments, multi-task service visits, driver invitations, PDF preview and spending explanations. [Features and limits](journeys.md) · [Upgrade and rollback](updating.md#release-1240).

Research remains open on per-source efficiency for split journeys, additional export formats and physical-device validation. These are not scheduled features.

## 1.23.0 · First owner in the browser

The [1.23.0 release](https://github.com/kosavan/mashina/releases/tag/v1.23.0) targets [setup from a container dashboard](container-image.md). A private installation code authorizes one owner on an empty database. The image supports a configurable listening port and a non-root runtime user who owns the data directory. Schema 007 is unchanged. [Update and rollback](updating.md#release-1230). Inclusion in a NAS catalog requires separate review by its maintainers.

## Home Assistant distribution

The [dedicated integration repository](https://github.com/kosavan/mashina-home-assistant) packages the 1.22.1 component with local brand icons and separate HACS, hassfest and Home Assistant Core checks. [HACS installed the component](https://github.com/kosavan/mashina-home-assistant/actions/runs/51561712092) in a clean Home Assistant Core 2026.10.4 environment. The domain and entity IDs remain stable. [Switching the download source](updating.md#home-assistant) is optional. Default Marketplace inclusion requires external approval. Verification on physical hardware remains open.

## 1.22.1 · Eight languages

Thanks to [@lejacobdev](https://github.com/lejacobdev) for the [German Home Assistant setup translation](https://github.com/kosavan/mashina/pull/62). This update covers setup, reauthentication and six sensor names per vehicle in all [eight languages](languages.md). It also adds translations for reports, readable CSV, reminders, calendar entries, the PWA, native clients, command-line tools and [the website](https://kosavan.github.io/mashina/).

Schema 007, vehicle data, Home Assistant unique IDs and offline queues stay compatible. [Release files for 1.22.1](https://github.com/kosavan/mashina/releases/tag/v1.22.1) are published after checks pass on the release commit. Physical device and live HACS installation checks remain open.

## Self-hosting and the Telegram demo

The website and GitHub introductions link to the [full logbook for your own server](container-image.md). You can use MASHINA without Telegram.

[Open the demo garage in Telegram](https://t.me/mashinademobot?startapp) to try MASHINA with a fictional Volvo XC60 and Porsche 911. Each account can edit and reset its own data. This separate Mini App runs in English and Russian on Telegram Serverless. It has no connection to an installed MASHINA database. The site has two walkthroughs in eight languages covering [your first expense](https://kosavan.github.io/mashina/guides/en/telegram-demo.html) and [correcting a fuel price](https://kosavan.github.io/mashina/guides/en/correcting-logbook-entries.html).

## 1.22.0 · Garage redesign

The garage brings vehicles, spending, distance and reminders together in four cards. Both themes keep the green Apex M identity, translucent controls and locally bundled Unbounded and Onest fonts. Vehicle pages, analytics, reports, the [site](../site/index.html), multilingual guides and three GitHub introductions share the new design. The Android connection screen and widget have also been updated.

Schema 007 is unchanged. The [validation notes](release-validation-1.22.md) cover the standalone ZIP, an isolated Docker instance and the generated pages. Local iOS checks cover the project metadata and font names. Physical device checks remain open. [Release files for 1.22.0](https://github.com/kosavan/mashina/releases/tag/v1.22.0) are published only after CI passes on the exact source commit.

## 1.21.0 · Released 2026-12-17

Implemented [quick entry and drafts, a personal garage, vehicle systems, cost scenarios, highlights and navigation improvements](everyday.md). Voice entry uses keyboard dictation. The diagram matches tags and keywords. Android adds a widget, incoming shares and a local lock. [Release 1.21.0](https://github.com/kosavan/mashina/releases/tag/v1.21.0) passed [checks on commit 8744df3](https://github.com/kosavan/mashina/actions/runs/50075433925), including container restore. The APK signing certificate matches 1.20.0. Native features still need physical device validation.

Last reviewed: **2026-12-22**. Shipped means implemented and tested; hardware
validation and future work are separate. Dates are not delivery promises.

## 1.20.0 — Integrations and migration

[Setup guide](integrations.md). This release includes odometer ingestion, six Home Assistant sensors per vehicle and a LubeLogger CSV preset. ESPHome hardware and HACS installation still need field validation. Default HACS catalog listing remains a separate goal.

## Project discovery

- The [interactive fuel example](https://kosavan.github.io/mashina/guides/en/demo.html) runs in the browser in eight languages. Try a partial fill and complete the cycle without an account. Reloading clears the fictional entries. The full demo garage remains isolated inside each installation.
- The [comparison guide](https://kosavan.github.io/mashina/guides/en/self-hosted-lubelogger-alternatives.html) covers migration limits and links to the CSV preset. The website links to [Home Assistant setup](integrations.md#home-assistant) and the [Docker guide](container-image.md) for the published version. The impact on discovery is still being evaluated.

- The website provides [vehicle guides in eight languages](https://kosavan.github.io/mashina/guides/en/index.html) for fuel consumption, service schedules, logbook templates, ownership costs, tire pressure and self-hosted alternatives.

- The project website includes a [vehicle logbook guide](https://kosavan.github.io/mashina/#vehicle-logbook-guide) in all eight languages.
- The website includes a [running-cost example](https://kosavan.github.io/mashina/car-cost.html) and a [mobile fill-up demo](https://kosavan.github.io/mashina/#fill-up-demo) using fictional data.
- MASHINA 1.13.0 was submitted to Self-Host Weekly and [ZimaOS App Store](https://github.com/IceWhaleTech/CasaOS-AppStore/pull/1177). Listings depend on review by each publisher. A Runtipi community-store package is being evaluated.

## 1.18.1 reliability fixes

- Preserve offline settings drafts through temporary server failures and apply
  queued edits once when showing conflicts. Keep odometer calculation usable
  on very large histories.
- Keep attachments in a backup snapshot if they are deleted during export.
  Keep the last verified scheduled backup if a live attachment is damaged.
- End demo sessions cleanly while previously accepted requests finish.

## 1.18.0 vehicle catalogue, reports and server version

- 63 offline makes and 630 models, including Chrysler. Existing saved values
  and manual entry are preserved. [Catalogue request #54](https://github.com/kosavan/mashina/issues/54)
- The sale PDF shows the purchase odometer and recent maintenance. Workshops,
  document indicators, sale comments and partial VIN are optional.
  [PDF feedback #53](https://github.com/kosavan/mashina/issues/53)
- Settings shows the version reported by the running server.

## 1.17.0 responsive interface

- Responsive sign-in, higher-contrast mobile navigation and keyboard support for maintenance tabs.
- Earlier access to the next service reminder and shortcuts to vehicle sections.
- Clearer fuel entry, receipt intake, CSV import, analytics filters and scheduled backup settings.

See the [release notes](../RELEASES.md#mashina-1170) for details.

## 1.16.0 ownership workflows

- Advance renewal reminders and a one-event calendar download.
- On-device receipt inbox and reusable column mappings for history and bank CSV.
- Service visit checklist and a shareable report from the completed visit.
- Pinned parts, a service shopping list, stock usage, trip expenses and a map of saved places.
- Administrator-controlled daily backups and opt-in NHTSA vPIC suggestions from a saved VIN.

See the [release notes](../RELEASES.md#mashina-1160) for details. The compatible-parts catalogue remains under research.

## 1.15.0 vehicle ownership

- Registration and insurance history shows payments, expiration dates and inspection results by vehicle. It supports private attachments and prefilled renewal reminders. Payments appear in spending totals. [Issue #45](https://github.com/kosavan/mashina/issues/45)
- History CSV imports support column mapping, date formats and default currencies, with a preview and duplicate detection. Supported fuel details and custom categories are preserved. [Issue #31](https://github.com/kosavan/mashina/issues/31)

## 1.14.0 mobile packages

- The release includes a signed Android APK and an unsigned iOS IPA for self-signing. Enter the private LAN IP or HTTPS address of your own MASHINA server. The owner verified the mobile previews on an iPhone and an Android tablet, including HTTPS with a private CA. [Mobile client guide](mobile-clients.md)

## 1.13.0 distribution and fill-up time

- In 1.13.0, new fill-ups use the device's local date and time when opened. Existing records retain their saved time when opened for editing. [Issue #38](https://github.com/kosavan/mashina/issues/38)
- Release delivery includes [registry-based installation](container-image.md) and [standalone background installation](standalone.md) for Linux, macOS and Windows. Verify published artifacts from the release before installing. [Issue #39](https://github.com/kosavan/mashina/issues/39)

## Release 1.12.1: fuel analytics and fractional prices

Accepted issues [#35](https://github.com/kosavan/mashina/issues/35) and [#36](https://github.com/kosavan/mashina/issues/36). Same-timestamp fill-ups use confirmed odometer order so each completed full-tank cycle contributes to analytics. The cycle list shows its starting and ending odometer in the selected distance unit. Fuel unit prices accept three or more decimal places, including imported and offline-edited records; totals still round exactly to currency minor units. Schema remains 007. Release publication requires regression checks and exact-source CI.

## Release 1.12.0

This release fixes vehicle creation in browsers without `crypto.randomUUID` and improves the fuel form with localized defaults, editable suggestions, explicit 24-hour time and vehicle-specific odometer suggestions. It also adds spending and consumption figures to garage cards and fixes option contrast in Maintenance. [Issue #32](https://github.com/kosavan/mashina/issues/32) · [Issue #33](https://github.com/kosavan/mashina/issues/33)

## Release 1.11.0: Global unit and currency settings

Shipped 2026-11-09 ([community requests #29](https://github.com/kosavan/mashina/issues/29) and [#30](https://github.com/kosavan/mashina/issues/30)): global default currency (`settings.currency`) with per-vehicle overrides (`vehicle.currency`); built-in symbols and selectors for 15 popular two-decimal currencies (`RUB`, `USD`, `EUR`, `GBP`, `CNY`, `INR`, `KZT`, `BYN`, `TRY`, `AED`, `CHF`, `CAD`, `AUD`, `PLN`, `BRL`) plus any custom 3-letter ISO currency code across forms, analytics and bank CSV statement review; independent distance (`km` / `mi`), fuel volume (`l` / `gal_us` / `gal_uk`) and fuel consumption (`l_100km` / `mpg_uk` / `mpg_us` / `km_l` / `l_100mi`) preferences supporting mixed regional setups such as UK miles with litres; localized across all eight UI languages and RU/EN/DE PDF/CSV outputs. Schema remains 007; currencies are never implicitly converted or summed across codes.

## Release 1.10.1: UI polish, security hardening and performance

Shipped 2026-11-06: semantic category icons and colors, topbar action pill, blurred vehicle card actions, single-row analytics filters and improved chart palette contrast; mobile browser Back navigation for modals; streaming body size limits, LRU rate limiting, HSTS and immutable asset caching; non-blocking preview generation and backup compression; physical disk attachment cleanup; pre-migration archive rotation; batch offline sync; strict OCR language verification. Preserves schema 007, graphite + lime identity, exact money and offline queues.

## Dusk rollback

2026-10-27: the owner requested withdrawal of Dusk, Fold M and version 1.10.0. Application, website and imagery return to the pre-redesign 1.9.0 state. The rollback preserves current data, with a complete backup, an isolated 1.9.0 startup check and record/attachment comparison before replacement. Verification and publication evidence is recorded in the rollback PR.

## Prepared for 1.9.0: OCR, outputs, archives and vehicle selection

Accepted 19.10.2026. Implemented locally: native PDF text plus complementary OCR passes,
selectable ambiguous values, reconciled tax/discount rows and an evaluated experimental
seven-segment candidate; RU/EN/DE PDF/readable CSV/notifications; disk-backed ZIP64
backup/restore up to 20 GiB; offline searchable make/model/engine suggestions with manual
input (29 makes, 123 models). Existing schema 007, user data and queues are preserved.
Local regression and visual checks passed. Publication requires exact-source CI; this is not yet a published release. [Usage and limits](ocr-results-archives.md).


## Profile photo performance 1.8.1

Vehicle profiles use the same private WebP preview as garage cards, including existing large photos. Original bytes, downloads and report images remain unchanged. A mobile browser regression verifies rendering, byte reduction and original downloads; release publication requires exact-source CI. No schema/API/configuration change.

## Release 1.8

Release 1.8.0 adds safe-area-aware installed-PWA headers, private card previews, five more UI languages and local OCR crop/rotation, up to three selected PDF pages and reviewed simple line items. No schema change from 1.6/1.7 (007), dependency or required configuration change. Update the server and frontend together: old servers reject new language/OCR options. Original photos, IDs, hashes, exact amounts, settings and offline queues are preserved. Preview files in data/previews are rebuildable caches and are excluded from full operational backups. Existing photos receive previews on their first authorized card request. Original downloads and report photos remain unchanged. Automated Chromium/WebKit and legacy upgrade/offline/restore coverage is required before publication. [OCR guide](local-ocr.md) · [Validation](release-validation-1.8.md).

## German interface 1.7

Accepted [community request #20](https://github.com/kosavan/mashina/issues/20): German setup/sign-in/settings, complete UI and isolated demo resources, German dates/numbers and offline language preference. No schema change, currency conversion or translation of owner records. [Language guide](languages.md) · [German update instructions](updating.de.md). Local and exact-source CI evidence is recorded in [release validation](release-validation-1.7.md); publication is gated on successful CI.

## Shipped feature map

| Area | Available | Limits / evidence |
|---|---|---|
| Body condition 1.6 | Five-view panel/point map, before/after images, repair statuses/history, service links | [Guide](body-damage.md); offline text/markers, online photo upload |
| Garage | Multiple cars, profiles/photos, ownership, archive/sale, manual VIN and opt-in suggestions | Profile/history tests; vPIC coverage varies by market |
| Daily records | Exact expenses, service items/parts, fuel, mileage, notes; global & per-vehicle currencies and units (1.11) | Financial invariants, edit/delete/replay tests |
| Analytics | Period/category/car filters, full-to-full fuel cycles, configurable distance/volume/consumption units (1.11) | Missing measurements stay unknown; purchase/sale separate |
| History / files | Search, filters, private images/PDF, JSON/CSV, full archive | Authorization and restore tests |
| Reminders | Dates/mileage, repeats, confirmed completion, estimates | Forecasts do not create expenses/readings |
| Tires | Dedicated section, mounting, DOT, tread measurements, thresholds | No claim of measured technical condition |
| PWA / offline | Durable queue, reload/replay safety, offline modules | Physical iPhone validation remains open |
| Ownership tools | Sharing, budgets, regular costs, reviewed CSV, sale PDF | Explicit scope and disclosure |
| OCR 1.5 | Receipts, invoices, dashboard photos, arbitrary screenshots | Local text OCR, selected PDF page, human review |
| Optional integrations | Scoped REST, read-only MCP, notifications, opt-in map | Device/external delivery checks remain open |
| UI | Eight-language setup/settings (RU/EN/DE/ZH/HI/ES/AR/FR), themes, isolated demo; EN/RU screenshots | Further device and language testing |

## Maintenance 1.5.1

Maintenance changes and their automated coverage; see Releases/Actions for verification:

- Preserve existing preferences on partial settings updates.
- Repair restore staging in read-only containers and recover failed file swaps.
- Test real upgrades of every schema 001–006; preserve files, IDs and receipts.
- Refuse unknown/newer schemas; snapshot before changing an installed schema.
- Separate English/Russian guides and document backup, update and rollback.
- Complete regression, production-container restore and release audit.
- Preserve reconnect triggers that overlap an unfinished offline synchronization.
- Serve bundled fonts as local files compatible with the existing CSP.

## 1.19.0 vehicle care

Editable service schedules with confirmed history and forecasts, a technical
passport, installed parts and warranties, a fault and diagnosis log, fluid
top-ups and a linked garage summary. These use existing service, inventory and
expense records. Checks cover offline schedule sync and restoration of a
warranty with an attachment. [Guide and limitations](care.md).

## Prioritized plan

Search discovery preparation (2026-10-12): MIT license, owner-question README,
HTML product page with SoftwareApplication metadata, sitemap and a Pages workflow
gated on successful CI for the exact source. Publication, GitHub metadata, search
console verification, indexing and directory acceptance remain externally
unverified. See [the discovery guide](discoverability.md).

Google Search Console: owner-supplied public HTML verification tag added;
ownership confirmation and sitemap submission remain owner actions.

| Priority | Planned work | Acceptance boundary |
|---|---|---|
| Ongoing | Safe upgrades | Every release tests supported schemas, restoration and offline-client compatibility |
| Ongoing | Device/accessibility/performance | Physical iPhone, arm64, actual notifications and low-power benchmarks |
| Later | Natural-language search | Local processing, permissions, measured resource budget |
| Later | Expense bot and OBD-II | Optional owner-configured components, confirmed writes |
| Later | Passkeys and more languages | Preserve existing login/data |
| Research | Compatible parts | Licensed sources and proven fitment; details below |

## Available in 1.6: interactive body damage map

An optional visual condition record in each vehicle profile, designed for mobile use.
Available in vehicle profiles. See the [usage and limits guide](body-damage.md).

- Select a body panel or place a marker on front, rear, left, right and top views;
  support multiple damage records on the same panel. Use a contemporary, curved generic
  vehicle outline rather than requiring model-specific illustrations.
- Record scratches, dents, paint chips, corrosion, cracks and other exterior damage,
  with date, optional mileage, notes, photos and owner-assessed severity.
- Track status: observed, needs repair, planned, repaired or monitoring. Use labels
  and icons as well as colors; provide an accessible list alongside the diagram.
- Link a repair to an existing maintenance event, service/location, documents and
  before/after photos. Keep estimates separate from actual expenses; linking a
  record must never count an expense twice or create a payment automatically.
- Preserve the damage and repair history after completion, vehicle sale or archive;
  distinguish current unresolved issues from past repairs.
- Store records and images locally with vehicle access controls, complete export,
  backup/restore and compatibility-preserving migrations. Support offline text/marker
  edits with idempotent sync; explain that selected new photo files require an online upload and are not durably queued.

Acceptance: on a 360 px screen, mark two separate issues on one panel, attach photos,
filter unresolved issues, link one confirmed repair and retain its original history.
Automated checks cover authorization, offline replay without duplicates,
financial linkage, backup/restore and upgrades preserving existing garages.

## Roadmap maintenance

Accepted requests and changed scope MUST update both language versions. Move work
to shipped only with code/spec/test evidence and a verified release. Keep partial
work's limits visible. The engineering constitution makes this a review requirement.

Release **1.5.0** adds the first fully local text OCR slice. Core garage, exact expenses/fuel/service, documents,
reminders, analytics, offline/PWA, backups, sharing, tires, budgets, reviewed CSV,
sale PDF, optional notifications/API/read-only MCP and Russian/English UI are shipped.

## Available in 1.5: fully local text OCR and reviewed entry

- Fuel receipts: read text and propose explicitly printed date, total, litres and unit price.
- Workshop invoices, bills and work orders: read selected PDF pages/photos, propose total
  and preserve the text for reviewing work and parts. Structured multi-page item tables follow.
- Dashboard photographs: propose labelled odometer candidates while keeping trip meters,
  range, miles and uncertain digits distinct. Available during fuel and odometer entry.
- General screenshots: banking/vehicle apps and arbitrary images; extract text and let
  the owner choose and correct values. A bank payment alone does not prove a fuel purchase.
- All processing stays on the owner's server. No paid API, external OCR, telemetry,
  runtime cloud model download or document transfer to another service.
- Recognition produces a reviewable suggestion, never an automatic financial or mileage
  record. Missing/ambiguous values remain unknown; full tank always needs human input.
- Explicit application of selected fields, optional source attachment, existing exact
  validation, historical odometer warnings and idempotent saves remain mandatory.

First vertical slice: bounded on-demand local text OCR for images and a selected PDF page,
editable field review integrated into existing expense/fuel/service/odometer forms,
Russian/English UI, authorization/resource-limit tests and real-engine CI fixtures.
Universal layout recognition and reliable reading of every instrument display are not promised.

## Follow-up OCR improvements

Manual crop/rotation; multiple selected pages; structured workshop line items/part numbers;
seven-segment display evaluation; explicit per-field alternatives and better local parsing.
Optional local-only vision models may be evaluated later against CPU/RAM budgets; no cloud fallback.

## Remaining product work

1. Review language feedback and evaluate additional interface languages.
2. Natural-language history search, optional expense-entry Telegram bot and OBD-II component.
3. Passkeys and additional sign-in methods.
4. Continue device/accessibility/performance and backup/restore verification alongside every slice.

## Research: compatible spare parts

The vehicle profile supports manual VIN entry and owner-reviewed suggestions from
NHTSA vPIC. Research a searchable vehicle-specific parts catalogue:

- Search OEM part numbers, manufacturer articles and documented equivalents; start with
  common service parts such as filters, plugs and brakes. Save confirmed parts to the car
  and reuse them in maintenance records and a personal shopping list.
- Check fitment against engine, transmission, production date, market and equipment codes
  where available. A VIN or similar-looking article alone is not proof of compatibility;
  incomplete matches must be marked as unverified.
- Research legally reusable open datasets and manufacturer catalogues before selecting
  an integration. Record licence, coverage, provenance and update date. Prefer local import,
  local search and owner-maintained entries, with no mandatory paid service.
- Any external lookup must be optional and explicitly initiated by the owner; do not send
  a stored VIN to a third party automatically. Core garage and saved parts remain usable offline.

Research starting points: [NHTSA vPIC](https://vpic.nhtsa.dot.gov/) provides basic VIN
decoding, not a replacement for a compatible-parts catalogue. Its market coverage and
local database resource requirements need evaluation. [TecDoc](https://www.tecalliance.net/solutions/tecdoc)
provides vehicle-to-part matching, but is a licensed commercial option, not an assumed
open database. A suitable comprehensive openly licensed parts source has not yet been
confirmed; this is a research milestone before committing to catalogue coverage.

Physical iPhone, macOS/arm64 Docker and real notification delivery still need device-level
validation. Owner testing does not block automated implementation and regression work.
Dates and future release numbers are intentionally not committed before validation.
