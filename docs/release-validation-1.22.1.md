# MASHINA 1.22.1 localization checks

[Supported languages](languages.md) · [Home Assistant](integrations.md#home-assistant) · [Update and rollback](updating.md)

## Coverage

- Home Assistant Core 2025.4.4 loaded the integration in a disposable local environment. The test supplied two fictional vehicles, read six translated sensor names per vehicle in each of eight languages, verified unique IDs and checked the unavailable state after removing one vehicle. Catalog tests compare each setup field and placeholder with the English source.
- The web client has 1,900 interface keys and 30 example texts per translation catalog. Browser tests cover offline language changes, manifest identity, the isolated garage and a queued expense after reload. The service worker keeps only a language code for generic reminders. User-entered descriptions and settings survive language changes.
- PDF, readable CSV, calendar and notification tests cover all eight languages. Mixed-script tests check font embedding, text extraction and preservation of owner-entered text. Report checks include Arabic, Devanagari and Chinese. Machine exports retain their identifiers and integer amounts.
- Site checks covered 88 HTML pages and eight downloadable templates. Chromium and WebKit displayed the home pages at widths from 360 to 1,440 pixels. Each page links to a demo and calculator in the selected language. Telegram runs independently of the self-hosted application.
- On Windows, the standalone ZIP started in temporary storage, completed private setup and restored a backup. The Android preview passed package checks and the shared address tests. The native checks cover localized strings and permission prompts. The standalone matrix checks both Apple Silicon and Intel Macs.

## Release verification

The [GitHub Actions runs](https://github.com/kosavan/mashina/actions) record the exact revision and platform results. Release checks cover the frozen schema and migrations, an isolated restore in the production container, standalone installation, and Android and iOS builds. Schema 007 and supported offline operations remain unchanged. Upgrade the web client and server together. Home Assistant is updated separately.

Physical phone checks, a live HACS installation and delivery to a real notification recipient remain outside these automated checks. The iOS package requires signing.
