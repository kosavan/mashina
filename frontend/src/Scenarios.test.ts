import { test, expect } from "vitest";
import { costProjection, partPrices } from "./Scenarios";
import type { Entry } from "./types";
test("energy costs are rounded once at the smallest currency unit", () => {
  expect(costProjection("8,1", "60.45", "15000")).toBe(7344675);
  expect(costProjection("1", "0.5", "1")).toBe(1);
  expect(costProjection("", "1", "1")).toBeNull();
  expect(costProjection("-1", "1", "1")).toBeNull();
});
test("price history separates brands and excludes deleted items", () => {
  const entry = (brand: string, date: string, deleted = false) =>
    ({
      kind: "maintenance",
      occurred_at: date,
      deleted,
      items: [{ part_number: "X", unit_price: "1", brand }],
    }) as Entry;
  expect(
    partPrices([
      entry("A", "2026"),
      entry("A", "2025"),
      entry("B", "2026"),
      entry("B", "2025", true),
    ]),
  ).toEqual([
    {
      name: "X · A",
      list: [
        { date: "2025", price: "1" },
        { date: "2026", price: "1" },
      ],
    },
  ]);
});
