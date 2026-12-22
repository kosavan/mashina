"""Translate only application-owned output labels; never stored user text."""

from datetime import date
import json
from pathlib import Path
from typing import Literal, get_args

Locale = Literal["ru", "en", "de", "zh", "hi", "es", "ar", "fr"]
LOCALES = frozenset(get_args(Locale))
CATALOG = json.loads(Path(__file__).with_name("output_locales.json").read_text(encoding="utf8"))


def output_locale(value: object) -> Locale:
    return value if isinstance(value, str) and value in LOCALES else "en"


def user_locale(store, actor):
    rows = store.query("SELECT settings FROM users WHERE id=?", (actor,))
    return output_locale(json.loads(rows[0]["settings"]).get("locale", "ru")) if rows else "ru"


def user_units(store, actor):
    rows = store.query("SELECT settings FROM users WHERE id=?", (actor,))
    settings = json.loads(rows[0]["settings"]) if rows else {}
    return {
        "currency": settings.get("currency", "RUB"),
        "distance_unit": settings.get("distance_unit", "km"),
        "volume_unit": settings.get("volume_unit", "l"),
        "consumption_unit": settings.get("consumption_unit", "l_100km"),
    }


def translate(label, locale):
    return CATALOG.get(label, {}).get(output_locale(locale), label)


def date_label(value: str | None, locale: Locale = "ru") -> str:
    if not value:
        return translate("Не указана", locale)
    pattern = {"de": "%d.%m.%Y", "ru": "%d.%m.%Y", "zh": "%Y/%m/%d"}.get(locale, "%d/%m/%Y")
    return date.fromisoformat(value[:10]).strftime(pattern)


def number(value, locale="ru", decimals=0):
    raw = f"{value:,.{decimals}f}"
    if locale == "hi":
        # Indian grouping uses three digits at the right and pairs to the left.
        digits, point, fraction = raw.replace(",", "").partition(".")
        sign = "-" if digits.startswith("-") else ""
        digits = digits.removeprefix("-")
        parts = [digits[-3:]]
        for end in range(len(digits) - 3, 0, -2):
            parts.append(digits[max(0, end - 2) : end])
        return sign + ",".join(reversed(parts)) + point + fraction
    if locale in {"de", "es"}:
        return raw.translate(str.maketrans({",": ".", ".": ","}))
    if locale in {"ru", "fr"}:
        return raw.replace(",", " ").replace(".", ",")
    return raw
