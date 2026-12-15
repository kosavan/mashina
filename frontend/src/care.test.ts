import { expect, test } from "vitest";
import { careSummary, emptyCare, fluidSeries } from "./care";
import type { Vehicle, Entry } from "./types";

test("fluid consumption starts at a baseline and carries same-reading volumes forward", () => {
  const make = (day: number, odometer: number, ml: number) => ({
    name: "Oil",
    id: String(day),
    date: "2026-03-0" + day,
    odometer,
    ml,
    threshold_ml: 150,
  });
  const [oil] = fluidSeries([
    make(3, 11000, 100),
    make(1, 10000, 500),
    make(2, 10000, 80),
  ]);
  expect(oil.points).toEqual([{ date: "2026-03-03", rate: 0.18 }]);
  expect(oil.alert).toBe(true);
});
test("a replacement ends the previous part's service life and estimates stay separate", () => {
  const rows = ["a", "b"].map(
    (id, i) =>
      ({
        id,
        vehicle_id: "v",
        kind: "maintenance",
        odometer: 10000 + i * 5000,
        occurred_at: "2026-01-0" + (i + 1),
      }) as Entry,
  );
  const parts = rows.map(({ id }) => ({
    id,
    name: "Filter",
    event_id: id,
    slot: "A",
    manufacturer: id,
    number: "X",
  }));
  const schedules = ["GBP", "RUB"].map((currency) => ({
    id: currency,
    name: "Oil",
    km: 2000,
    event_ids: ["b"],
    cost_minor: 321,
    currency,
  }));
  const car = {
    id: "v",
    current_odometer: 16500,
    care: { ...emptyCare, parts, schedules },
  } as Vehicle;
  const summary = careSummary(car, rows, "2026-01-10");
  expect(summary.parts.map((p) => [p.installed, p.distance])).toEqual([
    [false, 5000],
    [true, 1500],
  ]);
  expect([...summary.estimates]).toEqual([
    ["GBP", 321],
    ["RUB", 321],
  ]);
  rows[1].deleted = true;
  const corrected = careSummary(car, rows, "2026-01-10");
  expect(corrected.parts[0].distance).toBe(6500);
  expect(corrected.estimates.size).toBe(0);
});
