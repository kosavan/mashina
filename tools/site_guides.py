"""Render translated guides without a runtime or a build dependency."""

from html import escape
from json import dumps, loads
from pathlib import Path
from posixpath import relpath
import csv
import io
from string import Template
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
BASE = "https://kosavan.github.io/mashina/"
REPO = "https://github.com/kosavan/mashina"
DEMO_BOT = "mashinademobot"
TELEGRAM = f"https://t.me/{DEMO_BOT}?startapp"
LOCALES = ("en", "ru", "de", "fr", "es", "hi", "ar", "zh-Hans")
TOPICS = {
    "fuel": "fuel-consumption-calculator",
    "service": "car-maintenance-schedule",
    "log": "car-maintenance-log-template",
    "cost": "car-running-costs",
    "compare": "self-hosted-lubelogger-alternatives",
    "tires": "tire-pressure-and-history",
    "telegram": "telegram-demo",
    "correction": "correcting-logbook-entries",
}
HOME = {lang: "index.html" if lang == "en" else f"{lang.lower()}/index.html" for lang in LOCALES}
LEGACY_COST = {"en": "car-cost.html", "ru": "stoimost-vladeniya.html"}
SOURCES = {
    "compare": (
        ("LubeLogger", "https://docs.lubelogger.com/"),
        ("MyGarage", "https://github.com/homelabforge/mygarage"),
        ("Fuelio", "https://www.fuel.io/faq/backup-and-import/"),
        ("Drivvo", "https://www.drivvo.com/en/"),
        ("MASHINA", REPO),
    ),
    "tires": (("NHTSA", "https://www.nhtsa.gov/vehicle-safety/tires"),),
}
PUBLIC_ASSETS = {
    "assets/favicon.svg": "frontend/public/favicon.svg",
    "assets/garage.png": "docs/assets/en/garage.png",
    "assets/garage-ru.png": "docs/assets/ru/garage.png",
    "assets/mashina-overview-ru.png": "docs/assets/ru/mashina-overview.png",
    **{
        f"fonts/{name}": f"frontend/public/fonts/{name}"
        for name in ("Unbounded.woff2", "Onest.woff2", "Unbounded-OFL.txt", "Onest-OFL.txt")
    },
    "assets/mashina-overview.png": "docs/assets/en/mashina-overview.png",
    "assets/car-cost-analytics.png": "docs/assets/en/analytics.png",
    "assets/car-cost-analytics-ru.png": "docs/assets/ru/analytics.png",
    "assets/fill-up-demo.mp4": "docs/assets/en/fill-up-demo.mp4",
    "assets/fill-up-demo.webp": "docs/assets/en/fill-up-demo.webp",
    "assets/volvo-demo.webp": "frontend/public/volvo-demo.webp",
    "assets/fuel-calculator.js": "site/assets/fuel-calculator.js",
    "assets/fill-up.js": "site/assets/fill-up.js",
}


def article_path(lang, topic):
    if topic == "cost" and lang in LEGACY_COST:
        return LEGACY_COST[lang]
    return f"guides/{lang.lower()}/{TOPICS[topic]}.html"


def index_path(lang):
    return f"guides/{lang.lower()}/index.html"


def demo_path(lang):
    return f"guides/{lang.lower()}/demo.html"


def csv_path(lang):
    return f"guides/{lang.lower()}/vehicle-logbook.csv"


def local_link(page, target):
    return relpath(target, str(Path(page).parent).replace("\\", "/"))


def canonical(page):
    return BASE if page == "index.html" else BASE + page


def telegram_button(ui):
    return f"""<a class="button telegram" href="{TELEGRAM}" rel="noreferrer">
      <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none"
           stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
        <path d="M21 3 2 11l7 3 4 7 8-18ZM9 14 21 3"/>
      </svg>{escape(ui["tryTelegram"])}
    </a>"""


def telegram_invite(ui):
    return f"""<div class="telegram-invite">
      {telegram_button(ui)}
      <p>{escape(ui["telegramNote"])}</p>
    </div>"""


def installation_link(lang):
    if lang in ("en", "ru"):
        guide = "container-image.ru.md" if lang == "ru" else "container-image.md"
        return f"{REPO}/blob/main/docs/{guide}"
    return f"{REPO}/blob/main/README.{lang.split('-')[0]}.md#installation"


def home_pages(content):
    texts = loads((SITE / "home.json").read_text(encoding="utf-8"))
    template = Template((SITE / "index.html").read_text(encoding="utf-8"))
    pages = {}
    for lang, page in HOME.items():
        ru = lang == "ru"
        suffix = "-ru" if ru else ""
        overview = f"{BASE}assets/mashina-overview{suffix}.png"
        schema = {
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            "name": "MASHINA",
            "url": canonical(page),
            "description": texts[lang]["description"],
            "applicationCategory": "LifestyleApplication",
            "operatingSystem": "Docker; Web browser",
            "downloadUrl": REPO,
            "license": f"{REPO}/blob/main/LICENSE",
            "screenshot": overview,
            "inLanguage": LOCALES,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
        }
        labels = {**content[lang]["ui"], **texts[lang]}
        # Keep the original bilingual bookmarks and deep links working.
        if lang in ("ru", "en"):
            other = "en" if ru else "ru"
            anchor = "vehicle-logbook-guide" if ru else "vehicle-logbook-guide-ru"
            footer = (
                f'<a href="{local_link(page, HOME[other])}#{anchor}" '
                f'id="{anchor}" lang="{other}">{escape(texts[other]["how"])}</a>'
            )
        else:
            footer = f'<a href="{local_link(page, index_path(lang))}">{escape(labels["articles"])}</a>'
        pages[page] = template.substitute(
            {k: escape(v) for k, v in labels.items()},
            lang=lang,
            canonical=canonical(page),
            alternates=alternate_links(HOME),
            schema=dumps(schema, ensure_ascii=False).replace("<", r"\u003c"),
            overview=overview,
            repo=REPO,
            docs=f"{REPO}/blob/main/docs",
            suffix=suffix,
            root="" if lang == "en" else "../",
            home="index.html",
            directory=lang.lower(),
            footerGuide=footer,
            direction=' dir="rtl"' if lang == "ar" else "",
            languageMenu=language_menu(page, labels, HOME, content, lang),
            ext=".ru.md" if ru else ".md",
            hosting="container-image.ru.md" if ru else "self-hosting.md",
            importAnchor="#переход-с-lubelogger" if ru else "#lubelogger",
            guideId=f"vehicle-logbook-guide{suffix}",
            costLink=article_path(lang, "cost"),
            installFull=escape(content[lang]["ui"]["install"]),
            installation=installation_link(lang),
            telegramButton=telegram_button(labels),
            telegramGuide=local_link(page, article_path(lang, "telegram")),
            correctionGuide=local_link(page, article_path(lang, "correction")),
        )
    return pages


def alternate_links(paths):
    links = {**paths, "x-default": paths["en"]}
    return "\n  ".join(
        f'<link rel="alternate" hreflang="{lang}" href="{canonical(path)}">'
        for lang, path in links.items()
    )


def language_menu(page, ui, paths, content, current):
    links = []
    for lang, target in paths.items():
        active = ' aria-current="page"' if lang == current else ""
        name = escape(content[lang]["ui"]["name"])
        links.append(
            f'<a lang="{lang}" hreflang="{lang}" href="{local_link(page, target)}"{active}>'
            f"{name}</a>"
        )
    return f"""
    <details class="locale">
      <summary>{escape(ui["name"])}</summary>
      <nav class="guide-languages" aria-label="{escape(ui["languages"])}">{"".join(links)}</nav>
    </details>"""


def document(lang, page, title, description, ui, alternates, menu, body, layout="cost-guide"):
    home = local_link(page, HOME[lang])
    directory = local_link(page, index_path(lang))
    preview = "mashina-overview-ru.png" if lang == "ru" else "mashina-overview.png"
    direction = ' dir="rtl"' if lang == "ar" else ""
    return f"""<!doctype html>
<html lang="{lang}"{direction}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{escape(title)} | MASHINA</title>
  <meta name="description" content="{escape(description)}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="{escape(title)} | MASHINA">
  <meta property="og:description" content="{escape(description)}">
  <meta property="og:url" content="{BASE}{page}">
  <meta property="og:image" content="{BASE}assets/{preview}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="robots" content="index,follow,max-image-preview:large">
  <link rel="canonical" href="{BASE}{page}">
  {alternate_links(alternates)}
  <link rel="icon" href="{local_link(page, "assets/favicon.svg")}" type="image/svg+xml">
  <link rel="stylesheet" href="{local_link(page, "style.css")}">
</head>
<body>
  <a class="skip" href="#main">{escape(ui["skip"])}</a>
  <header>
    <a class="wordmark" dir="ltr" href="{home}">MASHINA</a>
    <div class="tools"><a class="directory" href="{directory}">{escape(ui["articles"])}</a>{menu}</div>
  </header>
  <main id="main"><article class="{layout}">{body}</article></main>
  <footer><a class="wordmark" dir="ltr" href="{home}">MASHINA</a>
    <a href="{directory}">{escape(ui["articles"])}</a>
    <a dir="ltr" href="{REPO}">GitHub ↗</a>
  </footer>
</body>
</html>
"""


def fuel_label(ui):
    return escape(ui.get("fuelShort", f"{ui['fuel']} ({ui['litres']})"))


def calculator(page, ui):
    def label(key):
        return escape(ui[key])

    script = local_link(page, "assets/fuel-calculator.js")
    return f"""
  <section class="fuel-tool" aria-label="{label("calculate")}" data-fuel-calculator>
    <div><label for="fuel-distance">{label("distance")}</label>
    <div class="fuel-distance">
      <input id="fuel-distance" type="number" inputmode="decimal" step="any" value="520">
      <select aria-label="{label("distance")}">
        <option value="km">{label("km")}</option>
        <option value="mi">{label("miles")}</option>
      </select>
    </div></div>
    <div><label for="fuel-litres">{fuel_label(ui)}</label>
    <input id="fuel-litres" type="number" inputmode="decimal" step="any" value="39"></div>
    <button class="button" type="button" hidden>{label("calculate")}</button>
    <output aria-live="polite" data-invalid="{label("invalid")}"
      data-km="{label("kmUnit")}" data-litre="{label("litreUnit")}"
      data-us="{label("usMpg")}" data-uk="{label("ukMpg")}" dir="auto"></output>
  </section>
  <script src="{script}" defer></script>
"""


def actions(lang, page, ui, *, demo=True, telegram=False):
    links = [(installation_link(lang), ui["install"])]
    if demo:
        links.append((local_link(page, demo_path(lang)), ui["tryDemo"]))
    links.append((REPO, ui["star"]))
    anchors = [telegram_invite(ui)] if telegram else []
    for i, (url, label) in enumerate(links):
        primary = ' class="button"' if i == 0 and not telegram else ""
        anchors.append(f'<a{primary} href="{url}">{escape(label)}</a>')
    return '<div class="actions">' + "".join(anchors) + "</div>"


def demo_page(lang, content, paths, copy):
    ui = content[lang]["ui"]
    page = paths[lang]
    menu = language_menu(page, ui, paths, content, lang)
    t = {key: escape(value) for key, value in copy.items()}
    body = f"""
    <div class="trial-intro">
      <h1>{t["title"]}</h1>
      <p>{t["description"]}</p>
    </div>
    <div class="trial-grid">
      <div class="car">
        <img src="{local_link(page, "assets/volvo-demo.webp")}" width="1400" height="788" alt="">
        <h2 dir="ltr">Volvo XC60</h2>
        <dl>
          <div><dt>{t["current"]}</dt><dd dir="ltr" id="current">59 130 {escape(ui["kmUnit"])}</dd></div>
          <div><dt>{t["previous"]}</dt><dd dir="ltr" id="previous">59 130 {escape(ui["kmUnit"])}</dd></div>
        </dl>
      </div>
      <div class="entry">
        <form id="fill-up" autocomplete="off" hidden>
          <div class="readings">
            <label>{escape(ui["odometer"])} ({escape(ui["kmUnit"])})
              <input id="reading" inputmode="numeric" value="59650" dir="ltr" maxlength="8" required>
            </label>
            <label>{fuel_label(ui)}
              <input id="litres" inputmode="decimal" value="39" dir="ltr" maxlength="9" required>
            </label>
          </div>
          <label class="tank"><input id="full" type="checkbox" checked>{t["full"]}</label>
          <div class="actions">
            <button type="submit" class="button">{t["add"]}</button>
            <button type="reset">{t["reset"]}</button>
          </div>
          <div role="status" id="result" data-partial="{t["partial"]}" data-invalid="{t["invalid"]}"
               data-km="{escape(ui["kmUnit"])}" data-litre="{escape(ui["litreUnit"])}"
               data-complete="{t["complete"]}" data-cycle="{t["cycle"]}" data-consumption="{t["consumption"]}"></div>
          <p class="note">{t["privacy"]}</p>
        </form>
        <a href="{local_link(page, HOME[lang])}#fill-up-demo">{t["video"]} →</a>
      </div>
    </div>
    {telegram_invite(ui)}
    <div class="setup">
      <h2>{t["setup"]}</h2>
      {actions(lang, page, ui, demo=False)}
    </div>
    <script defer src="{local_link(page, "assets/fill-up.js")}"></script>
    """
    return document(lang, page, copy["title"], copy["description"], ui, paths, menu, body, "trial")


def article(lang, topic, content, paths):
    locale = content[lang]
    demo_walkthrough = topic in ("telegram", "correction")
    ui = locale["ui"]
    page = article_path(lang, topic)
    entry = locale["articles"][topic]
    menu = language_menu(page, ui, paths, content, lang)
    related = "".join(
        f'<li><a href="{local_link(page, article_path(lang, key))}">'
        f"{escape(other['title'])}</a></li>"
        for key, other in locale["articles"].items()
        if key != topic
    )
    if page in LEGACY_COST.values():
        chunks = [(SITE / page).read_text(encoding="utf-8")]
    else:
        chunks = [
            f"<h1>{escape(entry['title'])}</h1>",
            f'<p class="intro">{escape(entry["description"])}</p>',
        ]
        if demo_walkthrough:
            chunks.append(telegram_invite(ui))
        if topic == "fuel":
            chunks.append(calculator(page, ui))
        if topic == "log":
            chunks.append(
                f'<p><a class="button" href="{local_link(page, csv_path(lang))}" download>{escape(ui["download"])}</a></p>'
            )
        if topic == "compare":
            guide = "integrations.ru.md" if lang == "ru" else "integrations.md#lubelogger"
            chunks.append(
                f'<p><a href="{REPO}/blob/main/docs/{guide}">{escape(ui["importGuide"])} →</a></p>'
            )
        for part in entry["sections"]:
            chunks.append(f"<h2>{escape(part['heading'])}</h2>")
            for paragraph in part["paragraphs"]:
                text = escape(paragraph)
                if lang == "ar" and topic == "telegram":
                    # Keep the @ before the username in right-to-left text.
                    text = text.replace(f"@{DEMO_BOT}", f'<bdi dir="ltr">@{DEMO_BOT}</bdi>')
                chunks.append(f"<p>{text}</p>")
    if topic in SOURCES:
        source_links = " · ".join(f'<a href="{url}">{name}</a>' for name, url in SOURCES[topic])
        chunks.append(f"<h2>{escape(ui['sources'])}</h2><p>{source_links}</p>")
    chunks.append(actions(lang, page, ui, telegram=not demo_walkthrough))
    number = list(TOPICS).index(topic) + 1
    content_html = "\n".join(chunks)
    body = f"""
    <div class="story">
      <a class="eyebrow" href="{local_link(page, index_path(lang))}">
        {escape(ui["articles"])} <bdi>{number:02} / {len(TOPICS):02}</bdi>
      </a>
      {content_html}
    </div>
    <aside><h2>{escape(ui["related"])}</h2><ul>{related}</ul></aside>"""
    return document(lang, page, entry["title"], entry["description"], ui, paths, menu, body)


def guides():
    content = loads((SITE / "guides.json").read_text(encoding="utf-8"))
    if set(content) != set(LOCALES) or any(
        set(item["articles"]) != set(TOPICS) for item in content.values()
    ):
        raise ValueError("Every guide topic must have one entry per supported language")
    pages = home_pages(content)
    alternates = {page: HOME for page in pages}
    downloads = {}
    indexes = {lang: index_path(lang) for lang in LOCALES}
    demos = {lang: demo_path(lang) for lang in LOCALES}
    copy = loads((SITE / "demo.json").read_text(encoding="utf-8"))
    for lang in LOCALES:
        pages[demos[lang]] = demo_page(lang, content, demos, copy[lang])
        alternates[demos[lang]] = demos
        ui = content[lang]["ui"]
        page = indexes[lang]
        entries = content[lang]["articles"]
        links = "".join(
            f'<li><a href="{local_link(page, article_path(lang, key))}"><h2>{escape(entry["title"])}</h2>'
            f"<p>{escape(entry['description'])}</p></a></li>"
            for key, entry in entries.items()
        )
        body = f"""
        <p class="eyebrow signal">{escape(ui["articles"])}</p>
        <h1>{escape(ui["guideTitle"])}</h1>
        <p class="intro">{escape(ui["guideDescription"])}</p>
        {telegram_invite(ui)}
        <ul class="guide-index">{links}</ul>
        {actions(lang, page, ui)}"""
        pages[page] = document(
            lang,
            page,
            ui["guideTitle"],
            ui["guideDescription"],
            ui,
            indexes,
            language_menu(page, ui, indexes, content, lang),
            body,
            "library",
        )
        alternates[page] = indexes
        for topic in TOPICS:
            group = {code: article_path(code, topic) for code in LOCALES}
            pages[group[lang]] = article(lang, topic, content, group)
            alternates[group[lang]] = group
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                ui["vehicle"],
                ui["date"],
                ui["odometer"],
                ui["entry"],
                f"{ui['fuel']} ({ui['litres']})",
                ui["amount"],
                ui["currency"],
                ui["notes"],
            ]
        )
        currency, fuel_price, service_price = {
            "en": ("USD", "62.40", "80.00"),
            "ru": ("RUB", "2600.00", "4800.00"),
            "de": ("EUR", "62.40", "80.00"),
            "fr": ("EUR", "62.40", "80.00"),
            "es": ("MXN", "930.00", "1800.00"),
            "hi": ("INR", "3900.00", "4800.00"),
            "ar": ("SAR", "90.00", "200.00"),
            "zh-Hans": ("CNY", "312.00", "480.00"),
        }[lang]
        writer.writerow(
            ["Demo", "2026-04-03", 23480, ui["fillup"], 39, fuel_price, currency, ui["example"]]
        )
        writer.writerow(
            ["Demo", "2026-04-12", 23940, ui["service"], "", service_price, currency, ui["example"]]
        )
        downloads[csv_path(lang)] = buf.getvalue()
    return pages, alternates, downloads


def sitemap(pages):
    root = ET.Element("urlset", {"xmlns": "http://www.sitemaps.org/schemas/sitemap/0.9"})
    for page in pages:
        ET.SubElement(ET.SubElement(root, "url"), "loc").text = canonical(page)
    ET.indent(root, space="  ")
    return ET.tostring(root, encoding="unicode", xml_declaration=True) + "\n"
