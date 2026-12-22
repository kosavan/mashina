import { expect, test } from "vitest";
import { setLocale } from "../src/i18n";
import type { Mutation, RecordBase } from "../src/types";
import { activeEvents, sumEvents, today } from "../src/utils";
import { applyMutation, createGarage, refreshGarage } from "./garage";
import seed from "./seed.json";

function create(
  entity: Mutation["entity"],
  data: Mutation["data"],
  id = "new",
): Mutation {
  return { action: "create", operation_id: "create-" + id, id, entity, data };
}

function change(
  entity: Mutation["entity"],
  record: RecordBase,
  data: Mutation["data"] = {},
  action: Mutation["action"] = "update",
): Mutation {
  return {
    action,
    entity,
    data,
    id: record.id,
    operation_id: action + "-" + record.id + "-" + record.version,
    expected_version: record.version,
  };
}

const garage = createGarage();
const [volvo, porsche] = garage.vehicles;
const event = { vehicle_id: volvo.id, occurred_at: today() };

test("the reset fixture matches the server seed and rebases all dates on the requested calendar day", () => {
  expect(createGarage(seed.day)).toEqual(seed.state);
  const first = createGarage("2028-02-29");
  expect(first.vehicles.map((v) => [v.name, v.current_odometer])).toEqual([
    ["Volvo XC60", 59130],
    ["Porsche 911", 29510],
  ]);
  expect(first.reminders[0]).toMatchObject({
    due_date: "2028-03-18",
    remaining_days: 18,
  });
  expect(first.vehicles[0].care?.warranties[0].until).toBe("2028-03-24");
  expect(first.tire_sets?.[0].manufacture_code).toBe("3425");
  expect(first.budgets?.[0].month).toBe("2028-02");
  expect(first.events.at(-1)?.occurred_at).toBe("2028-02-29T00:00:00");
  expect(refreshGarage(first, "2028-03-19").reminders[0].status).toBe(
    "overdue",
  );
  expect(first.reminders[0].status).toBe("soon");
  first.events[0].description = "private";
  expect(createGarage("2028-02-29").events[0].id).toBe(first.events[0].id);
  expect(createGarage("2028-02-29").events[0].description).not.toBe("private");
  expect(() => createGarage("2027-02-29")).toThrow();
});

test("edits replace the exact expense once, with stale writes rejected and undo preserving the total", () => {
  const initial = sumEvents(activeEvents(garage));
  const add = create("event", {
    ...event,
    kind: "expense",
    amount: "12,34",
    description: "Parking",
  });
  const added = applyMutation(garage, add);
  expect(sumEvents(activeEvents(added.state))).toBe(initial + 1234);
  expect(() => applyMutation(added.state, add)).toThrow();
  const edit = change("event", added.record, { amount: "0.29" });
  const edited = applyMutation(added.state, edit);
  expect(edited.record).toMatchObject({
    version: 2,
    amount_minor: 29,
    amount: "0.29",
  });
  expect(sumEvents(activeEvents(edited.state))).toBe(initial + 29);
  expect(() => applyMutation(edited.state, edit)).toThrow();
  expect(() =>
    applyMutation(
      edited.state,
      change("event", edited.record, { vehicle_id: porsche.id }),
    ),
  ).toThrow();
  const removed = applyMutation(
    edited.state,
    change("event", edited.record, {}, "delete"),
  );
  expect(sumEvents(activeEvents(removed.state))).toBe(initial);
  const restored = applyMutation(
    removed.state,
    change("event", removed.record, {}, "restore"),
  );
  expect(sumEvents(activeEvents(restored.state))).toBe(initial + 29);
  expect(sumEvents(activeEvents(garage))).toBe(initial);
});

test("every synthetic event can be edited without recalculating it into a different amount", () => {
  for (const original of garage.events) {
    const updated = applyMutation(
      garage,
      change("event", original, { description: "updated" }),
    );
    expect(updated.record.amount_minor).toEqual(original.amount_minor);
    expect(updated.record.description).toEqual("updated");
    expect(updated.state.vehicles).toEqual(garage.vehicles);
  }
});

test("fuel infers any missing field, preserves rounded volumes on edit and checks inconsistent totals", () => {
  const base = { ...event, kind: "fuel", odometer: "59400", full: true };
  const byPrice = applyMutation(
    garage,
    create("event", { ...base, price: "68.99", liters: "42.5", amount: "" }),
  );
  expect(byPrice.record).toMatchObject({
    amount_minor: 293208,
    amount: "2932.08",
    category: "Топливо",
  });
  const byTotal = applyMutation(
    garage,
    create("event", { ...base, price: "72.22", amount: "1000" }),
  );
  expect(byTotal.record).toMatchObject({
    amount_minor: 100000,
    liters: "13.847",
  });
  expect(
    applyMutation(
      byTotal.state,
      change("event", byTotal.record, { station: "Station" }),
    ).record.amount_minor,
  ).toBe(100000);
  expect(
    applyMutation(
      garage,
      create("event", { ...base, liters: "3", amount: "100" }),
    ).record.price,
  ).toBe("33.3333");
  expect(() =>
    applyMutation(
      garage,
      create("event", { ...base, liters: "3", price: "5", amount: "100" }),
    ),
  ).toThrow();
  expect(() =>
    applyMutation(
      garage,
      create("event", { ...base, price: "0", amount: "10" }),
    ),
  ).toThrow();
});

test("confirmed mileage and deadlines track corrections, deletion and restoration for one vehicle", () => {
  const add = create("event", {
    ...event,
    kind: "odometer",
    odometer: "60000",
  });
  const added = applyMutation(garage, add);
  expect(added.state.reminders[0]).toMatchObject({
    status: "overdue",
    remaining_km: -120,
  });
  const fixed = applyMutation(
    added.state,
    change("event", added.record, { odometer: "59200" }),
  );
  expect(fixed.state.vehicles[0].current_odometer).toBe(59200);
  expect(fixed.state.reminders[0].remaining_km).toBe(680);
  expect(fixed.state.vehicles[1]).toEqual(porsche);
  const removed = applyMutation(
    fixed.state,
    change("event", fixed.record, {}, "delete"),
  );
  expect(removed.state.vehicles[0]).toEqual(volvo);
  expect(
    applyMutation(removed.state, change("event", removed.record, {}, "restore"))
      .state.vehicles,
  ).toEqual(fixed.state.vehicles);
  const correction = { ...event, kind: "odometer", odometer: 48000 };
  expect(() => applyMutation(garage, create("event", correction))).toThrow(
    /хронологию/,
  );
  const confirmed = applyMutation(
    garage,
    create("event", { ...correction, odometer_confirmed: true }),
  );
  expect(confirmed.state.vehicles[0]).toEqual(volvo);
});

test("maintenance rounds individual invoice lines then applies one adjustment and snapshots linked concerns", () => {
  const note = applyMutation(
    garage,
    create(
      "event",
      { ...event, kind: "note", description: "noise", service_concern: true },
      "concern",
    ),
  );
  const visit = create("event", {
    ...event,
    kind: "maintenance",
    amount: "500",
    adjustment: "-1.02",
    items: [
      { name: "One", unit_price: "100.01", quantity: "2.5", discount: "0.02" },
      { name: "Two", unit_price: "0.01", quantity: "0.5" },
    ],
    service_visit: { concern_ids: ["concern"], follow_up: "later" },
  });
  const saved = applyMutation(note.state, visit);
  expect(saved.record).toMatchObject({
    amount_minor: 24900,
    items: [{ amount_minor: 25001 }, { amount_minor: 1 }],
    service_visit: { concerns: [{ id: "concern", description: "noise" }] },
  });
  expect(() =>
    applyMutation(saved.state, { ...visit, id: "duplicate" }),
  ).toThrow();
  expect(() =>
    applyMutation(
      saved.state,
      change("event", saved.record, {
        items: [{ name: "Invalid", unit_price: "5", discount: "6" }],
      }),
    ),
  ).toThrow();
});

test("completing a repeating reminder changes only its next deadlines", () => {
  const before = garage.reminders[0];
  const result = applyMutation(
    garage,
    change(
      "reminder",
      before,
      {
        completion_date: "2024-01-15",
        completion_odometer: "56500",
      },
      "complete",
    ),
  );
  expect(result.record).toMatchObject({
    due_date: "2025-01-14",
    due_odometer: 66500,
  });
  expect(result.state.vehicles).toEqual(garage.vehicles);
  expect(result.state.events).toEqual(garage.events);
  expect(() =>
    applyMutation(garage, change("reminder", before, {}, "complete")),
  ).toThrow();
});

test("vehicle changes, planning and body estimates stay separate from paid expenses", () => {
  const configured = applyMutation(
    garage,
    create("settings", { currency: "eur", theme: "dark", locale: "en" }),
  );
  const added = applyMutation(
    configured.state,
    create("vehicle", { name: "My car", purchase_odometer: "500" }),
  );
  expect(added.record).toMatchObject({
    currency: "EUR",
    current_odometer: 500,
    status: "active",
  });
  const budget = applyMutation(
    added.state,
    create("budget", { vehicle_id: "new", month: "2025-06", amount: "1.25" }),
  );
  expect(budget.record).toMatchObject({ amount_minor: 125, currency: "EUR" });
  const original = garage.body_damages![0];
  const repaired = applyMutation(
    budget.state,
    change("body_damage", original, {
      status: "repaired",
      repaired_on: today(),
      estimate: "10.10",
    }),
  );
  expect(repaired.record.estimate_minor).toBe(1010);
  expect(repaired.record.status_history).toHaveLength(2);
  expect(original.status_history).toHaveLength(1);
  expect(repaired.state.events).toEqual(garage.events);
});

test("renewal reminders follow expiry corrections and reject completion of a superseded cycle", () => {
  const payment = applyMutation(
    garage,
    create("event", {
      ...event,
      kind: "expense",
      amount: "20",
      renewal: { type: "insurance", expires_on: "2099-01-01" },
    }),
  );
  const reminder = applyMutation(
    payment.state,
    create(
      "reminder",
      {
        vehicle_id: volvo.id,
        title: "Insurance",
        renewal_schedule: { type: "insurance", lead_days: 14 },
      },
      "policy",
    ),
  );
  const edit = applyMutation(
    reminder.state,
    change("event", payment.record, {
      renewal: { type: "insurance", expires_on: "2099-02-01" },
    }),
  );
  const current = edit.state.reminders.at(-1)!;
  expect(current).toMatchObject({ due_date: "2099-02-01", warning_days: 14 });
  expect(() =>
    applyMutation(
      edit.state,
      change(
        "reminder",
        current,
        {
          renewal_expected_cycle: reminder.record.renewal_cycle,
        },
        "complete",
      ),
    ),
  ).toThrow();
  const completed = applyMutation(
    edit.state,
    change(
      "reminder",
      current,
      {
        renewal_expected_cycle: current.renewal_cycle,
      },
      "complete",
    ),
  );
  expect(completed.record.status).toBe("completed");
});

test("tire wear and fitting history count only closed intervals and never change the odometer", () => {
  const tire = garage.tire_sets![0];
  const update = change("tire_set", tire, {
    intervals: [
      ...tire.intervals,
      {
        mounted_at: today(),
        mounted_km: "59130",
        removed_at: "",
        removed_km: "",
      },
    ],
    tread_measurements: [
      { id: "depth", measured_at: today(), depth_mm: "3.8", notes: "" },
    ],
    tread_threshold_mm: "4.1",
  });
  const result = applyMutation(garage, update);
  expect(result.record).toMatchObject({
    confirmed_km: 4200,
    tread_threshold_tenths: 41,
    tread_measurements: [{ depth_tenths: 38 }],
  });
  expect(result.state.vehicles).toEqual(garage.vehicles);
  update.data.intervals[1].mounted_km = "1";
  expect(() => applyMutation(garage, update)).toThrow();
});

test("form validation messages follow the selected language", async () => {
  await setLocale("en");
  try {
    expect(() =>
      applyMutation(garage, create("event", { ...event, kind: "fuel" })),
    ).toThrow(/odometer/);
  } finally {
    await setLocale("ru");
  }
});
