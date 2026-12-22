import { pendingMoney } from "../src/calculations";
import { tr } from "../src/i18n";
import { projectReminder, reminderStatus } from "../src/reminders";
import { projectRenewalReminder } from "../src/renewals";
import type {
  Entry,
  Mutation,
  RecordBase,
  Reminder,
  State,
  Vehicle,
} from "../src/types";
import { currentKm, defaultCurrency, today } from "../src/utils";
import { integer, normalizeEntry, optionalReading, validDay } from "./entries";
import { normalizeDamage, normalizeTires } from "./equipment";
import seed from "./seed.json";

/** Rebase only the bundled fictional records. Never rewrite saved user data. */
export function createGarage(day = today()): State {
  const delta = Date.parse(validDay(day)) - Date.parse(seed.day);
  const yearDelta = Number(day.slice(0, 4)) - Number(seed.day.slice(0, 4));
  const state: State = JSON.parse(JSON.stringify(seed.state), (key, value) => {
    if (typeof value !== "string") return value;
    if (key === "month") return day.slice(0, 7);
    if (key === "manufacture_code" && /^\d{4}$/.test(value))
      return (
        value.slice(0, 2) +
        String(2000 + Number(value.slice(2)) + yearDelta).slice(-2)
      );
    if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(value)) {
      const shifted = new Date(Date.parse(value.slice(0, 10)) + delta);
      return shifted.toISOString().slice(0, 10) + value.slice(10);
    }
    return value;
  });
  return refreshGarage(state, day);
}

/** Recompute all derived readings and deadlines after applying a saved delta. */
export function refreshGarage(state: State, day = today()): State {
  const vehicles = state.vehicles.map((car) => ({
    ...car,
    current_odometer: currentKm(car, state.events),
  }));
  const reminders = state.reminders.map((row) => {
    const car = vehicles.find((v) => v.id === row.vehicle_id);
    const reminder = { ...projectRenewalReminder(row, state.events) };
    if (row.warranty_id) {
      const warranty = car?.care?.warranties.find(
        (w) => w.id === row.warranty_id,
      );
      const service = state.events.find(
        (e) =>
          e.id === warranty?.event_id &&
          e.vehicle_id === row.vehicle_id &&
          !e.deleted &&
          e.kind === "maintenance",
      );
      reminder.due_date = warranty?.until || "";
      reminder.due_odometer =
        warranty?.km && service?.odometer != null
          ? service.odometer + warranty.km
          : null;
      if (!service || (!reminder.due_date && reminder.due_odometer == null))
        return { ...reminder, status: "disabled" };
    }
    return Object.assign(
      reminder,
      reminderStatus(reminder, car?.current_odometer || 0, day),
    );
  });
  return { ...state, vehicles, reminders };
}

const tables = {
  vehicle: "vehicles",
  event: "events",
  category: "categories",
  reminder: "reminders",
  tire_set: "tire_sets",
  budget: "budgets",
  recurring_cost: "recurring_costs",
  body_damage: "body_damages",
} as const;

function currency(value: string) {
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new Error("Валюта: трёхбуквенный код");
  return code;
}

function normalizeVehicle(car: Vehicle) {
  if (!car.name?.trim()) throw new Error("Проверьте заполнение полей");
  car.name = car.name.trim();
  car.purchase_odometer = integer(car.purchase_odometer || 0);
  if (car.year) {
    car.year = integer(car.year, new Date().getFullYear() + 1);
    if (car.year < 1886)
      throw new Error("Год выпуска должен быть не ранее 1886");
  }
  car.role = "owner";
  car.is_original_owner = true;
  car.status ||= "active";
  if (!["active", "sold", "archived"].includes(car.status))
    throw new Error("Неизвестный статус автомобиля");
  for (const key of ["purchase", "sale"]) {
    const amount = car[key + "_amount"];
    if (amount != null) car[key + "_minor"] = pendingMoney({ amount });
    if (car[key + "_date"]) validDay(car[key + "_date"]);
  }
}

function normalizeReminder(row: Reminder, operation: Mutation) {
  if (!row.title?.trim()) throw new Error("Проверьте заполнение полей");
  row.due_odometer = optionalReading(row.due_odometer);
  for (const key of ["warning_days", "warning_km", "repeat_days", "repeat_km"])
    if (row[key] != null) row[key] = integer(row[key]);
  if (operation.action === "complete") {
    if (
      row.renewal_schedule &&
      (!row.renewal_cycle ||
        row.renewal_cycle !== operation.data.renewal_expected_cycle)
    )
      throw new Error("Запись изменилась. Обновите данные.");
    if (
      row.completion_date &&
      validDay(row.completion_date.slice(0, 10)) > today()
    )
      throw new Error(
        "Укажите фактическую дату выполнения, не позднее сегодняшней",
      );
  }
  const record = projectReminder(row, operation.action, operation.data);
  delete record.renewal_expected_cycle;
  if (record.due_date) validDay(record.due_date);
  else if (
    record.due_odometer == null &&
    !record.renewal_schedule &&
    !record.warranty_id
  )
    throw new Error("Укажите дату или пробег напоминания");
  return record;
}

function mutate(state: State, operation: Mutation) {
  const { id, entity, action, data, expected_version } = operation;
  if (entity === "settings") {
    const settings = { ...state.settings, ...data };
    if (settings.currency) settings.currency = currency(settings.currency);
    return {
      state: { ...state, settings },
      record: { ...settings, id, version: 1 },
    };
  }
  const table = tables[entity];
  const rows: RecordBase[] = [...(state[table] || [])];
  const index = rows.findIndex((r) => r.id === id);
  const previous = rows[index];
  if (action === "create") {
    if (previous)
      throw new Error("Запись с таким идентификатором уже существует");
  } else if (
    !previous ||
    previous.version !== expected_version ||
    previous.can_edit === false
  ) {
    throw new Error("Запись изменилась. Обновите данные.");
  }
  if (entity === "vehicle" && action === "delete")
    throw new Error("Автомобиль можно архивировать, история не удаляется");
  if (entity !== "reminder" && action === "complete")
    throw new Error("Проверьте заполнение полей");
  let record: RecordBase = {
    ...previous,
    ...(action === "delete" || action === "restore" ? {} : data),
    id,
    can_edit: true,
    version: (previous?.version || 0) + 1,
    deleted:
      action === "delete" ||
      (Boolean(previous?.deleted) && action !== "restore"),
  };
  const car = state.vehicles.find((v) => v.id === record.vehicle_id);
  if (entity !== "vehicle" && entity !== "category") {
    if (!car) throw new Error("Выберите автомобиль");
    if (previous && previous.vehicle_id !== car.id)
      throw new Error("Перенос записи между автомобилями не поддерживается");
  }
  if (action !== "delete") {
    if (
      ["vehicle", "event", "body_damage", "budget", "recurring_cost"].includes(
        entity,
      )
    )
      record.currency = currency(
        record.currency || defaultCurrency(state, car),
      );
    switch (entity) {
      case "vehicle":
        normalizeVehicle(record as Vehicle);
        break;
      case "event":
        normalizeEntry(
          record as Entry,
          car!,
          state.events,
          previous as Entry | undefined,
        );
        break;
      case "reminder":
        record.cost_currency ||= defaultCurrency(state, car);
        record = normalizeReminder(record as Reminder, operation);
        break;
      case "budget":
      case "recurring_cost":
        record.amount_minor = pendingMoney({ amount: record.amount });
        if (entity === "recurring_cost") {
          record.interval_months = integer(record.interval_months ?? 1, 120);
          if (!record.interval_months)
            throw new Error("Период не менее месяца");
          validDay(record.next_date);
          record.enabled ??= true;
        } else validDay(record.month + "-01");
        break;
      case "tire_set":
        normalizeTires(record);
        break;
      case "body_damage":
        normalizeDamage(record, previous);
        break;
      case "category":
        if (!record.name?.trim() || record.parent_id === id)
          throw new Error("Проверьте заполнение полей");
    }
  }
  const position = index < 0 ? rows.length : index;
  rows[position] = record;
  const next = refreshGarage({ ...state, [table]: rows });
  return { state: next, record: next[table]![position] };
}

/** A rejected operation never mutates the caller's state or form submission. */
export function applyMutation(
  state: State,
  operation: Mutation,
): { state: State; record: RecordBase } {
  try {
    return mutate(state, operation);
  } catch (error) {
    throw new Error(tr((error as Error).message));
  }
}
