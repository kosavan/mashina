<p align="center">
  <a href="README.md">English</a> · <a href="README.ru.md">Русский</a> · <strong>Deutsch</strong> · <a href="README.fr.md">Français</a> · <a href="README.es.md">Español</a> · <a href="README.hi.md">हिन्दी</a> · <a href="README.ar.md">العربية</a> · <a href="README.zh.md">简体中文</a>
</p>

[![MASHINA — selbst gehostetes Fahrzeugtagebuch mit Offline-Eingabe. Zu sehen ist die fiktive Demo-Garage.](docs/assets/de/mashina-overview.png)](https://kosavan.github.io/mashina/de/)

**MASHINA ist ein quelloffenes Fahrzeugtagebuch für deinen eigenen Server.** Trage Tankvorgänge am Smartphone ein, schlage den letzten Ölwechsel nach und vergleiche die laufenden Kosten deiner Fahrzeuge. Einträge, Fotos und Belege bleiben auf deinem Server. MASHINA funktioniert auch ohne Telegram.

<p align="center">
  <strong><a href="docs/container-image.md">Docker-Setup (EN)</a></strong> ·
  <a href="docs/standalone.md">Ohne Docker (EN)</a>
</p>

<p align="center">
  <a href="https://t.me/mashinademobot?startapp"><img src="docs/assets/de/telegram.svg" alt="Telegram-Demo öffnen" height="40" /></a><br />
  Die Demo läuft mit fiktiven Daten und ist von deinem Server getrennt.
</p>

[1.23.0](RELEASES.md) · [Releases](https://github.com/kosavan/mashina/releases) · [Update und Wiederherstellung](docs/updating.de.md) · [Roadmap (EN)](docs/roadmap.md) · [Installation (EN)](docs/self-hosting.md)

## Für jedes Fahrzeug eine eigene Historie

| Wann | Was du festhalten kannst |
| --- | --- |
| [An der Tankstelle](https://kosavan.github.io/mashina/guides/de/fuel-consumption-calculator.html) | Gib zwei Werte aus Menge, Literpreis und Betrag ein. MASHINA berechnet den dritten Wert und den Verbrauch zwischen zwei Volltankungen. |
| [In der Werkstatt](https://kosavan.github.io/mashina/guides/de/car-maintenance-log-template.html) | Erfasse Arbeiten, Teile und Kosten. Hänge Belege an und richte Erinnerungen nach Datum oder Kilometerstand ein. |
| Nach einem Schaden | Markiere die Stelle an der Karosserie, füge Vorher- und Nachher-Fotos hinzu und verknüpfe die Reparatur. |
| [Beim Reifenwechsel](https://kosavan.github.io/mashina/guides/de/tire-pressure-and-history.html) | Verfolge Montagezeiten, DOT-Alter und gemessene Profiltiefe für jeden Reifensatz. |
| [Am Monatsende](https://kosavan.github.io/mashina/guides/de/car-running-costs.html) | Prüfe Ausgaben, Budgets und wiederkehrende Zahlungen. Kauf und Verkauf werden getrennt erfasst. |

Du kannst Fahrzeuge mit getrennten Eigentümer- und Fahrerrechten teilen, Bank-CSV-Dateien vor dem Import prüfen, Daten als JSON oder CSV exportieren und vollständige Sicherungen erstellen. API und MCP sind optional. [LubeLogger-Import und Home Assistant (EN)](docs/integrations.md)

## Home Assistant

Aktiviere die API und erstelle für die gewünschten Fahrzeuge einen Schlüssel mit Lesezugriff. Füge [das separate Repository](https://github.com/kosavan/mashina-home-assistant) in HACS als benutzerdefinierte Integration hinzu, installiere sie und starte Home Assistant neu. Gib beim Einrichten von MASHINA die HTTPS-Adresse deines Servers ohne `/api` und den Schlüssel ein. Die Einrichtung und die sechs Sensornamen pro Fahrzeug verwenden die Sprache von Home Assistant. Die eindeutigen IDs bleiben beim Update erhalten.

<a id="installation"></a>

## Installation mit Docker

Im [NAS-Dashboard](docs/container-image.md) kannst du einen einmaligen Code festlegen und das erste Konto direkt im Browser erstellen.

Unter Linux brauchst du Docker Engine und Compose, auf macOS und Windows Docker Desktop mit Linux-Containern. Für bestehende Installationen gilt die [Update-Anleitung](docs/updating.de.md).

~~~sh
git clone https://github.com/kosavan/mashina.git
cd mashina
~~~

### Linux und macOS

~~~sh
cp .env.example .env
mkdir -p data
~~~

Unter Linux gibst du dem Containerbenutzer mit `sudo chown 10001:10001 data` Schreibzugriff.

### Windows PowerShell

~~~powershell
Copy-Item .env.example .env
New-Item -ItemType Directory -Path data
~~~

### Start auf allen Plattformen

~~~sh
docker compose up -d --build
docker compose exec mashina /app/.venv/bin/python -m backend.cli create-admin
~~~

Der letzte Befehl erstellt das Eigentümerkonto interaktiv. Die öffentliche Registrierung ist geschlossen. Öffne **http://localhost:8000** und wähle **Deutsch**. Für Fernzugriff nutze einen HTTPS-Reverse-Proxy und konfiguriere `MASHINA_ORIGIN` sowie `MASHINA_SECURE_COOKIES=1`. [Installationsdetails auf Englisch](docs/self-hosting.md)

## Probefahrt

In der **Telegram-Demo** hat jedes Konto eine eigene Garage mit einem Volvo XC60 und einem Porsche 911. [Erfasse eine Autowäsche für den Volvo](https://kosavan.github.io/mashina/guides/de/telegram-demo.html) oder [korrigiere einen Kraftstoffpreis](https://kosavan.github.io/mashina/guides/de/correcting-logbook-entries.html) und prüfe die Diagramme. Verwende nur fiktive Daten. Du kannst die Garage jederzeit zurücksetzen. Die Demo ist auf Englisch und Russisch verfügbar.

Sieh dir das [20-Sekunden-Video](https://kosavan.github.io/mashina/#fill-up-demo) an oder trage in der [Browser-Demo](https://kosavan.github.io/mashina/guides/de/demo.html) 39 Liter für 520 km ein. Das ergibt **7,5 l/100 km**. Probiere auch eine Teilbetankung vor der nächsten Volltankung aus. Beim Neuladen verschwinden die Einträge.

**Auf deinem eigenen Server** wählst du auf dem Anmeldebildschirm **Deutsch → Demo-Garage erkunden**. Die beiden fiktiven Fahrzeuge und ihre Einträge liegen in einer eigenen temporären Datenbank, getrennt von deiner persönlichen Garage.

<details>
<summary><strong>Garage und Kosten eines Fahrzeugs ansehen</strong></summary>

![Die Fahrzeuge in der Demo-Garage mit Kilometerstand und nächster Wartung](docs/assets/de/garage.png)

![Ausgaben und Verbrauch des Volvo XC60 aus der Demo-Garage](docs/assets/de/analytics.png)

</details>

## Häufige Fragen

<details>
<summary><strong>Was funktioniert offline?</strong></summary>

Die installierbare Web-App speichert Offline-Einträge auf dem Gerät. Lass die App nach dem Wiederverbinden geöffnet, damit sie die Einträge synchronisiert. Neue Dateianhänge und die lokale Texterkennung benötigen eine Serververbindung. Lösche Browserdaten erst nach der Synchronisierung.

</details>

<details>
<summary><strong>Welche Sprachen stehen zur Verfügung?</strong></summary>

Wähle unter **Einstellungen → App-Sprache** zwischen Deutsch, Englisch, Russisch, vereinfachtem Chinesisch, Hindi, Spanisch, Arabisch und Französisch. Russisch ist voreingestellt. Du kannst zwischen hellem und dunklem Design wechseln.

Die Sprache ändert weder Währungen und Einheiten noch persönliche Namen, Notizen und Dokumente. Die Oberfläche benötigt keine Übersetzungs-API. PDF- und CSV-Beschriftungen sowie externe Benachrichtigungen haben einen eigenen [Sprachumfang (EN)](docs/languages.md).

Die lokale Texterkennung mit Tesseract unterstützt russische und englische Vorlagen. Deutsche OCR-Sprachdaten sind nicht enthalten. Prüfe das Ergebnis vor dem Speichern.

</details>

## Betrieb und Entwicklung

Bewahre `data` und die private `.env` auf. Lade vollständige Sicherungen auf einen anderen physischen Datenträger herunter und prüfe die Wiederherstellung. Physische iPhone- und separate arm64-Tests stehen noch aus.

[Sicher aktualisieren und zurückrollen](docs/updating.de.md) · [Entwicklung und Tests (EN)](docs/development.md) · [Roadmap (EN)](docs/roadmap.md)

## Lizenz

Der ursprüngliche Code von MASHINA steht unter der [MIT-Lizenz](LICENSE). Komponenten und Schriften anderer Anbieter behalten ihre Lizenzen, darunter [Onest](frontend/public/fonts/Onest-OFL.txt) und [Unbounded](frontend/public/fonts/Unbounded-OFL.txt).

Vibecoded with love ❤️
