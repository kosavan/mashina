import type { State } from "./types";
import fixture from "./locales/demo.json";
import german from "./locales/demo.de.json";
import chinese from "./locales/demo.zh.json";
import hindi from "./locales/demo.hi.json";
import spanish from "./locales/demo.es.json";
import arabic from "./locales/demo.ar.json";
import french from "./locales/demo.fr.json";
import { getLocale, tr } from "./i18n";

// Only the isolated fictional fixture is projected. Real user records are never translated.
export function localizeDemo(state: State): State {
  const demoMessages: Record<string, string> = {
    ru: {},
    en: fixture,
    de: german,
    zh: chinese,
    hi: hindi,
    es: spanish,
    ar: arabic,
    fr: french,
  }[getLocale()];
  function visit(value: unknown, key = ""): unknown {
    if (key === "categories" || key === "category") return value;
    if (typeof value === "string")
      return Object.hasOwn(demoMessages, value) ? demoMessages[value] : value;
    if (Array.isArray(value)) return value.map((item) => visit(item));
    if (value && typeof value === "object") {
      const fixtureFault =
        "name" in value && value.name === "Царапина на двери · демо";
      return Object.fromEntries(
        Object.entries(value).map(([name, item]) => [
          name,
          fixtureFault && name === "system" && item === "Body"
            ? tr("Кузов")
            : visit(item, name),
        ]),
      );
    }
    return value;
  }
  return visit(state) as State;
}
