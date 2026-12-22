"""Check guide language links, local resources and the shipped file boundary."""

from html import escape
from html.parser import HTMLParser
import json
import re
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree as ET

from site_guides import (
    BASE,
    HOME,
    LOCALES,
    PUBLIC_ASSETS,
    REPO,
    ROOT,
    SITE,
    TELEGRAM,
    TOPICS,
    article_path,
    demo_path,
    guides,
    index_path,
    installation_link,
    local_link,
    sitemap,
)

FIXED_FILES = {"style.css", "sitemap.xml", ".nojekyll"}


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.headings = 0
        self.links = []
        self.ids = set()
        self.alternates = {}
        self.canonical = None
        self.schema = ""
        self.in_schema = False
        self.description = False
        self.robots = False
        self.lang = None
        self.preview = None
        self.telegram_labels = []
        self.in_telegram_button = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            assert attrs["id"] not in self.ids, attrs["id"]
            self.ids.add(attrs["id"])
        if tag == "h1":
            self.headings += 1
        if tag == "html":
            self.lang = attrs.get("lang")
        if tag == "a" and attrs.get("href") == TELEGRAM:
            assert {"button", "telegram"} <= set(attrs.get("class", "").split())
            self.in_telegram_button = True
            self.telegram_labels.append("")
        if tag in ("a", "link", "img", "video", "source"):
            self.links.append(attrs.get("href", attrs.get("src", "")))
        if tag == "video" and "poster" in attrs:
            self.links.append(attrs["poster"])
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical = attrs.get("href")
        if tag == "link" and attrs.get("rel") == "alternate":
            code = attrs["hreflang"]
            assert code not in self.alternates, code
            self.alternates[code] = attrs["href"]
        if tag == "meta" and attrs.get("property") == "og:image":
            self.preview = attrs.get("content")
        if tag == "meta" and attrs.get("name") == "description":
            self.description = bool(attrs.get("content"))
        if tag == "meta" and attrs.get("name") == "robots":
            self.robots = attrs.get("content") == "index,follow,max-image-preview:large"
        if tag == "script":
            if attrs.get("type") == "application/ld+json":
                self.in_schema = True
            else:
                self.links.append(attrs["src"])
                assert attrs["src"] in {
                    "../../assets/fuel-calculator.js",
                    "../../assets/fill-up.js",
                }

    def handle_endtag(self, tag):
        if tag == "a":
            self.in_telegram_button = False
        if tag == "script":
            self.in_schema = False

    def handle_data(self, data):
        if self.in_telegram_button:
            self.telegram_labels[-1] += data
        if self.in_schema:
            self.schema += data


def check(output=ROOT / "dist-site"):
    source, groups, downloads = guides()
    content = json.loads((SITE / "guides.json").read_text(encoding="utf-8"))
    home_text = json.loads((SITE / "home.json").read_text(encoding="utf-8"))
    assert TELEGRAM == "https://t.me/mashinademobot?startapp"
    assert {"telegram", "correction"} <= TOPICS.keys()
    allowed = {*source, *downloads, *PUBLIC_ASSETS, *FIXED_FILES}
    pages = {}
    css = (ROOT / "site/style.css").read_text(encoding="utf-8")
    assets = re.findall(r'url\(["\']?([^)"\']+)', css)
    assert "fonts/Onest.woff2" in assets and "fonts/Unbounded.woff2" in assets
    assert set(assets) <= PUBLIC_ASSETS.keys(), assets
    for filename, html in source.items():
        page = Page()
        page.feed(html)
        location = "" if filename == "index.html" else filename
        assert page.canonical == BASE + location and page.description and page.robots, filename
        alternates = groups[filename]
        assert page.headings == 1, filename
        assert (
            page.preview
            and page.preview.startswith(BASE)
            and page.preview[len(BASE) :] in PUBLIC_ASSETS
        )
        expected = {
            lang: BASE + ("" if path == "index.html" else path) for lang, path in alternates.items()
        }
        if alternates:
            assert alternates[page.lang] == filename, filename
            expected["x-default"] = expected["en"]
        assert page.alternates == expected, filename
        assert REPO in page.links, filename
        ui = content[page.lang]["ui"]
        label = ui["tryTelegram"]
        assert label and [s.strip() for s in page.telegram_labels] == [label], filename
        if filename not in HOME.values():
            assert escape(ui["telegramNote"]) in html, filename
            assert installation_link(page.lang) in page.links, filename
        if filename == demo_path(page.lang):
            assert "../../assets/fill-up.js" in page.links and "fill-up" in page.ids, filename
        else:
            assert local_link(filename, demo_path(page.lang)) in page.links, filename
        if "self-hosted-lubelogger-alternatives" in filename:
            assert any(
                link.startswith(f"{REPO}/blob/main/docs/integrations.") for link in page.links
            ), filename
        pages[filename] = page

    for lang in LOCALES:
        index = index_path(lang)
        for topic in TOPICS:
            article = article_path(lang, topic)
            assert local_link(index, article) in pages[index].links, article
            assert local_link(article, index) in pages[article].links, article
            assert set(pages[article].alternates) == {*LOCALES, "x-default"}, article
            if topic in ("telegram", "correction"):
                assert source[article].index(TELEGRAM) < source[article].index("<h2>"), article

    assert set(HOME) == set(home_text) == set(LOCALES)
    for lang, path in HOME.items():
        page = pages[path]
        landing = source[path].split('<section class="landing">', 1)[1].split("</section>", 1)[0]
        assert escape(home_text[lang]["note"]) in landing, path
        assert landing.index(TELEGRAM) < landing.index('href="#install"'), path
        assert home_text[lang].keys() == home_text["en"].keys()
        assert all(val.strip() for val in home_text[lang].values())
        assert all(local_link(path, target) in page.links for target in HOME.values())
        assert ('dir="rtl"' in source[path].split(">", 2)[1]) == (lang == "ar")
        assert local_link(path, article_path(lang, "cost")) in page.links
        demo = source[demo_path(lang)]
        for label in ("kmUnit", "litreUnit"):
            assert content[lang]["ui"][label] in demo
        demo_words = {
            "en": "demo", "ru": "демо", "de": "demo", "fr": "démo",
            "es": "demo", "ar": "التجريبية", "hi": "डेमो", "zh-Hans": "演示",
        }
        assert demo_words[lang] in page.telegram_labels[0].lower(), path
        suffix = ".ru.md" if lang == "ru" else ".md"
        assert f"{REPO}/blob/main/docs/standalone{suffix}" in page.links, path
        if lang in ("en", "ru"):
            assert f"{REPO}/blob/main/docs/container-image{suffix}" in page.links, path
        else:
            intro = f"README.{lang.split('-')[0]}.md"
            assert f"{REPO}/blob/main/{intro}#installation" in page.links
            assert '<a id="installation">' in (ROOT / intro).read_text(encoding="utf-8")
        for topic in ("telegram", "correction"):
            assert local_link(path, article_path(lang, topic)) in page.links, path
        assert page.lang == lang and {"features", "install", "faq", "fill-up-demo"} <= page.ids
        schema = json.loads(page.schema)
        assert schema["@type"] == "SoftwareApplication" and schema["url"] == page.canonical
        assert schema["license"].endswith("/LICENSE") and schema["screenshot"] == page.preview
        assert "aggregateRating" not in schema and "review" not in schema

    for filename, page in pages.items():
        for link in page.links:
            assert link, filename
            full_url = urljoin(BASE + filename, link)
            if not full_url.startswith(BASE):
                assert full_url.startswith("https://"), (filename, link)
                continue
            local = urlsplit(full_url[len(BASE) :])
            target = local.path or "index.html"
            assert target in allowed, (filename, link)
            if local.fragment:
                assert local.fragment in pages[target].ids, (filename, link)
    for path in PUBLIC_ASSETS.values():
        assert (ROOT / path).is_file(), path

    if output.exists():
        assert (output / "style.css").read_text(encoding="utf-8") == css
        actual = {p.relative_to(output).as_posix() for p in output.rglob("*") if p.is_file()}
        assert actual == allowed, (allowed - actual, actual - allowed)
        for name, path in PUBLIC_ASSETS.items():
            assert (output / name).read_bytes() == (ROOT / path).read_bytes(), name
        for name, html in source.items():
            assert (output / name).read_text(encoding="utf-8") == html, name
        for name, content in downloads.items():
            assert (output / name).read_text(
                encoding="utf-8-sig"
            ).splitlines() == content.splitlines(), name
        xml = (output / "sitemap.xml").read_text(encoding="utf-8")
        assert xml == sitemap(source)
        tree = ET.fromstring(xml)
        assert {node.text for node in tree.findall(".//{*}loc")} == {
            page.canonical for page in pages.values()
        }
    print(
        f"Verified canonical URLs, reciprocal language links and asset boundary for {len(pages)} pages."
    )


if __name__ == "__main__":
    check()
