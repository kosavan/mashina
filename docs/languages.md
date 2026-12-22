# Interface languages

English · [Russian](languages.ru.md) · [Deutsch introduction](../README.de.md)

MASHINA supports **English**, **Deutsch**, **Russian**, **Simplified Chinese**, **Hindi**, **Spanish**, **Arabic** and **French**. Arabic uses right-to-left layout. Russian remains
the default. Choose a language before setup/sign-in/demo, or under
**Settings → App language** (**Einstellungen → App-Sprache** in German).

The local browser preference survives reload. Account language is saved through
the existing durable offline queue and synchronizes when connected. Changes send
only the language field and preserve other account preferences. Update frontend
and backend together: servers before 1.7 accept Russian/English, 1.7 additionally
accepts German, and 1.8 accepts all eight preferences.
Previously supported payloads and pending financial operations remain compatible.

Bundled resources cover navigation, forms, accessibility labels, known validation
messages, analytics, body damage and an isolated fictional demo presentation.
All eight languages use their own date/number formatting; German uses `de-DE`. New language catalogs load on demand and all public catalogs are precached for offline use. Your currency, units, exact monetary amounts,
IDs, custom categories, names, notes and files do not change. Demo presentation
never rewrites its stored records or canonical financial categories.

From 1.22.1, sale PDFs, readable CSV files, calendar labels and generic external
notifications support all eight languages. Reports embed local fonts, including
Arabic, Devanagari and Simplified Chinese. User content and machine JSON/legacy
CSV keys stay unchanged. See [output languages](ocr-results-archives.md).

The Android and iOS wrappers follow the system or app language. The [Home Assistant
integration](integrations.md#home-assistant) follows Home Assistant. The standalone
launcher and admin commands use the system locale and fall back to English.
Command names, file paths and machine-readable values stay stable.

OCR still uses the bundled Russian/English Tesseract data; changing the interface
language does not add recognition languages. No runtime translation service is used.

[English update/rollback](updating.md) · [German update/rollback](updating.de.md) ·
[Validation](release-validation-1.7.md)
