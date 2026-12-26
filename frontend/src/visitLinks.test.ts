import { describe, expect, it } from "vitest";
import type { State } from "./types";
import { projectVisit, type VisitLinks } from "./visitLinks";

function fixture() {
  const state = {
    vehicles: [
      {
        id: "car",
        version: 2,
        care: { schedules: [{ id: "plan", event_ids: [] }] },
      },
    ],
    events: [
      {
        id: "visit",
        vehicle_id: "car",
        kind: "maintenance",
        occurred_at: "2026-03-01",
        odometer: "1050",
      },
    ],
    reminders: [
      {
        id: "oil",
        vehicle_id: "car",
        version: 1,
        due_date: "2026-03-08",
        due_odometer: 1100,
        repeat_days: 30,
        repeat_km: 5000,
        enabled: true,
      },
      {
        id: "light",
        vehicle_id: "car",
        version: 3,
        due_date: "2026-03-02",
        enabled: true,
      },
      { id: "other", vehicle_id: "private", version: 1, enabled: true },
    ],
  } as unknown as State;
  const links: VisitLinks = {
    vehicle_version: 2,
    schedules: [{ id: "plan", selected: true }],
    reminders: [
      { id: "oil", version: 1, selected: true },
      { id: "light", version: 3, selected: true },
      { id: "other", version: 1, selected: true },
    ],
  };
  return {
    state,
    links,
    visit: state.events[0],
    car: state.vehicles[0],
    oil: state.reminders[0],
    light: state.reminders[1],
  };
}

describe("offline maintenance visit", () => {
  it("recalculates the same pending reminders after edit, soft delete and restore", () => {
    const { state, links, visit, car, oil, light } = fixture();
    projectVisit(state, visit, links);
    expect(car.care?.schedules[0].event_ids).toEqual(["visit"]);
    expect(car.version).toBe(3);
    expect(oil).toMatchObject({
      pending: true,
      version: 2,
      due_date: "2026-03-31",
      due_odometer: 6050,
    });
    expect(light).toMatchObject({ version: 4, completed_at: "2026-03-01" });
    expect(state.reminders[2].visit_history).toBeUndefined();
    projectVisit(state, visit, links);
    expect(oil.version).toBe(2);
    expect(car.version).toBe(3);
    visit.odometer = 1100;
    projectVisit(state, visit);
    expect(oil.due_odometer).toBe(6100);
    expect(light.version).toBe(4);
    visit.deleted = true;
    projectVisit(state, visit);
    expect(oil).toMatchObject({ due_date: "2026-03-08", due_odometer: 1100 });
    expect(light.completed_at).toBe("");
    visit.deleted = false;
    projectVisit(state, visit);
    expect(oil.due_odometer).toBe(6100);
    expect(light.completed_at).toBe("2026-03-01");
    expect(state.events).toHaveLength(1);
  });

  it("does not override a newer owner revision or grant the driver edit rights", () => {
    const { state, visit, car, oil, links } = fixture();
    car.version = 4;
    oil.version = 6;
    projectVisit(state, visit, links);
    expect(car.care?.schedules[0].event_ids).toEqual([]);
    expect(oil.due_odometer).toBe(1100);
    car.can_edit = false;
    links.vehicle_version = 4;
    links.reminders[0].version = 6;
    projectVisit(state, visit, links);
    expect(car.care?.schedules[0].event_ids).toEqual([]);
    expect(oil.visit_history).toBeUndefined();
  });
});
