import { afterEach, describe, expect, it } from "vitest";
import { getLocale, isLocale, setLocale, tr } from "./i18n";
import {
  categories,
  categoryLabel,
  documentTypeLabel,
  dateLabel,
  money,
  kindNames,
} from "./utils";
import { localizeDemo } from "./demoLocale";
import type { State } from "./types";
import english from "./locales/en.json";
import german from "./locales/de.json";
import demoEnglish from "./locales/demo.json";
import demoGerman from "./locales/demo.de.json";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";

afterEach(() => setLocale("ru"));
describe("interface language", () => {
  it("supports only explicit languages and preserves default Russian", () => {
    expect(getLocale()).toBe("ru");
    expect(isLocale("en")).toBe(true);
    expect(isLocale("de")).toBe(true);
    expect(isLocale("ja")).toBe(false);
    expect(tr("Добавить автомобиль")).toBe("Добавить автомобиль");
  });
  it("translates preset labels without rewriting custom types or storage values", async () => {
    await setLocale("en");
    expect(documentTypeLabel("Чек")).toBe("Receipt");
    expect(documentTypeLabel("История")).toBe("История");
    expect(categoryLabel("Мойка и детейлинг")).toBe("Car wash and detailing");
    expect(tr("constructor")).toBe("constructor");
    expect(tr("__proto__")).toBe("__proto__");
    const state = {
      vehicles: [
        {
          name: "constructor",
          care: {
            faults: [{ name: "Царапина на двери · демо", system: "Body" }],
          },
        },
      ],
      events: [{ description: "__proto__" }],
    } as unknown as State;
    await setLocale("de");
    expect(localizeDemo(state).vehicles[0]).toMatchObject({
      name: "constructor",
      care: { faults: [{ system: "Karosserie" }] },
    });
    expect(localizeDemo(state).events[0].description).toBe("__proto__");
    await setLocale("ru");
    expect(localizeDemo(state).vehicles[0].care?.faults[0].system).toBe(
      "Кузов",
    );
    expect(state.vehicles[0].care?.faults[0].system).toBe("Body");
  });
  it("translates UI, parameters and dates while preserving units and canonical categories", () => {
    setLocale("en");
    expect(tr("Открыть {0}", ["Моя машина"])).toBe("Open Моя машина");
    expect(categoryLabel("Топливо")).toBe("Fuel");
    expect(categories[0]).toBe("Топливо");
    expect(categoryLabel("Моя категория")).toBe("Моя категория");
    expect(kindNames.expense).toBe("Expense");
    expect(dateLabel("2026-01-15")).toContain("Jan");
    expect(money(10001)).toContain("100.01");
    expect(tr("Неверное имя или пароль")).not.toMatch(/[а-яё]/i);
  });
  it("switches German resources and formats without translating supplied user text", () => {
    setLocale("de");
    expect(tr("Мой гараж")).toBe("Meine Garage");
    expect(tr("Открыть {0}", ["История"])).toBe("История öffnen");
    expect(tr("Имя пользователя: от 3 до 20 символов")).toBe(
      "Benutzername: von 3 bis 20 Zeichen",
    );
    expect(tr("  Сохранить  ")).toBe("  Speichern  ");
    expect(categoryLabel("Топливо")).toBe("Kraftstoff");
    expect(categoryLabel("Моя категория")).toBe("Моя категория");
    expect(kindNames.expense).toBe("Ausgabe");
    expect(dateLabel("2026-03-15")).toContain("März");
    expect(money(10001, "EUR")).toContain("100,01");
    setLocale("en");
    expect(tr("Мой гараж")).toBe("My garage");
    setLocale("ru");
    expect(tr("Мой гараж")).toBe("Мой гараж");
  });
  it("provides complete German resources with the same parameter contract", () => {
    expect(Object.keys(german).sort()).toEqual(Object.keys(english).sort());
    for (const [key, value] of Object.entries(german)) {
      expect(value.trim(), key).not.toBe("");
      expect(value.match(/\{\d+\}/g)?.sort() ?? [], key).toEqual(
        key.match(/\{\d+\}/g)?.sort() ?? [],
      );
      expect(value, key).not.toMatch(/[а-яё]/i);
    }
    expect(Object.keys(demoGerman).sort()).toEqual(
      Object.keys(demoEnglish).sort(),
    );
  });
  for (const locale of ["zh", "hi", "es", "ar", "fr"] as const) {
    it(`has complete ${locale} resources and preserves user text after loading`, async () => {
      const catalog: Record<string, string> = JSON.parse(
        readFileSync(`src/locales/${locale}.json`, "utf8"),
      );
      const demo = JSON.parse(
        readFileSync(`src/locales/demo.${locale}.json`, "utf8"),
      );
      expect(Object.keys(catalog).sort()).toEqual(Object.keys(english).sort());
      expect(Object.keys(demo).sort()).toEqual(Object.keys(demoEnglish).sort());
      for (const [key, value] of Object.entries(catalog)) {
        expect(value.trim(), key).not.toBe("");
        expect(value.match(/\{\d+\}/g)?.sort() ?? [], key).toEqual(
          key.match(/\{\d+\}/g)?.sort() ?? [],
        );
        expect(value, key).not.toMatch(/[а-яё]/i);
      }
      await setLocale(locale);
      expect(tr("Мой гараж")).toBe(catalog["Мой гараж"]);
      expect(tr("Открыть {0}", ["История"])).toContain("История");
      expect(categoryLabel("Моя категория")).toBe("Моя категория");
      expect(money(123456, "EUR")).not.toBe("");
    });
  }
  it("does not rewrite demo storage or canonical finance fields", () => {
    const state = {
      vehicles: [{ name: "Volvo XC60", drive: "Полный" }],
      events: [
        {
          description: "Бережная мойка кузова",
          category: "Мойка и детейлинг",
          amount_minor: 123,
        },
      ],
      categories: [{ name: "Моя категория" }],
    } as unknown as State;
    setLocale("en");
    const localized = localizeDemo(state);
    expect(localized.events[0].description).not.toMatch(/[а-яё]/i);
    expect(localized.events[0].category).toBe(state.events[0].category);
    expect(localized.events[0].amount_minor).toBe(123);
    expect(state.events[0].description).toBe("Бережная мойка кузова");
    expect(localized.categories[0].name).toBe("Моя категория");
    setLocale("de");
    const germanDemo = localizeDemo(state);
    expect(germanDemo.events[0].description).toBe("Schonende Außenwäsche");
    expect(germanDemo.vehicles[0].drive).toBe("Allradantrieb");
    expect(germanDemo.events[0].category).toBe(state.events[0].category);
    expect(germanDemo.events[0].amount_minor).toBe(123);
    expect(state.events[0].description).toBe("Бережная мойка кузова");
  });
  it("keeps import examples, filenames and server commands usable in every translation", () => {
    for (const locale of ["en", "de", "zh", "hi", "es", "ar", "fr"]) {
      const catalog: Record<string, string> = JSON.parse(
        readFileSync(`src/locales/${locale}.json`, "utf8"),
      );
      for (const [key, value] of Object.entries(catalog)) {
        const tokens = key.match(
          /\.bootstrap-token|notification-(?:keys|resume)|poppler-utils|Tesseract|MASHINA_API_ENABLED|MASHINA_BOOTSTRAP_TOKEN|Telegram|\b(?:BOM|CSV|PDF|occurred_at|kind|expense|external_id|fuel|odometer|maintenance|station|vendor|tags|category|currency|liters|price|amount|note|rus|eng)\b/g,
        );
        for (const token of tokens ?? []) {
          expect(value, `${locale}: ${key}`).toContain(token);
        }
      }
      expect(catalog["my-001,2026-01-15,expense,1500,Мойка"]).toMatch(
        /^my-001,2026-01-15,expense,1500,[^,]+$/,
      );
    }
  });
  it("covers literal UI messages including conditional actions and field maps", () => {
    const missing = new Set<string>();
    for (const name of readdirSync("src", {
      recursive: true,
      encoding: "utf8",
    }).filter((name) => /\.tsx?$/.test(name) && !name.includes(".test."))) {
      const source = ts.createSourceFile(
        name,
        readFileSync("src/" + name, "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      function visit(node: ts.Node) {
        if (ts.isStringLiteralLike(node) || ts.isJsxText(node)) {
          const key = node.text;
          // Language endonyms, vehicle brands, demo source data and dictation tokens.
          const literal =
            (name === "i18n.ts" &&
              ["Русский", "ваш цифровой гараж"].includes(key)) ||
            (name === "vehicleCatalog.ts" && ["ГАЗ", "УАЗ"].includes(key)) ||
            (name === "VoiceEntry.tsx" && key === "р.") ||
            (name === "demoLocale.ts" && Object.hasOwn(demoEnglish, key));
          if (
            !literal &&
            /[а-яё]/i.test(key) &&
            !(key in english) &&
            !(key.replace(/\s+/g, " ").trim() in english)
          )
            missing.add(name + ": " + key);
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
    expect([...missing]).toEqual([]);
  });
});
