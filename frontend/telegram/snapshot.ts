import type { State, RecordBase, Mutation } from "../src/types";
import { getLocale } from "../src/i18n";
import fixture from "../src/locales/demo.json";
import { createGarage, refreshGarage } from "./garage";

const tables = [
  "vehicles",
  "events",
  "categories",
  "reminders",
  "tire_sets",
  "budgets",
  "recurring_costs",
  "body_damages",
] as const;
type Table = (typeof tables)[number];
type Changes = Partial<Record<Table, RecordBase[]>> & {
  settings?: State["settings"];
};
export type Preferences = { locale: "ru" | "en"; theme: "light" | "dark" };
export type Snapshot = Preferences & {
  format: 1;
  day: string;
  changes: Changes;
};

// Keep the date fixed across launches. Project derived fields (including reminder
// status) for today, without storing the entire 8-month demo in Telegram KV.
export function encode(
  state: State,
  seed: State,
  day: string,
  preferences: Preferences,
): Snapshot {
  const changes: Changes = {};
  for (const key of tables) {
    const original = new Map(seed[key]?.map((row) => [row.id, row.version]));
    const edited = state[key]?.filter(
      (row) => original.get(row.id) !== row.version,
    );
    if (edited?.length) changes[key] = edited;
  }
  if (JSON.stringify(state.settings) !== JSON.stringify(seed.settings))
    changes.settings = state.settings;
  return { format: 1, day, changes, ...preferences };
}

export function restore(data: Snapshot) {
  if (
    data.format !== 1 ||
    !data.changes ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data.day)
  )
    throw new Error("Unsupported demo format");
  const seed = createGarage(data.day);
  const state = structuredClone(seed);
  for (const key of tables) {
    const updates = data.changes[key];
    if (!updates) continue;
    const rows = new Map<string, RecordBase>(
      state[key]?.map((row) => [row.id, row]),
    );
    for (const row of updates) {
      if (
        !row.id ||
        !Number.isSafeInteger(row.version) ||
        row.photo_id ||
        (row.demo_image &&
          !["volvo-demo.webp", "porsche-demo.webp"].includes(row.demo_image))
      )
        throw new Error("Invalid demo record");
      rows.set(row.id, row);
    }
    Object.assign(state, { [key]: Array.from(rows.values()) });
  }
  if (data.changes.settings) state.settings = data.changes.settings;
  return { seed, state: refreshGarage(state) };
}

// Translate only values that still belong to an original synthetic record.
// On save, map untouched translated form fields back to their original values.
function translate(value: unknown, base: unknown, reverse: boolean): unknown {
  if (
    typeof base === "string" &&
    typeof value === "string" &&
    Object.hasOwn(fixture, base)
  ) {
    const label = fixture[base as keyof typeof fixture];
    if (reverse) return label === value ? base : value;
    return base === value ? label : value;
  }
  if (!base || !value || typeof base !== "object" || typeof value !== "object")
    return value;
  if (Array.isArray(value) && Array.isArray(base))
    return value.map((v, i) => translate(v, base[i], reverse));
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [
      k,
      k === "category"
        ? v
        : translate(v, (base as Record<string, unknown>)[k], reverse),
    ]),
  );
}
export function forDisplay(state: State, seed: State) {
  if (getLocale() === "ru") return state;
  const result = { ...state };
  for (const key of tables) {
    if (key === "categories" || !state[key]) continue;
    const original = new Map(seed[key]?.map((row) => [row.id, row]));
    Object.assign(result, {
      [key]: state[key].map((row) =>
        translate(row, original.get(row.id), false),
      ),
    });
  }
  return result;
}
export function forStorage(mutation: Mutation, seed: State, state: State) {
  if (getLocale() === "ru" || mutation.action !== "update") return mutation;
  for (const key of tables) {
    const base = seed[key]?.find((row) => row.id === mutation.id);
    if (!base) continue;
    const row = state[key]?.find((row) => row.id === mutation.id);
    const data = translate(mutation.data, base, true) as Mutation["data"];
    for (const k of Object.keys(data)) {
      if (typeof base[k] === "string" && row?.[k] !== base[k])
        data[k] = mutation.data[k];
    }
    return { ...mutation, data };
  }
  return mutation;
}
