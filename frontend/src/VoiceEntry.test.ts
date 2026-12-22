import { expect, test } from "vitest";
import { spokenFields } from "./VoiceEntry";
import { localeInfo, setLocale, type Locale } from "./i18n";
import { distanceShort, volumeShort } from "./utils";

test("the localized metric example yields the same suggestions in every language", async () => {
  try {
    for (const locale of Object.keys(localeInfo) as Locale[]) {
      await setLocale(locale);
      const example = `42 ${volumeShort("l")}, 2800 RUB, 84520 ${distanceShort("km")}`;
      expect(spokenFields(example, "fuel", "RUB"), locale).toEqual({
        liters: "42",
        amount: "2800",
        odometer: "84520",
      });
    }
  } finally {
    await setLocale("ru");
  }
});
test("voice suggests only explicit measurements", () => {
  expect(
    spokenFields(
      "Заправился на Лукойле, 42,5 литра, 2 800 рублей, пробег 84 520",
      "fuel",
    ),
  ).toEqual({
    station: "Лукойле",
    amount: "2800",
    liters: "42.5",
    odometer: "84520",
  });
  expect(spokenFields("42 L, 30 EUR, 455 km", "fuel")).toEqual({
    liters: "42",
    amount: "30",
    odometer: "455",
  });
  expect(spokenFields("150 EUR", "expense", "RUB")).toEqual({});
  expect(spokenFields("2026 12", "expense")).toEqual({});
  expect(spokenFields("10 USD, 40 liters", "odometer")).toEqual({});
});
