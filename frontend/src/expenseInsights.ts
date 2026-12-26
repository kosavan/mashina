import type { Entry, RecurringCost, Reminder } from "./types";

export type CostFilters = {
  car: string;
  kind: string;
  currency: string;
  category: string;
};

const iso = (date: Date) => date.toISOString().slice(0, 10);
const day = (date: string) => new Date(date + "T00:00:00Z");
const monthEnd = (year: number, month: number) =>
  new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

export function compareMonths(
  events: Entry[],
  date: string,
  filter: CostFilters,
) {
  const now = day(date),
    year = now.getUTCFullYear(),
    month = now.getUTCMonth();
  const length = Math.min(now.getUTCDate(), monthEnd(year, month - 1));
  const period = (index: number) => ({
    start: iso(new Date(Date.UTC(year, index, 1))),
    end: iso(new Date(Date.UTC(year, index, length))),
    total: 0,
  });
  const current = period(month),
    previous = period(month - 1);
  const groups = new Map<
    string,
    { name: string; current: number; previous: number; rows: Entry[] }
  >();
  for (const e of events) {
    if (
      e.deleted ||
      !e.amount_minor ||
      (e.currency || "RUB") !== filter.currency ||
      (filter.car && e.vehicle_id !== filter.car) ||
      (filter.kind && e.kind !== filter.kind) ||
      (filter.category && e.category !== filter.category)
    )
      continue;
    const when = e.occurred_at.slice(0, 10);
    const key =
      when >= current.start && when <= current.end
        ? "current"
        : when >= previous.start && when <= previous.end
          ? "previous"
          : null;
    if (!key) continue;
    (key === "current" ? current : previous).total += e.amount_minor;
    const name = e.category || "Прочее";
    let group = groups.get(name);
    if (!group) {
      group = { name, current: 0, previous: 0, rows: [] };
      groups.set(name, group);
    }
    group[key] += e.amount_minor;
    group.rows.push(e);
  }
  const comparable = !!current.total && !!previous.total;
  const delta = current.total - previous.total;
  const direction = delta < 0 ? -1 : 1;
  const categories = [...groups.values()]
    .map((group) => ({ ...group, delta: group.current - group.previous }))
    .sort((a, b) => direction * (b.delta - a.delta));
  return { current, previous, categories, delta, comparable };
}

type Payment = {
  id: string;
  vehicle_id: string;
  date: string;
  title: string;
  amount: number | null;
  currency: string;
  estimated: boolean;
};

// Mirror ownership_report: clamp to month-end against the original anchor each time.
export function plan90(
  recurring: RecurringCost[],
  reminders: Reminder[],
  date: string,
  car: string,
) {
  const start = day(date);
  const end = iso(new Date(start.getTime() + 89 * 86400000));
  const payments: Payment[] = [];
  for (const cost of recurring) {
    if (
      cost.deleted ||
      cost.enabled === false ||
      (car && cost.vehicle_id !== car)
    )
      continue;
    const origin = day(cost.next_date);
    const interval = cost.interval_months;
    if (
      !Number.isFinite(origin.getTime()) ||
      !Number.isInteger(interval) ||
      interval < 1 ||
      cost.next_date > end
    )
      continue;
    const year = origin.getUTCFullYear(),
      month = origin.getUTCMonth();
    const elapsed =
      (start.getUTCFullYear() - year) * 12 + start.getUTCMonth() - month;
    const first = Math.max(0, Math.floor(elapsed / interval));
    for (let i = first; i < first + 5; i++) {
      const index = month + i * interval;
      const due = iso(
        new Date(
          Date.UTC(
            year,
            index,
            Math.min(origin.getUTCDate(), monthEnd(year, index)),
          ),
        ),
      );
      if (due > end) break;
      if (due >= date)
        payments.push({
          id: cost.id,
          vehicle_id: cost.vehicle_id,
          title: cost.title,
          date: due,
          amount: cost.amount_minor,
          currency: cost.currency || "RUB",
          estimated: false,
        });
    }
  }
  for (const reminder of reminders) {
    const due = reminder.due_date;
    if (
      reminder.deleted ||
      reminder.enabled === false ||
      reminder.completed_at ||
      reminder.renewal_active === false ||
      (car && reminder.vehicle_id !== car) ||
      !due ||
      due < date ||
      due > end
    )
      continue;
    payments.push({
      id: reminder.id,
      vehicle_id: reminder.vehicle_id,
      title: reminder.title,
      date: due,
      amount: reminder.estimated_cost_minor ?? null,
      currency: reminder.cost_currency || "RUB",
      estimated: true,
    });
  }
  payments.sort((a, b) => a.date.localeCompare(b.date));
  const totals = new Map<string, { scheduled: number; estimate: number }>();
  let unknown = 0;
  for (const p of payments) {
    if (p.amount === null) {
      unknown++;
      continue;
    }
    const summary = totals.get(p.currency) ?? { scheduled: 0, estimate: 0 };
    summary[p.estimated ? "estimate" : "scheduled"] += p.amount;
    totals.set(p.currency, summary);
  }
  return { end, payments, totals, unknown };
}
