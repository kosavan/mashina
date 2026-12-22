import { estimatedCost } from "../src/calculations";
import type { RecordBase, TireInterval } from "../src/types";
import { today } from "../src/utils";
import { integer, optionalReading, validDay } from "./entries";

export function normalizeDamage(row: RecordBase, previous?: RecordBase) {
  const day = today();
  if (
    validDay(row.discovered_on) > day ||
    (row.repaired_on && validDay(row.repaired_on) > day)
  )
    throw new Error("Дата повреждения или ремонта не может быть в будущем");
  if (row.repaired_on && row.repaired_on < row.discovered_on)
    throw new Error("Ремонт не может быть раньше обнаружения повреждения");
  row.odometer = optionalReading(row.odometer);
  if ("estimate" in row) {
    row.estimate_minor = estimatedCost(row.estimate);
    delete row.estimate;
  }
  row.photos ??= [];
  row.status_history = [...(previous?.status_history ?? [])];
  if (row.status !== previous?.status)
    row.status_history.push({
      status: row.status,
      changed_at: new Date().toISOString(),
      repaired_on: row.repaired_on,
    });
}

type Measurement = {
  id: string;
  measured_at: string;
  depth_mm?: string;
  depth_tenths: number;
  notes: string;
};

export function normalizeTires(row: RecordBase) {
  const day = today();
  const code = row.manufacture_code;
  if (
    code &&
    (!/^\d{4}$/.test(code) ||
      Number(code.slice(0, 2)) < 1 ||
      Number(code.slice(0, 2)) > 53)
  )
    throw new Error("DOT: четыре цифры — неделя 01–53 и год, например 3421");
  if (code && Number(code.slice(2)) + 2000 > Number(day.slice(0, 4)))
    throw new Error("DOT не может быть в будущем");
  if ("tread_threshold_mm" in row) {
    row.tread_threshold_tenths =
      row.tread_threshold_mm === ""
        ? null
        : integer(Number(row.tread_threshold_mm) * 10, 200);
    if (row.tread_threshold_tenths === 0)
      throw new Error("Порог должен быть больше нуля");
    delete row.tread_threshold_mm;
  }
  row.tread_measurements = (row.tread_measurements || []).map(
    ({ depth_mm, ...m }: Measurement) => {
      if (validDay(m.measured_at) > day)
        throw new Error("Дата замера не может быть в будущем");
      return {
        ...m,
        depth_tenths:
          depth_mm == null
            ? m.depth_tenths
            : integer(Number(depth_mm) * 10, 300),
      };
    },
  );
  let date = "",
    distance = 0,
    total = 0;
  row.intervals = (row.intervals || []).map(
    (interval: TireInterval, i: number) => {
      const mounted_at = validDay(interval.mounted_at);
      const mounted_km = integer(interval.mounted_km);
      const removed_at = interval.removed_at
        ? validDay(interval.removed_at)
        : "";
      const removed_km = optionalReading(interval.removed_km);
      if (mounted_at < date || mounted_at > day || mounted_km < distance)
        throw new Error("Интервалы шин нарушают хронологию");
      if (Boolean(removed_at) !== (removed_km != null))
        throw new Error("Для снятия укажите дату и пробег");
      if (removed_km != null) {
        if (
          removed_at < mounted_at ||
          removed_at > day ||
          removed_km < mounted_km
        )
          throw new Error("Снятие должно быть после установки");
        total += removed_km - mounted_km;
        date = removed_at;
        distance = removed_km;
      } else if (i !== row.intervals.length - 1) {
        throw new Error("Сначала закройте предыдущий интервал");
      }
      return { mounted_at, mounted_km, removed_at, removed_km };
    },
  );
  row.confirmed_km = total;
}
