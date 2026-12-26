import { projectReminder } from "./reminders";
import type { Entry, Reminder, State } from "./types";

type Choice = { id: string; selected: boolean };
export interface VisitLinks {
  vehicle_version: number;
  schedules: Choice[];
  reminders: (Choice & { version: number })[];
}
type History = {
  baseline: Pick<Reminder, "due_date" | "due_odometer" | "completed_at">;
  event_ids: string[];
};

function toggle(ids: string[], identity: string, selected: boolean) {
  if (selected && !ids.includes(identity)) ids.push(identity);
  if (!selected && ids.includes(identity)) ids.splice(ids.indexOf(identity), 1);
}

// Apply to the private state clone only. The server validates all choices again.
export function projectVisit(state: State, event: Entry, links?: VisitLinks) {
  const car = state.vehicles.find((v) => v.id === event.vehicle_id);
  if (!car || car.can_edit === false) return;
  if (links?.schedules?.length && car.version === links.vehicle_version) {
    for (const choice of links.schedules) {
      const plan = car.care?.schedules.find((p) => p.id === choice.id);
      if (plan) toggle(plan.event_ids, event.id, choice.selected);
    }
    car.version++;
    car.pending = true;
  }
  for (const r of state.reminders) {
    if (
      r.vehicle_id !== car.id ||
      r.can_edit === false ||
      r.renewal_schedule ||
      r.warranty_id
    )
      continue;
    const choice = links?.reminders?.find((c) => c.id === r.id);
    if (choice && choice.version !== r.version) continue;
    let history: History | undefined = r.visit_history;
    if (!choice && !history?.event_ids.includes(event.id)) continue;
    const previous = JSON.stringify([
      history,
      r.due_date,
      r.due_odometer,
      r.completed_at,
    ]);
    if (!history) {
      history = {
        baseline: {
          due_date: r.due_date,
          due_odometer: r.due_odometer,
          completed_at: r.completed_at ?? "",
        },
        event_ids: [],
      };
      r.visit_history = history;
    }
    if (choice) toggle(history.event_ids, event.id, choice.selected);
    const ids = new Set(history.event_ids);
    const latest = state.events
      .filter(
        (e) =>
          ids.has(e.id) &&
          e.vehicle_id === car.id &&
          e.kind === "maintenance" &&
          !e.deleted,
      )
      .sort(
        (a, b) =>
          b.occurred_at.localeCompare(a.occurred_at) ||
          Number(b.odometer ?? -1) - Number(a.odometer ?? -1) ||
          b.id.localeCompare(a.id),
      )[0];
    if (latest) {
      if (
        r.repeat_km &&
        (latest.odometer == null || String(latest.odometer) === "")
      )
        continue;
      Object.assign(
        r,
        projectReminder(r, "complete", {
          completion_date: latest.occurred_at,
          completion_odometer: latest.odometer,
        }),
      );
    } else {
      Object.assign(r, history.baseline);
      if (!history.event_ids.length) delete r.visit_history;
    }
    if (
      previous !==
      JSON.stringify([
        r.visit_history,
        r.due_date,
        r.due_odometer,
        r.completed_at,
      ])
    ) {
      r.version++;
      r.pending = true;
    }
  }
}
