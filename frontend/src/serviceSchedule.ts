import type { Entry } from "./types";

export interface Schedule {
  id: string;
  name: string;
  months?: number;
  km?: number;
  event_ids: string[];
  cost_minor?: number;
  currency?: string;
}

type Reading = Pick<Entry, "occurred_at" | "odometer">;
const day = 86400000;
const dateOf = (e: Reading) => e.occurred_at.slice(0, 10);
const stamp = (s: string) => Date.parse(s + "T00:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function addMonths(start: string, count: number) {
  const d = new Date(stamp(start));
  const month = d.getUTCMonth() + count;
  const year = d.getUTCFullYear();
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return iso(Date.UTC(year, month, Math.min(last, d.getUTCDate())));
}

// Use confirmed readings only. A single day cannot establish a driving rate.
export function dailyKm(entries: Reading[], today: string) {
  const days = new Map<string, number>();
  for (const e of entries) {
    const date = dateOf(e);
    if (date > today || e.odometer == null) continue;
    days.set(date, Math.max(days.get(date) ?? 0, e.odometer));
  }
  const dates = [...days.keys()].sort();
  if (dates.length < 2) return;
  const first = dates[0],
    last = dates[dates.length - 1];
  const distance = days.get(last)! - days.get(first)!;
  if (distance > 0) return distance / ((stamp(last) - stamp(first)) / day);
}

export function scheduleStatus(
  plan: Schedule,
  events: Map<string, Entry>,
  today: string,
  current: number,
  rate?: number,
) {
  const last = plan.event_ids
    .map((id) => events.get(id))
    .filter(
      (e): e is Entry =>
        !!e && !e.deleted && e.kind === "maintenance" && dateOf(e) <= today,
    )
    .sort(
      (a, b) =>
        b.occurred_at.localeCompare(a.occurred_at) ||
        (b.odometer ?? -1) - (a.odometer ?? -1),
    )[0];
  const start = last && dateOf(last);
  const due = start && plan.months ? addMonths(start, plan.months) : undefined;
  const days = due ? (stamp(due) - stamp(today)) / day : undefined;
  const km =
    plan.km && last?.odometer != null
      ? last.odometer + plan.km - current
      : undefined;
  const eta =
    km != null && km > 0 && rate && rate > 0 ? Math.ceil(km / rate) : undefined;
  const forecast =
    eta && eta <= 36525 ? iso(stamp(today) + eta * day) : undefined;
  const next =
    km === 0 ? today : forecast && (!due || forecast < due) ? forecast : due;
  const remaining = Math.min(days ?? Infinity, eta ?? Infinity);
  const state: "overdue" | "due" | "soon" | "later" | "unknown" =
    remaining < 0 || (km ?? Infinity) < 0
      ? "overdue"
      : remaining === 0 || km === 0
        ? "due"
        : remaining <= 30 || (km ?? Infinity) <= 1000
          ? "soon"
          : !last || (plan.km && km == null)
            ? "unknown"
            : "later";
  const fraction = Math.min(
    days != null && start && due
      ? (days * day) / (stamp(due) - stamp(start))
      : Infinity,
    km != null && plan.km ? km / plan.km : Infinity,
  );
  return {
    last,
    due,
    days,
    km,
    forecast,
    next,
    state: state as typeof state,
    remaining: Number.isFinite(fraction)
      ? Math.max(0, Math.min(1, fraction))
      : undefined,
  };
}
