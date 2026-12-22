import { afterEach, expect, test } from "vitest";
import { setLocale } from "../src/i18n";
import { today } from "../src/utils";
import { applyMutation, createGarage } from "./garage";
import { encode, restore, forDisplay, forStorage } from "./snapshot";

const day = today();
const seed = createGarage(day);
const prefs = { theme: "dark", locale: "en" } as const;
afterEach(() => setLocale("ru"));

test("only changed records persist and deleted fixture entries stay deleted", () => {
  expect(encode(seed, seed, day, prefs).changes).toEqual({});
  const old = seed.events.find((e) => e.kind === "expense")!;
  const removed = applyMutation(seed, {
    action: "delete",
    entity: "event",
    id: old.id,
    expected_version: old.version,
    operation_id: "del",
    data: {},
  });
  const added = applyMutation(removed.state, {
    action: "create",
    entity: "event",
    id: "added",
    operation_id: "add",
    data: {
      vehicle_id: old.vehicle_id,
      kind: "odometer",
      odometer: 61000,
      occurred_at: day,
    },
  });
  const persisted = encode(added.state, seed, day, prefs);
  expect(Object.keys(persisted.changes)).toEqual(["events"]);
  expect(persisted.changes.events).toHaveLength(2);
  const reopened = restore(JSON.parse(JSON.stringify(persisted)));
  expect(
    reopened.state.vehicles.find((v) => v.id === old.vehicle_id)
      ?.current_odometer,
  ).toBe(61000);
  expect(reopened.state.events.find((e) => e.id === old.id)?.deleted).toBe(
    true,
  );
  expect(reopened.seed).toEqual(seed);
  expect(() =>
    restore({ ...persisted, format: 2 } as unknown as typeof persisted),
  ).toThrow();
});

test("language changes never translate new records or persist translated fixture labels", async () => {
  await setLocale("en");
  const user = applyMutation(seed, {
    action: "create",
    entity: "event",
    id: "custom",
    operation_id: "create",
    data: {
      vehicle_id: seed.vehicles[0].id,
      occurred_at: day,
      kind: "note",
      description: "Бережная мойка кузова",
    },
  }).state;
  const display = forDisplay(user, seed);
  expect(display.events.at(-1)?.description).toBe("Бережная мойка кузова");
  const entry = display.events.find(
    (e) => e.description === "Gentle exterior wash",
  )!;
  const update = forStorage(
    {
      entity: "event",
      action: "update",
      id: entry.id,
      operation_id: "edit",
      data: { description: entry.description, amount: "1500.50" },
      expected_version: entry.version,
    },
    seed,
    user,
  );
  expect(update.data.description).toBe("Бережная мойка кузова");
  const changed = applyMutation(user, update).state;
  expect(changed.events.find((e) => e.id === entry.id)?.amount_minor).toBe(
    150050,
  );
  await setLocale("ru");
  expect(
    forDisplay(changed, seed).events.find((e) => e.id === entry.id)
      ?.description,
  ).toBe("Бережная мойка кузова");
});
