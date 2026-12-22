/** Budget and forecast contract used by OwnershipTools. Planned costs stay out of analytics. */
import { activeEvents, sumEvents } from "../src/utils";
import type { State } from "../src/types";

function monthIndex(value: string) {
  const [year, month] = value.split("-").map(Number);
  return year * 12 + month - 1;
}

// Always use the original day, including after a shorter month.
function dueDate(month: number, day: number) {
  const date = new Date(Date.UTC(Math.floor(month / 12), (month % 12) + 1, 0));
  date.setUTCDate(Math.min(date.getUTCDate(), day));
  return date.toISOString().slice(0, 10);
}

interface PlannedCost {
  id: string;
  title: string;
  date: string;
  amount_minor: number;
  currency: string;
  planned: true;
  source?: "maintenance";
  estimated?: boolean;
  mileage_deadline?: boolean;
}

export function ownership(state: State, params: URLSearchParams) {
  const vehicle = params.get("vehicle_id");
  const month = params.get("month") || "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Месяц: ГГГГ-ММ");
  const first = monthIndex(month);
  const start = month + "-01";
  const finish = dueDate(first + 12, 1);
  const relevant = (row: { vehicle_id: string; deleted?: boolean }) =>
    row.vehicle_id === vehicle && !row.deleted;
  const entries = activeEvents(state).filter(relevant);
  const budgets = (state.budgets || [])
    .filter((b) => relevant(b) && b.month === month)
    .map((b) => {
      const actual = sumEvents(
        entries.filter(
          (e) =>
            e.occurred_at.startsWith(month) &&
            (!b.category || e.category === b.category),
        ),
        b.currency,
      );
      return {
        ...b,
        actual_minor: actual,
        remaining_minor: b.amount_minor - actual,
      };
    });
  const parts = entries
    .filter((e) => e.kind === "maintenance")
    .flatMap((e) =>
      e.items.map((item, index) => ({
        ...item,
        index,
        event_id: e.id,
        occurred_at: e.occurred_at,
        odometer: e.odometer,
        currency: e.currency,
      })),
    )
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  const maintenance_due = state.reminders.filter(
    (r) =>
      relevant(r) &&
      r.enabled &&
      !r.completed_at &&
      (r.due_odometer != null || (r.due_date && r.due_date < finish)),
  );
  const forecast: PlannedCost[] = [];
  for (const row of state.recurring_costs || []) {
    if (!relevant(row) || !row.enabled) continue;
    const origin = monthIndex(row.next_date);
    const day = Number(row.next_date.slice(8, 10));
    for (let m = Math.max(origin, first); m < first + 12; m++) {
      if ((m - origin) % row.interval_months === 0)
        forecast.push({ ...row, date: dueDate(m, day), planned: true });
    }
  }
  for (const r of maintenance_due) {
    if (
      r.estimated_cost_minor != null &&
      r.due_date >= start &&
      r.due_date < finish
    )
      forecast.push({
        id: r.id,
        title: r.title,
        date: r.due_date,
        amount_minor: r.estimated_cost_minor,
        currency: r.cost_currency || "RUB",
        source: "maintenance",
        planned: true,
        estimated: true,
        mileage_deadline: r.due_odometer != null,
      });
  }
  forecast.sort((a, b) => a.date.localeCompare(b.date));
  return { budgets, parts, maintenance_due, forecast };
}
