"""Check native labels, format arguments and iOS permission prompts before packaging."""

import json
from pathlib import Path
import plistlib
import re
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / "android" / "res"
IOS = ROOT / "ios"
LANGUAGES = {"ar", "de", "en", "es", "fr", "hi", "ru", "zh-Hans"}


def android_strings(language):
    suffix = "" if language == "en" else "-" + language.split("-")[0]
    source = ANDROID / f"values{suffix}" / "strings.xml"
    labels = {}
    for entry in ElementTree.parse(source).findall("string"):
        if entry.get("translatable") == "false":
            continue
        key = entry.attrib["name"]
        assert key not in labels and entry.text and entry.text.strip(), (source, key)
        labels[key] = re.findall(r"%\d+\$[a-z]", entry.text)
    return labels


def ios_strings(language, table):
    source = IOS / f"{language}.lproj" / f"{table}.strings"
    labels = {}
    for line in source.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        key, value = line.removesuffix(";").split(" = ")
        key, value = json.loads(key), json.loads(value)
        assert key not in labels and value.strip(), (source, key)
        labels[key] = value
    return labels


def check():
    config = ElementTree.parse(ANDROID / "xml" / "locales_config.xml")
    name = "{http://schemas.android.com/apk/res/android}name"
    assert {node.attrib[name] for node in config.findall("locale")} == LANGUAGES
    android = android_strings("en")
    assert android["shared"] == ["%1$s"]
    app = (IOS / "App.swift").read_text(encoding="utf-8")
    keys = set(re.findall(r'String\(localized: "(\w+)"\)', app))
    assert keys
    info = plistlib.loads((IOS / "Info.plist").read_bytes())
    permissions = {key: value for key, value in info.items() if key.endswith("UsageDescription")}
    assert ios_strings("en", "InfoPlist") == permissions
    for language in LANGUAGES:
        assert android_strings(language) == android, language
        assert ios_strings(language, "Localizable").keys() == keys, language
        assert ios_strings(language, "InfoPlist").keys() == permissions.keys(), language
    print(f"Native translations verified for {len(LANGUAGES)} languages.")


if __name__ == "__main__":
    check()
