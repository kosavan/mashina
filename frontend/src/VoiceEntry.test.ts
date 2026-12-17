import { expect, test } from "vitest";
import { spokenFields } from "./VoiceEntry";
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
