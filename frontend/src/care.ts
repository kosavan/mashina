import type { Entry, Vehicle } from "./types";
import { dailyKm, scheduleStatus, type Schedule } from "./serviceSchedule";

interface Named {
  id: string;
  name: string;
}
interface Priced extends Named {
  cost_minor?: number;
  currency?: string;
}
interface Files extends Priced {
  files: string[];
  history: { date: string; text: string }[];
}
export interface Spec extends Named {
  value: string;
}
export interface Part extends Priced {
  event_id: string;
  slot: string;
  manufacturer: string;
  number: string;
  supply_id?: string;
}
export interface Warranty extends Files {
  event_id: string;
  part_id?: string;
  until?: string;
  km?: number;
}
export interface Fault extends Files {
  date: string;
  symptoms: string;
  system: string;
  priority: "low" | "normal" | "high";
  status: "open" | "diagnosis" | "waiting" | "fixed";
  concern_id?: string;
  repair_id?: string;
  previous_id?: string;
}
export interface Fluid extends Named {
  date: string;
  odometer: number;
  ml: number;
  threshold_ml?: number;
  event_id?: string;
  supply_id?: string;
}
export interface Care {
  specs: Spec[];
  schedules: Schedule[];
  parts: Part[];
  warranties: Warranty[];
  faults: Fault[];
  fluids: Fluid[];
}
export type Group = keyof Care;
export type Row = Care[Group][number];
export const emptyCare: Care = {
  specs: [],
  schedules: [],
  parts: [],
  warranties: [],
  faults: [],
  fluids: [],
};
export function fluidSeries(fluids: Fluid[]) {
  const series = new Map<string, Fluid[]>();
  for (const f of fluids) {
    const key = f.name.trim().toLowerCase();
    if (!series.has(key)) series.set(key, []);
    series.get(key)!.push(f);
  }
  return [...series.values()].map((rows) => {
    rows.sort(
      (a, b) => a.date.localeCompare(b.date) || a.odometer - b.odometer,
    );
    const points: { date: string; rate: number }[] = [];
    let previous = rows[0].odometer,
      volume = 0,
      threshold: number | undefined;
    for (const [i, row] of rows.entries()) {
      if (row.threshold_ml != null) threshold = row.threshold_ml;
      if (!i) continue;
      if (row.odometer < previous) {
        previous = row.odometer;
        volume = 0;
        continue;
      }
      volume += row.ml;
      if (row.odometer === previous) continue;
      points.push({ date: row.date, rate: volume / (row.odometer - previous) });
      previous = row.odometer;
      volume = 0;
    }
    const last = points.at(-1)?.rate;
    return {
      name: rows[0].name,
      points,
      threshold,
      last,
      alert: last != null && threshold != null && last * 1000 > threshold,
    };
  });
}
export function careSummary(car: Vehicle, entries: Entry[], today: string) {
  const care: Care = car.care ?? emptyCare;
  const events = entries.filter((e) => e.vehicle_id === car.id && !e.deleted);
  const history = events.filter((e) => e.kind === "maintenance");
  const byId = new Map(history.map((e) => [e.id, e]));
  const current = car.current_odometer;
  const rate = dailyKm(events, today);
  const plans = care.schedules.map((row) => ({
    row,
    ...scheduleStatus(row, byId, today, current, rate),
  }));
  const estimates = new Map<string, number>();
  for (const { row, state } of plans) {
    if (
      row.cost_minor != null &&
      row.currency &&
      ["soon", "overdue", "due"].includes(state)
    )
      estimates.set(
        row.currency,
        (estimates.get(row.currency) ?? 0) + row.cost_minor,
      );
  }
  const nearest = plans
    .filter((p) => p.next && p.state !== "overdue")
    .sort((a, b) => a.next!.localeCompare(b.next!))[0]?.next;
  const repairs = new Map<string, Entry>();
  for (const e of history)
    for (const id of e.service_visit?.concern_ids ?? []) repairs.set(id, e);
  const concerns = new Map(
    events
      .filter((e) => e.kind === "note" && e.service_concern && e.care_fault_id)
      .map((e) => [e.care_fault_id, e.id]),
  );
  const faults = care.faults.map((row) => {
    const concernId = concerns.get(row.id) ?? row.concern_id;
    const repair =
      byId.get(row.repair_id ?? "") ?? repairs.get(concernId ?? "");
    return {
      row,
      concernId,
      repair,
      fixed: !!repair || (!row.repair_id && row.status === "fixed"),
    };
  });
  const warranties = care.warranties.map((row) => {
    const event = byId.get(row.event_id);
    const days = row.until
      ? Math.round((Date.parse(row.until) - Date.parse(today)) / 86400000)
      : undefined;
    const km =
      row.km && event?.odometer != null
        ? event.odometer + row.km - current
        : undefined;
    const expired = (days ?? Infinity) < 0 || (km ?? Infinity) < 0;
    const active = !expired && !!event && (!row.km || km != null);
    return {
      row,
      days,
      km,
      expired,
      active,
      soon: active && ((days ?? Infinity) <= 30 || (km ?? Infinity) <= 1000),
    };
  });
  const slots = new Map<string, Part[]>();
  for (const part of care.parts) {
    const key = part.slot.trim().toLowerCase();
    if (!slots.has(key)) slots.set(key, []);
    slots.get(key)!.push(part);
  }
  const parts = [...slots.values()].flatMap((rows) => {
    const ordered = rows
      .filter((p) => byId.has(p.event_id))
      .sort((a, b) => {
        const x = byId.get(a.event_id)!,
          y = byId.get(b.event_id)!;
        return (
          x.occurred_at.localeCompare(y.occurred_at) ||
          (x.odometer ?? 0) - (y.odometer ?? 0)
        );
      });
    return rows.map((row) => {
      const start = byId.get(row.event_id);
      const next = start ? ordered[ordered.indexOf(row) + 1] : undefined;
      const end = next ? byId.get(next.event_id) : undefined;
      const reading = end ? end.odometer : current;
      const distance =
        start?.odometer != null && reading != null && reading >= start.odometer
          ? reading - start.odometer
          : undefined;
      const days = start
        ? Math.round(
            (Date.parse(end?.occurred_at.slice(0, 10) ?? today) -
              Date.parse(start.occurred_at.slice(0, 10))) /
              86400000,
          )
        : undefined;
      return { row, start, end, distance, days, installed: !!start && !end };
    });
  });
  return {
    care,
    history,
    byId,
    plans,
    estimates,
    nearest,
    faults,
    warranties,
    parts,
    fluids: fluidSeries(care.fluids),
  };
}
export type Summary = ReturnType<typeof careSummary>;
