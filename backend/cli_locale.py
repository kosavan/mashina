"""MASHINA-owned terminal messages. The installer runs before dependencies exist."""

import argparse
import json
import locale
import os
from pathlib import Path
import sys


CATALOG = json.loads(Path(__file__).with_name("cli_locales.json").read_text(encoding="utf-8"))


def cli_language():
    name = os.getenv("LC_ALL") or os.getenv("LC_MESSAGES") or os.getenv("LANG")
    if not name and sys.platform == "win32":
        import ctypes

        name = locale.windows_locale.get(ctypes.windll.kernel32.GetUserDefaultUILanguage())
    code = (name or "en").split(".")[0].replace("-", "_").split("_")[0].lower()
    return code if code in CATALOG["messages"]["help"] else "en"


def message(key, **values):
    return CATALOG["messages"][key][cli_language()].format(**values)


def error_message(error):
    # Keep other diagnostics, paths and user data intact.
    text = str(error)
    labels = CATALOG["errors"].get(text)
    return labels[cli_language()] if labels else text


class LocalizedHelp(argparse.HelpFormatter):
    def add_usage(self, usage, actions, groups, prefix=None):
        super().add_usage(usage, actions, groups, prefix or message("usage") + ": ")


def cli_parser(description, **kwargs):
    # Windows pipes can default to an ANSI code page that cannot encode the chosen language.
    for stream in (sys.stdout, sys.stderr):
        if stream is not None and not stream.isatty() and hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors=stream.errors)
    parser = argparse.ArgumentParser(
        description=message(description), formatter_class=LocalizedHelp, add_help=False, **kwargs
    )
    commands = parser.add_argument_group(message("commands"))
    options = parser.add_argument_group(message("options"))
    options.add_argument("-h", "--help", action="help", help=message("show_help"))
    return parser, commands, options
