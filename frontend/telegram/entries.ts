import { fuelPreview, pendingMoney, ratio } from "../src/calculations";
import type { Entry, Item, Vehicle } from "../src/types";
import { today } from "../src/utils";

export function integer(value: unknown, maximum = 3_000_000) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > maximum)
    throw new Error("Некорректное число");
  return n;
}

export function optionalReading(value: unknown) {
  return value == null || value === "" ? null : integer(value);
}

export function validDay(day: string) {
  const time = Date.parse(day);
  if (
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== day
  )
    throw new Error("Укажите корректную дату");
  return day;
}

function occurrence(value: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/.test(
      value,
    )
  )
    throw new Error("Укажите корректную дату");
  if (validDay(value.slice(0, 10)) > today())
    throw new Error("Будущее событие: используйте напоминание");
  if (value.length === 10) return value + "T00:00:00";
  return value.length === 16 ? value + ":00" : value;
}

function decimal(value: unknown) {
  const text = String(value).trim().replace(",", ".");
  if (text.length > 32) throw new Error("Некорректное число");
  const [n, d] = ratio(text);
  if (n < 0n || n > 10_000_000_000n * d) throw new Error("Некорректное число");
  return text;
}

function line(item: Item): Item {
  const quantity = decimal(item.quantity ?? 1);
  const unit_price = decimal(item.unit_price ?? 0);
  const discount = decimal(item.discount || 0);
  const [q, qd] = ratio(quantity);
  const [p, pd] = ratio(unit_price);
  const [d, dd] = ratio(discount);
  if (!item.name?.trim() || !q || d * qd * pd > p * q * dd)
    throw new Error("Некорректная цена или скидка позиции");
  const row = {
    ...item,
    name: item.name.trim(),
    quantity,
    unit_price,
    discount,
  };
  return { ...row, amount_minor: pendingMoney({ items: [row] }) };
}

function fuel(entry: Entry, previous?: Entry) {
  const fields = ["liters", "price", "amount"] as const;
  for (const key of fields) {
    if (entry[key] == null || entry[key] === "") entry[key] = "";
    else {
      entry[key] = decimal(entry[key]);
      if (Number(entry[key]) <= 0) throw new Error("Некорректное число");
    }
  }
  const { liters, price, amount } = entry;
  const preview = fuelPreview({ liters, price, amount });
  if (preview) {
    if (preview.value <= 0) throw new Error("Некорректное число");
    if (preview.field !== "amount")
      entry[preview.field] = decimal(preview.value);
  } else if (!liters || !price || !amount) {
    throw new Error("Заполните любые два: литры, цена литра, сумма");
  } else if (
    // A previous two-field entry may have a rounded, inferred volume.
    // Editing its description must preserve the amount actually paid.
    fields.some((key) => entry[key] !== previous?.[key]) &&
    Math.abs(
      pendingMoney({ kind: "fuel", liters, price }) - pendingMoney({ amount }),
    ) > 1
  ) {
    throw new Error("Литры, цена и сумма не совпадают");
  }
  entry.full = Boolean(entry.full);
  entry.gap = Boolean(entry.gap);
  entry.category ||= "Топливо";
}

function checkMileage(entry: Entry, car: Vehicle, events: Entry[]) {
  const km = entry.odometer;
  if (km == null || entry.odometer_confirmed === true) return;
  const conflicts = (day: string, value: number) =>
    day <= entry.occurred_at ? value > km : value < km;
  if (
    conflicts(car.purchase_date || "0001-01-01", car.purchase_odometer) ||
    events.some(
      (row) =>
        row.id !== entry.id &&
        row.vehicle_id === car.id &&
        !row.deleted &&
        row.odometer != null &&
        conflicts(row.occurred_at, row.odometer),
    )
  )
    throw new Error(
      "Пробег нарушает хронологию. Проверьте показание и подтвердите осознанное исправление.",
    );
}

function serviceVisit(entry: Entry, events: Entry[], previous?: Entry) {
  const visit = entry.service_visit;
  if (!visit) return;
  if (entry.kind !== "maintenance" || visit.concern_ids.length > 20)
    throw new Error("Проверьте данные визита на СТО");
  const concern_ids = [...new Set(visit.concern_ids)];
  const concerns = concern_ids.map((id) => {
    if (
      events.some(
        (e) =>
          !e.deleted &&
          e.id !== entry.id &&
          e.service_visit?.concern_ids.includes(id),
      )
    )
      throw new Error("Задача уже закрыта другим визитом");
    const snapshot = previous?.service_visit?.concerns?.find(
      (row) => row.id === id,
    );
    if (snapshot) return snapshot;
    const note = events.find(
      (e) => e.id === id && e.vehicle_id === entry.vehicle_id,
    );
    if (!note?.service_concern || note.deleted)
      throw new Error("Выберите открытую задачу этого автомобиля");
    return { id, description: note.description };
  });
  entry.service_visit = { ...visit, concern_ids, concerns };
}

/** Normalize a detached form draft, preserving the shared exact-money rules. */
export function normalizeEntry(
  entry: Entry,
  car: Vehicle,
  events: Entry[],
  previous?: Entry,
) {
  if (
    !["expense", "fuel", "maintenance", "odometer", "note"].includes(entry.kind)
  )
    throw new Error("Неизвестный тип записи");
  entry.occurred_at = occurrence(entry.occurred_at);
  entry.description = (entry.description ?? "").trim();
  if (entry.kind === "note" && !entry.description)
    throw new Error("Введите текст заметки");
  entry.odometer = optionalReading(entry.odometer);
  if (entry.odometer == null && ["fuel", "odometer"].includes(entry.kind))
    throw new Error("Для этой записи нужен пробег");
  checkMileage(entry, car, events);

  const lat = String(entry.service_latitude ?? "").trim() || null;
  const lon = String(entry.service_longitude ?? "").trim() || null;
  if ((lat == null) !== (lon == null))
    throw new Error("Для точки сервиса укажите и широту, и долготу");
  if (!(Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180))
    throw new Error("Координаты сервиса вне допустимого диапазона");
  entry.service_latitude = lat;
  entry.service_longitude = lon;

  if (entry.items?.length > 100) throw new Error("Не более 100 позиций");
  entry.items = (entry.items || []).map(line);
  if (entry.kind === "fuel") fuel(entry, previous);
  if (entry.kind === "maintenance") entry.category ||= "Плановое ТО";
  if (entry.kind === "expense") entry.category ||= "Прочее";
  if (
    entry.renewal &&
    validDay(entry.renewal.expires_on) < entry.occurred_at.slice(0, 10)
  )
    throw new Error("Срок действия не может закончиться до даты оплаты.");
  serviceVisit(entry, events, previous);
  entry.amount_minor = pendingMoney(entry);
  entry.amount = String(entry.amount_minor / 100);
}
