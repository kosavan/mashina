import { describe, it, expect } from "vitest";
import type { Entry, RecurringCost, Reminder } from "./types";
import { compareMonths, plan90 } from "./expenseInsights";
import { importSummary } from "./ImportReview";

const filter = { car: "A", category: "", currency: "EUR", kind: "" };
const entry = (date: string, amount: number, extra: Partial<Entry> = {}) =>
  ({
    vehicle_id: "A",
    occurred_at: date + "T23:59:59",
    amount_minor: amount,
    currency: "EUR",
    category: "Parking",
    kind: "expense",
    ...extra,
  }) as Entry;
describe("operating costs", () => {
  it("compares the same number of days in leap February and March using original dates and filters", () => {
    const result = compareMonths(
      [
        entry("2024-02-29", 5000),
        entry("2024-03-29", 7000),
        entry("2024-03-30", 8000),
        entry("2024-03-29", 9000, { currency: "USD" }),
        entry("2024-03-29", 8000, { vehicle_id: "B" }),
        entry("2024-03-29", 3000, { deleted: true }),
        entry("2024-02-15", 600, { category: "Garage" }),
      ],
      "2024-03-31",
      filter,
    );
    expect(result.current.end).toBe("2024-03-29");
    expect(result.previous.end).toBe("2024-02-29");
    expect(result.delta).toBe(1400);
    expect(
      result.categories.map((g) => [g.name, g.delta, g.rows.length]),
    ).toEqual([
      ["Parking", 2000, 2],
      ["Garage", -600, 1],
    ]);
  });
  it("handles year boundaries and missing history without presenting an artificial increase", () => {
    const jan = compareMonths([entry("2025-01-02", 123)], "2025-01-04", filter);
    expect(jan.previous).toMatchObject({
      start: "2024-12-01",
      end: "2024-12-04",
    });
    expect(jan.comparable).toBe(false);
  });
  it("distinguishes known costs, estimates and absent prices, retaining month-end anchors", () => {
    const recurring = {
      vehicle_id: "A",
      amount_minor: 1500,
      currency: "EUR",
      next_date: "2022-01-31",
      interval_months: 1,
    } as RecurringCost;
    const reminder = {
      vehicle_id: "A",
      estimated_cost_minor: 2499,
      cost_currency: "USD",
      due_date: "2024-04-29",
    } as Reminder;
    const plan = plan90(
      [recurring, { ...recurring, enabled: false }],
      [
        reminder,
        { ...reminder, estimated_cost_minor: null },
        { ...reminder, due_date: "2024-04-30" },
        { ...reminder, due_date: "2024-01-30" },
        { ...reminder, due_date: "", due_odometer: 2000 },
        { ...reminder, completed_at: "2024-02-09" },
        { ...reminder, vehicle_id: "B" },
        { ...reminder, deleted: true },
        { ...reminder, renewal_active: false },
      ],
      "2024-01-31",
      "A",
    );
    expect(plan.end).toBe("2024-04-29");
    expect(plan.unknown).toBe(1);
    expect(plan.payments.map((p) => p.date)).toEqual([
      "2024-01-31",
      "2024-02-29",
      "2024-03-31",
      "2024-04-29",
      "2024-04-29",
    ]);
    expect(Object.fromEntries(plan.totals)).toEqual({
      EUR: { scheduled: 4500, estimate: 0 },
      USD: { scheduled: 0, estimate: 2499 },
    });
  });
  it("cross-checks selected import dates and currencies independently", () => {
    const summary = importSummary([
      entry("2026-03-01", 1234),
      entry("2026-02-01", 56),
      entry("2026-02-04", 987, { currency: "USD", odometer: 0 }),
    ]);
    expect(Object.fromEntries(summary.sums)).toEqual({ EUR: 1290, USD: 987 });
    expect(summary.dates[0]).toBe("2026-02-01");
    expect(summary.readings).toEqual([0]);
  });
});
