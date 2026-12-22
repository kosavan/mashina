"""Check and package the public Mini App. Never walk the CLI's private state."""

import json
from pathlib import Path
import re
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / "telegram"
STATIC = PROJECT / "dist"
MODULES = {"tgcloud/handlers/message.js", "tgcloud/lib/bot.js", "tgcloud/endpoints/garage.js"}
PUBLIC = {
    "index.html",
    "favicon.svg",
    "volvo-demo.webp",
    "porsche-demo.webp",
    "volvo.svg",
    "porsche.svg",
    "fonts/Onest.woff2",
    "fonts/Unbounded.woff2",
    "fonts/Onest-OFL.txt",
    "fonts/Unbounded-OFL.txt",
}
SUPPORT = {
    "package.json",
    "package-lock.json",
    "tgcloud.jsonc",
    ".gitignore",
    "README.md",
    "README.ru.md",
    "tests/demo.test.js",
    "tests/fake-sdk.js",
}


def files():
    config = json.loads((PROJECT / "tgcloud.jsonc").read_text(encoding="utf-8"))
    if config["static"]["source"] != "dist":
        raise SystemExit("Unexpected Telegram static root.")
    modules = {
        file.relative_to(PROJECT).as_posix()
        for file in (PROJECT / "tgcloud").rglob("*")
        if file.is_file()
    }
    if modules != MODULES:
        raise SystemExit("Unexpected Telegram modules. Review the allowlist.")
    names = {path.relative_to(STATIC).as_posix() for path in STATIC.rglob("*") if path.is_file()}
    if not PUBLIC.issubset(names) or "assets" not in {Path(name).parent.name for name in names}:
        raise SystemExit("Run npm --prefix telegram run build first.")
    for name in names - PUBLIC:
        if not re.fullmatch(r"assets/[\w.-]+-[\w-]{8}\.(js|css)", name):
            raise SystemExit("Unexpected file in static output. Rebuild before packaging.")
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    if "https://telegram.org/js/telegram-web-app.js?" not in html:
        raise SystemExit("Missing Telegram SDK.")
    for name in re.findall(r'(?:src|href)="/([^"]+)"', html):
        if name not in names:
            raise SystemExit(f"Missing static file {name}")
    yield "LICENSE", (ROOT / "LICENSE").read_bytes()
    for name in sorted(SUPPORT | MODULES | {"dist/" + name for name in names}):
        file = PROJECT / name
        if not file.resolve().is_relative_to(PROJECT.resolve()) or file.is_symlink():
            raise SystemExit("Unsafe link in Telegram project.")
        content = file.read_bytes()
        if name == "package.json":
            # Source builds use the sibling frontend. A deploy-only archive
            # has no source tree and must not invoke a sibling npm project.
            package = json.loads(content)
            for task in ("build", "deploy"):
                package["scripts"].pop(task)
            content = (json.dumps(package, indent=2) + "\n").encode()
        if re.search(rb"\bapp[0-9]+:[A-Za-z0-9_-]{20,}|\b[0-9]{7,}:[\w-]{32,}", content):
            raise SystemExit(f"Possible Telegram credential in {name}")
        if name.startswith("dist/") and any(
            term in content
            for term in (
                b"/api/v1",
                b"mashina-private-v1",
                b"serviceWorker.register",
                b"127.0.0.1",
                b"192.168.",
                b"localhost:",
                b".tgcloud/",
            )
        ):
            raise SystemExit(f"Unexpected installation reference in {name}")
        yield name, content


def main():
    version = json.loads((ROOT / "frontend/package.json").read_text())["version"]
    target = ROOT / "dist" / f"mashina-telegram-{version}.zip"
    target.parent.mkdir(exist_ok=True)
    contents = dict(files())
    with ZipFile(target, "w") as archive:
        for name, content in contents.items():
            archive.writestr(ZipInfo(name), content, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(target) as archive:
        if archive.testzip() or set(archive.namelist()) != contents.keys():
            raise SystemExit("Archive verification failed.")
    print(f"{target.name} verified, {len(contents)} files, {target.stat().st_size} bytes.")


if __name__ == "__main__":
    main()
