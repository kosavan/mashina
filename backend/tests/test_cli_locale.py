"""Terminal localization must work before installation and preserve machine interfaces."""

import json
import os
from pathlib import Path
import re
import subprocess
import sys

import pytest

from backend.cli import main
from backend.cli_locale import CATALOG, cli_language, error_message, message


LANGUAGES = {"ar", "de", "en", "es", "fr", "hi", "ru", "zh"}
ROOT = Path(__file__).resolve().parents[2]


def test_catalogs_preserve_parameters_and_flags():
    def markers(value):
        return sorted(re.findall(r"\{\w+\}|--[\w-]+", value))

    for section in CATALOG.values():
        for key, labels in section.items():
            assert labels.keys() == LANGUAGES, key
            for lang, text in labels.items():
                assert text.strip() and markers(text) == markers(labels["en"]), (key, lang)


@pytest.mark.parametrize("language", sorted(LANGUAGES))
def test_isolated_standalone_help_runs_without_installed_dependencies(tmp_path, language):
    locale = "zh-Hans" if language == "zh" else f"{language}.UTF-8"
    result = subprocess.run(
        [sys.executable, "-I", "-S", ROOT / "tools" / "standalone.py", "--help"],
        cwd=tmp_path,
        env={**os.environ, "LC_ALL": locale, "COLUMNS": "180"},
        encoding="utf-8",
        capture_output=True,
        check=True,
    )
    assert CATALOG["messages"]["help"][language] in result.stdout
    assert "--data-dir" in result.stdout and "check-runtime" in result.stdout


def test_language_priority_fallback_and_literal_parameters(monkeypatch):
    monkeypatch.setenv("LANG", "es_ES.UTF-8")
    monkeypatch.setenv("LC_MESSAGES", "fr_CA.UTF-8")
    monkeypatch.setenv("LC_ALL", "ja-JP")
    assert cli_language() == "en"
    monkeypatch.delenv("LC_ALL")
    assert cli_language() == "fr"
    monkeypatch.delenv("LC_MESSAGES")
    assert cli_language() == "es"
    path = "Мой гараж/{version}/50%/备份"
    assert path in message("backup", path=path)
    assert error_message(ValueError(path)) == path
    assert error_message(ValueError("Архив превышает 20 ГиБ")) == "El archivo supera 20 GiB"


def test_localized_admin_errors_and_machine_readable_dispatch(monkeypatch, tmp_path, capsys):
    monkeypatch.setenv("LC_ALL", "de_DE.UTF-8")
    monkeypatch.setenv("MASHINA_DATA", str(tmp_path))
    monkeypatch.setattr(sys, "argv", ["admin", "backup", "--keep", "0"])
    with pytest.raises(SystemExit) as exc:
        main()
    assert exc.value.code == 2
    assert "Mindestens eine Sicherung" in capsys.readouterr().err
    monkeypatch.setattr(sys, "argv", ["admin", "notifications-dispatch"])
    main()
    assert json.loads(capsys.readouterr().out)["dry_run"] is True
