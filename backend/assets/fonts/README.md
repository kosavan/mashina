# MASHINA typography

ReportLab embeds subsets of Onest (410 and 650) and Unbounded (510) in
vehicle reports. These local static instances match the two variable web
fonts. See [Onest](Onest-OFL.txt) and [Unbounded](Unbounded-OFL.txt) licenses.

## Local report fonts for Arabic, Hindi and Simplified Chinese

The renderer loads Noto Sans only when a report contains text in the corresponding
script, including vehicle and part names in a different language from the report.
HarfBuzz shapes Arabic and Devanagari glyphs. Reports embed searchable Unicode
text in the matching fonts. No runtime font download is needed.

The three fonts use the SIL Open Font License 1.1. Static instances were built
with fontTools 4.69.1 at weight 400 and default width. For Noto Sans SC, the
subset includes every available Basic Multilingual Plane code point. Hinting
and OpenType layout features were removed before instantiation.

| Upstream source | License | Original variable TTF SHA-256 |
| --- | --- | --- |
| [Noto Sans Arabic](https://github.com/google/fonts/tree/main/ofl/notosansarabic) | [OFL](NotoSansArabic-OFL.txt) | `63111b5b2e074dd48cc67692e0a2726d86ee94c1c37fe8598257b7b4e87e869e` |
| [Noto Sans Devanagari](https://github.com/google/fonts/tree/main/ofl/notosansdevanagari) | [OFL](NotoSansDevanagari-OFL.txt) | `14ec4af41f27482216d1c2229f417ff9b1425e1babb014e57d1d40d03229853e` |
| [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc) | [OFL](NotoSansSC-OFL.txt) | `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da` |

## Manrope for legacy artwork and OCR test fixtures

Source: https://github.com/google/fonts/blob/main/ofl/manrope/Manrope[wght].ttf
Upstream Git blob: 75274da58537d6123b14f2cd0c355ad4681fc2b3
Original SHA-256: 3ae11c49db0455a3cc33e37d380f20fdb8c7f8b41dc07625c177e3d87a9d6ae6
License: SIL Open Font License 1.1 (OFL.txt), copyright remains with the upstream authors.
Regular (400) and Bold (700) are static instances generated using fontTools.varLib.instancer. No production download or fontTools dependency is needed. Full Cyrillic/Latin character coverage is retained.
