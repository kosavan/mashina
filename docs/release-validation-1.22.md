# MASHINA 1.22.0 release validation

Prepared 21 December 2026 from the 1.21 code line. These local checks cover the release candidate.
[Update and rollback](updating.md) · [Roadmap](roadmap.md) · [Russian roadmap](roadmap.ru.md)

## Design decisions

The green Apex M remains the signature. Unbounded sets titles and Onest sets
text and tabular values. Local WOFF2 files, their licenses and versioned offline
assets ship with the web client. The report renderer embeds static font subsets.
The garage uses four separate summaries and keeps the selected car, spending,
odometer and reminders readable at phone widths. The six spending bars use the
same monthly totals as the chart. The marks below distance are decorative.
Translucent controls have a reduced-transparency treatment. Mobile and desktop
reuse existing Radix components and chart interactions.

## Acceptance checks

| Area | Evidence |
| --- | --- |
| App | TypeScript, ESLint, Prettier and 58 unit tests passed. The main entry is 92.3 KiB gzipped against a 180 KiB budget. |
| Journeys | 83 Playwright cases passed, including both themes, 360 px layouts, keyboard navigation, offline edits, queue upgrade, multilingual input and installed PWA safe areas. |
| Public site | All 66 HTML pages and eight CSV templates built. Canonical and language links and the public asset boundary passed. Layouts were checked at 360 and 1440 px in Chromium and WebKit. |
| GitHub | Three localized README covers and screenshots use synthetic data. The mobile recording is 20 seconds. Local previews were checked in Chromium and WebKit. |
| Server | Windows ran 353 tests with 12 OCR and text extraction skips. All 365 cases passed in Linux with Tesseract and Poppler. Schema 007 and the released migration fingerprints are unchanged. |
| Packaging | The Windows ZIP booted, completed private setup and restored a backup in temporary storage using Python 3.14.11 and SQLite 3.55. A read-only Docker container running as UID 10001 passed backup, restore, restart and real PNG and PDF OCR tests. |
| Mobile | Android preview packaging, signature and 26 server-address tests passed. iOS plist and static font names were checked. |

## Local test environment

The LAN demo uses separate temporary storage and an internal Docker network.
The preview image reuses the locally available runtime with unchanged locked
dependencies, with the candidate backend and web build in a new directory.
The gateway serves the website and README previews separately. It opens a
demo session with the light theme on the first visit. The normal application
retains its own sign-in flow and theme preference.

The [Actions runs](https://github.com/kosavan/mashina/actions) record the production Dockerfile checks, platform builds and iOS compilation separately. Only the local Android preview uses a temporary signing identity. The release APK must match the signing certificate from 1.21.0. The iOS archive requires signing. Physical phone checks remain pending.
