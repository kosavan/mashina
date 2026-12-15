import { expect, test } from "vitest";
import { dailyKm, scheduleStatus } from "./serviceSchedule";
import type { Entry } from "./types";

const event = (occurred_at: string, odometer: number | null) =>
  ({ occurred_at, odometer, kind: "maintenance" }) as Entry;
const plan = {
  id: "oil",
  name: "Oil",
  months: 1,
  km: 2000,
  event_ids: ["a", "b"],
};
test("month end clamps, mileage can come first and expiry is inclusive", () => {
  const events = new Map([["a", event("2024-01-31", 0)]]);
  expect(scheduleStatus(plan, events, "2024-02-01", 1000, 100)).toMatchObject({
    due: "2024-02-29",
    next: "2024-02-11",
    state: "soon",
    remaining: 0.5,
  });
  expect(scheduleStatus(plan, events, "2024-02-02", 2000).state).toBe("due");
  expect(scheduleStatus(plan, events, "2024-03-01", 900).state).toBe("overdue");
});
test("latest confirmed service resets both clocks, deletion restores previous baseline", () => {
  const events = new Map([
    ["b", event("2025-01-31", null)],
    ["a", event("2024-01-31", 0)],
  ]);
  expect(scheduleStatus(plan, events, "2025-02-01", 3000)).toMatchObject({
    due: "2025-02-28",
    km: undefined,
  });
  events.delete("b");
  expect(scheduleStatus(plan, events, "2025-02-01", 3000).km).toBe(-1000);
  events.clear();
  expect(scheduleStatus(plan, events, "2025-02-01", 3000).state).toBe(
    "unknown",
  );
});
test("rate needs distinct days and ignores future readings", () => {
  const readings = [
    event("2025-01-01", 0),
    event("2025-01-11", 500),
    event("2025-01-11", 450),
    event("2025-01-12", 800),
  ];
  expect(dailyKm(readings, "2025-01-10")).toBeUndefined();
  expect(dailyKm(readings, "2025-01-11")).toBe(50);
});
