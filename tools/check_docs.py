"""Check English user guides and local documentation links without network access."""

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
ENGLISH = [ROOT / "README.md", ROOT / "ROADMAP.md", *sorted((ROOT / "docs").glob("*.md"))]
REPOSITORY = "https://github.com/kosavan/mashina"


def container_guide_errors(docs: Path) -> list[str]:
    # Source versions can advance before publication. Use stable release links
    # recorded in the roadmap, which are also available in shallow CI checkouts.
    roadmap = (docs / "roadmap.md").read_text(encoding="utf-8-sig")
    releases = re.findall(rf"\]\({re.escape(REPOSITORY)}/releases/tag/v(\d+\.\d+\.\d+)\)", roadmap)
    if not releases:
        return ["docs/roadmap.md: missing link to the published stable release"]
    version = max(releases, key=lambda value: tuple(map(int, value.split("."))))
    expected_links = (
        f"{REPOSITORY}/releases/tag/v{version}",
        f"{REPOSITORY}/releases/download/v{version}/compose.registry.yml",
        f"{REPOSITORY}/blob/v{version}/.env.example",
    )
    image = f"MASHINA_IMAGE=ghcr.io/kosavan/mashina:{version}"
    errors = []
    for name in ("container-image.md", "container-image.ru.md"):
        content = (docs / name).read_text(encoding="utf-8-sig")
        for link in expected_links:
            if f"]({link})" not in content:
                errors.append(f"docs/{name}: expected {link}")
        assignments = re.findall(r"^\s*(MASHINA_IMAGE=\S+)\s*$", content, re.MULTILINE)
        if assignments != [image]:
            errors.append(f"docs/{name}: expected a single {image} line")
    return errors


def check():
    errors = container_guide_errors(ROOT / "docs")
    introductions = {path.name for path in ROOT.glob("README*.md")}
    for locale in ("en", "ru", "de", "fr", "es", "ar", "hi", "zh"):
        name = "README.md" if locale == "en" else f"README.{locale}.md"
        intro = ROOT / name
        if not intro.is_file():
            errors.append(f"{name}: missing localized introduction")
            continue
        header = intro.read_text(encoding="utf-8-sig").split("</p>", 1)[0]
        if {name, *re.findall(r'href="(README[^"]*\.md)"', header)} != introductions:
            errors.append(f"{name}: incomplete language navigation")
    for path in ENGLISH:
        if path.name.endswith(".ru.md"):
            continue
        content = path.read_text(encoding="utf-8-sig")
        for line, text in enumerate(content.splitlines(), 1):
            if re.search("[А-Яа-яЁё]", text):
                errors.append(f"{path.relative_to(ROOT)}:{line}: Cyrillic in English guide")
        for target in re.findall(r"\]\(([^\s)]+)\)|href=\"([^\"]+)\"", content):
            link = next(value for value in target if value).split("#", 1)[0]
            if not link or re.match(r"[a-zA-Z][a-zA-Z0-9+.-]*:", link):
                continue
            resolved = (path.parent / link).resolve()
            if not resolved.is_relative_to(ROOT) or not resolved.exists():
                errors.append(f"{path.relative_to(ROOT)}: missing local link {link}")
    if errors:
        raise SystemExit("\n".join(errors))
    print("English guide language, local links and both published image guides verified.")


if __name__ == "__main__":
    check()
