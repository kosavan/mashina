import { expect, test } from "vitest";
import type { Entry, State } from "../src/types";
import { analytics, garageStatistics, ownership } from "./analytics";
import seed from "./seed.json";

const fixture = seed.state as State;
const [volvo, porsche] = fixture.vehicles;
const params = (query = "") => new URLSearchParams(query);

test("the two-car fixture matches MASHINA 1.22 garage and analytics results", () => {
  const report = analytics(fixture, new URLSearchParams({ end: seed.day }));
  expect(report).toMatchObject({
    total_minor: 28541040,
    fuel_minor: 15241040,
    maintenance_minor: 11100000,
    purchase_minor: 1270000000,
    ownership_minor: 1298541040,
    average_month_minor: 3878205,
    average_year_minor: 46538459,
    mileage: 18170,
    cost_per_km: 15.71,
    consumption: 11.36,
    average_liter_price: 70.95,
    fuel_cost_per_km: 8.07,
    cars: [
      { name: "Volvo XC60", amount: 137872.2 },
      { name: "Porsche 911", amount: 147538.2 },
    ],
  });
  expect(report.cycles).toHaveLength(30);
  expect(
    report.cycles.find((c) => c.distance === 320 && c.liters === 42)
      ?.consumption,
  ).toBe(13.12);
  expect(garageStatistics(fixture).vehicles).toEqual({
    [volvo.id]: {
      expenses: [
        { currency: "RUB", total_minor: 13787220, cost_per_distance: 12.75 },
      ],
      consumption: 9.55,
    },
    [porsche.id]: {
      expenses: [
        { currency: "RUB", total_minor: 14753820, cost_per_distance: 20.05 },
      ],
      consumption: 14.02,
    },
  });
});

function fill(km: number, liters: string, extra: Partial<Entry> = {}): Entry {
  return {
    ...fixture.events[0],
    id: String(km),
    vehicle_id: volvo.id,
    kind: "fuel",
    odometer: km,
    liters,
    occurred_at: "2025-01-03",
    amount_minor: 1001,
    fuel: "АИ-95",
    full: true,
    price: "60",
    ...extra,
  };
}

function withHistory(...events: Entry[]): State {
  return {
    ...fixture,
    vehicles: [
      { ...volvo, purchase_date: "2025-01-01", purchase_odometer: 1000 },
    ],
    events,
  };
}

test("translated demo fuel labels preserve tank cycles across locale changes", () => {
  const rows = withHistory(
    fill(1000, "45"),
    fill(1500, "40", { fuel: "AI-95" }),
  );
  expect(analytics(rows, params()).consumption).toBe(8);
});

test("complete tanks use odometer order, partial fills and prior baselines outside the period", () => {
  const data = withHistory(
    fill(1500, "29.9"),
    fill(1200, "10.1", { full: false }),
    fill(1000, "45", { occurred_at: "2025-01-02" }),
  );
  const report = analytics(data, params("start=2025-01-03&end=2025-01-03"));
  expect(report.total_minor).toBe(2002);
  expect(report.cycles).toMatchObject([
    { distance: 500, liters: 40, consumption: 8, cost_minor: 2002 },
  ]);
  expect(report.fuel_cost_per_km).toBe(0.04);
  expect(data.events.map((e) => e.odometer)).toEqual([1500, 1200, 1000]);
});

test("same-day fuel prices preserve journal order and cycles stay vehicle-specific", () => {
  const data = withHistory(
    fill(1000, "40", { vehicle_id: porsche.id, price: "77" }),
    fill(1100, "10", { price: "62.53" }),
  );
  data.vehicles.push(porsche);
  const report = analytics(data, params());
  expect(report.fuel_prices.map((r) => r.price)).toEqual([77, 62.53]);
  expect(report.cycles).toEqual([]);
});

test.each([
  { gap: true },
  { fuel: "diesel" },
  { currency: "USD" },
  { deleted: true },
])("no consumption across an interrupted tank cycle %o", (change) => {
  const report = analytics(
    withHistory(fill(1000, "45"), fill(1200, "12", change)),
    params(),
  );
  expect(report.cycles).toEqual([]);
  expect(report.consumption).toBeNull();
  expect(report.fuel_cost_per_km).toBeNull();
});

test("vehicle, expense type, category and date filters retain all mileage readings", () => {
  const base = fill(1200, "24", { occurred_at: "2025-01-02" });
  const repair = fill(1400, "", {
    kind: "expense",
    category: "Ремонт",
    amount_minor: 31,
  });
  const data = withHistory(
    base,
    repair,
    { ...repair, currency: "USD", amount_minor: 2000 },
    { ...repair, deleted: true },
    { ...repair, category: "Прочее" },
    { ...repair, kind: "maintenance" },
    { ...repair, occurred_at: "2025-03-01", odometer: 1700 },
    { ...repair, vehicle_id: porsche.id },
  );
  data.vehicles.push(porsche);
  const filters = new URLSearchParams({
    vehicle_id: volvo.id,
    start: "2025-01-03",
    end: "2025-01-31",
    category: "Ремонт",
    kind: "expense",
  });
  const result = () => analytics(data, filters);
  expect(result().total_minor).toBe(31);
  expect(result().mileage).toBeNull();
  filters.set("start", "2025-01-02");
  expect(result()).toMatchObject({
    mileage: 200,
    total_minor: 31,
    maintenance_minor: 31,
    months: [{ name: "2025-01", amount: 0.31 }],
    categories: [{ name: "Ремонт", amount: 0.31 }],
  });
  filters.set("currency", "USD");
  expect(result().total_minor).toBe(2000);
  filters.set("end", "2024-12-01");
  expect(result).toThrow("Начало периода позже конца");
});

test("units, deleted readings and restored costs remain consistent across garage and analytics", () => {
  const data = withHistory(fill(1000, "40"), fill(1100, "10"));
  data.settings = { distance_unit: "mi", consumption_unit: "mpg_uk" };
  expect(analytics(data, params()).consumption).toBe(45.46);
  expect(analytics(data, params("consumption_unit=l_100km")).consumption).toBe(
    6.21,
  );
  const original = garageStatistics(data);
  expect(original.vehicles[volvo.id].consumption).toBe(45.46);
  data.events[1].deleted = true;
  expect(analytics(data, params()).cost_per_km).toBeNull();
  expect(garageStatistics(data).vehicles[volvo.id].consumption).toBeNull();
  data.events[1].deleted = false;
  expect(garageStatistics(data)).toEqual(original);
});

test("scheduled payments keep month-end dates, estimates never count toward actuals", () => {
  const data = withHistory(fill(1000, "40"));
  const shared = {
    id: "r",
    version: 1,
    vehicle_id: volvo.id,
    title: "Service",
    enabled: true,
  };
  data.recurring_costs = [
    {
      ...shared,
      next_date: "2024-10-31",
      interval_months: 1,
      amount_minor: 2000,
      currency: "RUB",
      category: "",
    },
  ];
  data.reminders = [
    {
      ...shared,
      id: "inspection",
      due_date: "2025-02-14",
      due_odometer: 5000,
      status: "normal",
      estimated_cost_minor: 3050,
    },
  ];
  data.budgets = [
    {
      ...shared,
      id: "b",
      month: "2025-01",
      amount_minor: 1100,
      currency: "RUB",
      category: "",
    },
  ];
  const query = new URLSearchParams({ vehicle_id: volvo.id, month: "2025-01" });
  const report = ownership(data, query);
  expect(report.forecast).toHaveLength(13);
  expect(report.forecast.slice(0, 4).map((row) => row.date)).toEqual([
    "2025-01-31",
    "2025-02-14",
    "2025-02-28",
    "2025-03-31",
  ]);
  expect(report.forecast[1]).toMatchObject({
    estimated: true,
    amount_minor: 3050,
    planned: true,
  });
  expect(report.budgets[0]).toMatchObject({
    actual_minor: 1001,
    remaining_minor: 99,
  });
  expect(analytics(data, query).total_minor).toBe(1001);
});
