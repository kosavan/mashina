import csv
import io
import json
from datetime import date
from decimal import Decimal
from types import SimpleNamespace

import pytest
from pypdf import PdfReader

from backend.output_locale import CATALOG, LOCALES, number, output_locale, translate
from backend.tests.test_api import mutate
from backend.tests.test_notifications import subscription
from backend.tests.test_renewal_schedule import add_renewal


@pytest.mark.parametrize(
    "locale,heading,amount,stamp",
    [
        ("ru", "ИСТОРИЯ АВТОМОБИЛЯ", "1 234,56", "01.02.2026"),
        ("en", "VEHICLE HISTORY", "1,234.56", "01/02/2026"),
        ("de", "FAHRZEUGHISTORIE", "1.234,56", "01.02.2026"),
        ("zh", "车辆历史", "1,234.56", "2026/02/01"),
        ("hi", "वाहन का इतिहास", "1,234.56", "01/02/2026"),
        ("es", "HISTORIAL DEL VEHÍCULO", "1.234,56", "01/02/2026"),
        ("ar", "سجل السيارة", "1,234.56", "01/02/2026"),
        ("fr", "HISTORIQUE DU VÉHICULE", "1 234,56", "01/02/2026"),
    ],
)
def test_localized_pdf_readable_csv_and_unchanged_machine_exports(
    client, locale, heading, amount, stamp
):
    car = mutate(client, "vehicle", {"name": "Топливо", "brand": "My Custom Make"}).json()["record"]
    event = mutate(
        client,
        "event",
        {
            "vehicle_id": car["id"],
            "kind": "maintenance",
            "occurred_at": "2026-02-01",
            "amount": "1234.56",
            "description": "Двигатель",
            "category": "Моя категория",
        },
    ).json()["record"]
    mutate(client, "settings", {"locale": locale})
    response = client.post(
        f"/api/v1/vehicles/{car['id']}/sale-report",
        json={"include_costs": True, "include_descriptions": True},
    )
    assert response.status_code == 200
    reader = PdfReader(io.BytesIO(response.content))
    text = "\n".join(page.extract_text() for page in reader.pages)
    assert heading in text and amount in text and stamp in text
    assert reader.metadata.title == translate("История автомобиля | MASHINA", locale)
    assert "VEHICLE HISTORY" not in text or locale == "en"
    assert "Топливо" in text and "Двигатель" in text  # user-owned values equal to system labels
    rows = list(
        csv.reader(
            io.StringIO(client.get("/api/v1/export.csv?readable=true").content.decode("utf-8-sig"))
        )
    )
    assert rows[0][0] == translate("Дата", locale)
    assert rows[0][-1] == translate("Пробег, км", locale)
    assert rows[1][0] == stamp
    assert rows[1][1] == "Топливо" and rows[1][4] == "Двигатель"
    assert rows[1][2] == translate("Обслуживание и ремонт", locale)
    assert rows[1][3] == "Моя категория"
    assert rows[1][5] == amount
    legacy = list(
        csv.reader(io.StringIO(client.get("/api/v1/export.csv").content.decode("utf-8-sig")))
    )
    assert legacy[0] == ["entity", "id", "vehicle_id", "event_id", "data_json"]
    exported = next(json.loads(row[4]) for row in legacy[1:] if row[1] == event["id"])
    assert exported["amount_minor"] == 123456 and exported["description"] == "Двигатель"
    assert client.get("/api/v1/export.json").json()["events"][0]["id"] == event["id"]


def test_readable_csv_escapes_formula_text_without_mutating_records(client):
    car = mutate(client, "vehicle", {"name": "=1+1"}).json()["record"]
    mutate(
        client,
        "event",
        {
            "vehicle_id": car["id"],
            "kind": "note",
            "occurred_at": "2026-01-01",
            "description": "@SUM(1)",
        },
    )
    rows = list(
        csv.reader(
            io.StringIO(client.get("/api/v1/export.csv?readable=true").content.decode("utf-8-sig"))
        )
    )
    assert rows[1][1] == "'=1+1" and rows[1][4] == "'@SUM(1)"
    assert client.get("/api/v1/state").json()["vehicles"][0]["name"] == "=1+1"


def test_output_catalog_and_exact_number():
    assert output_locale("ja") == "en"
    for label, translations in CATALOG.items():
        assert set(translations) == LOCALES - {"ru"}, label
        assert all(text.strip() for text in translations.values()), label
        assert translate(label, "ru") == label
    assert number(Decimal("9999999999.99"), "en", 2) == "9,999,999,999.99"
    assert number(Decimal("9999999999.99"), "hi", 2) == "9,99,99,99,999.99"
    assert number(Decimal("-1234567.89"), "hi", 2) == "-12,34,567.89"
    assert number(Decimal("0.01"), "hi", 2) == "0.01"


@pytest.mark.parametrize(
    "locale,expected",
    [
        ("ru", "Есть напоминание"),
        ("en", "A service reminder"),
        ("de", "Eine Wartungserinnerung"),
        ("zh", "保养提醒"),
        ("hi", "रखरखाव"),
        ("es", "recordatorio de mantenimiento"),
        ("ar", "تذكير بالصيانة"),
        ("fr", "rappel d’entretien"),
    ],
)
def test_generic_notification_payload_is_localized_without_private_details(
    monkeypatch, locale, expected
):
    from backend import notification_transport as transport

    captured = []
    monkeypatch.setattr(
        transport,
        "telegram_request",
        lambda token, method, payload: captured.append(payload) or (200, {}, b'{"ok":true}'),
    )
    assert transport.send_telegram("unused", "123", locale).state == "accepted"
    assert expected in captured[0]["text"]
    assert "123" not in captured[0]["text"]

    def webpush(destination, **params):
        captured.append(json.loads(params["data"]))
        return SimpleNamespace(status_code=201, headers={}, content=b"")

    monkeypatch.setattr("pywebpush.webpush", webpush)
    monkeypatch.setattr(transport, "validate_subscription", lambda _: None)
    assert transport.send_push(subscription(), "unused", locale).state == "accepted"
    assert captured[1] == {
        "title": "MASHINA",
        "body": captured[0]["text"].removeprefix("MASHINA: "),
    }


@pytest.mark.parametrize("locale", sorted(LOCALES))
def test_calendar_summary_is_localized_and_private(client, locale):
    car = mutate(client, "vehicle", {"name": "Private vehicle"}).json()["record"]
    event = add_renewal(client, car["id"], date(2026, 1, 1), date(2027, 1, 1))
    mutate(client, "settings", {"locale": locale})
    ics = client.get(f"/api/v1/renewals/{event['id']}/calendar").text
    assert f"SUMMARY:{translate('Продлить страховку', locale)}\r\n" in ics
    assert "DTSTART;VALUE=DATE:20270101\r\n" in ics
    assert "Private" not in ics
    for label in ("Продлить страховку", "Продлить регистрацию"):
        assert len(("SUMMARY:" + translate(label, locale)).encode("utf-8")) <= 75


def test_mixed_script_names_use_embedded_fonts_without_translation(client):
    name = "我的车 · سيارة · गाड़ी · Ёлка"
    car = mutate(client, "vehicle", {"name": name}).json()["record"]
    mutate(client, "settings", {"locale": "en"})
    response = client.post(f"/api/v1/vehicles/{car['id']}/sale-report", json={})
    reader = PdfReader(io.BytesIO(response.content))
    fonts = [font.get_object() for font in reader.pages[0]["/Resources"]["/Font"].values()]
    for script in ("Arabic", "Devanagari", "SC"):
        assert any(
            "NotoSans" + script in font["/BaseFont"] and "/FontFile2" in font["/FontDescriptor"]
            for font in fonts
        )
    text = reader.pages[0].extract_text()
    for original in name.split(" · "):
        assert original in text


def test_push_device_defaults_to_account_language_without_translating_custom_label(client):
    from backend.notifications import initialize_identity

    initialize_identity(client.app.state.store)
    mutate(client, "settings", {"locale": "fr"})
    detail = subscription()
    detail.pop("label")
    endpoint = "/api/v1/notifications"
    client.post(endpoint + "/push", json=detail).raise_for_status()
    assert client.get(endpoint).json()["push"][0]["label"] == "Cet appareil"
    detail["label"] = "Это устройство"
    client.post(endpoint + "/push", json=detail).raise_for_status()
    assert client.get(endpoint).json()["push"][0]["label"] == "Это устройство"


def test_dispatch_resolves_locale_for_current_recipient(client, monkeypatch):
    from backend.notification_delivery import provider_transport
    from backend import notification_delivery as delivery

    captured = []
    monkeypatch.setattr(
        delivery, "send_push", lambda destination, private_key, locale: captured.append(locale)
    )
    provider_transport("push", "{}", {"private_key": "not-a-key", "locale": "de"})
    assert captured == ["de"]
