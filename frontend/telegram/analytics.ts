/** Browser equivalents of backend/domain.py for the isolated Mini App. */
import { ratio, roundRatio } from "../src/calculations";
import type { Entry, State, Vehicle } from "../src/types";
import {
  activeEvents,
  consumptionUnit,
  defaultCurrency,
  distanceUnit,
  today,
  volumeUnit,
} from "../src/utils";
import { validDay } from "./entries";
export { ownership } from "./ownership";

function displayUnits(state: State, params?: URLSearchParams) {
  return {
    distance_unit: params?.get("distance_unit") || distanceUnit(state),
    volume_unit: params?.get("volume_unit") || volumeUnit(state),
    consumption_unit: params?.get("consumption_unit") || consumptionUnit(state),
  };
}
type Units = ReturnType<typeof displayUnits>;

const gallonUS = 3.785411784;
const gallonUK = 4.54609;
const mile = 1.609344;
// Python round(float, 2) uses ties-to-even. Odd eighths are the only
// binary floats exactly halfway between two consecutive hundredths.
const twoPlaces = (n: number) =>
  (n * 8) % 2 === 1 ? Math.round(n * 50) / 50 : Number(n.toFixed(2));

function consumption(volume: number, distance: number, units: Units) {
  if (!volume || !distance) return null;
  const km = units.distance_unit === "mi" ? distance * mile : distance;
  const mi = units.distance_unit === "mi" ? distance : distance / mile;
  const liters =
    volume *
    (units.volume_unit === "gal_us"
      ? gallonUS
      : units.volume_unit === "gal_uk"
        ? gallonUK
        : 1);
  switch (units.consumption_unit) {
    case "l_100mi":
      return twoPlaces((liters * 100) / mi);
    case "mpg_uk":
      return twoPlaces((mi * gallonUK) / liters);
    case "mpg_us":
      return twoPlaces((mi * gallonUS) / liters);
    case "km_l":
      return twoPlaces(km / liters);
    default:
      return twoPlaces((liters * 100) / km);
  }
}

// ratio() accepts up to twelve decimal places. Preserve them across partial fills.
const scale = 10n ** 12n;
const volumeOf = (entry: Entry) => roundRatio(ratio(entry.liters), scale);
const volumeValue = (volume: bigint) => Number(volume) / Number(scale);

function checked(value: number) {
  if (!Number.isSafeInteger(value)) throw new Error("Недопустимая сумма");
  return value;
}

function sum<T>(rows: T[], read: (row: T) => number) {
  return checked(rows.reduce((total, row) => total + read(row), 0));
}

function costPerDistance(minor: number, distance: number | null) {
  return distance ? twoPlaces(minor / 100 / distance) : null;
}

type Fill = Entry & { odometer: number };

// The demo's translated fuel presets must not break a full-tank cycle
// when switching languages. Preserve all custom grade names verbatim.
const grade = (name?: string) => name?.replace(/^AI-(95|100)$/, "АИ-$1");

function fuelCycles(rows: Entry[], units: Units) {
  const fills = rows
    .filter((e): e is Fill => e.kind === "fuel" && e.odometer != null)
    .sort(
      (a, b) =>
        a.occurred_at.localeCompare(b.occurred_at) ||
        a.odometer - b.odometer ||
        a.id.localeCompare(b.id),
    );
  const cycles = [];
  let base: Fill | undefined;
  let volume = 0n;
  let cost = 0;
  for (const e of fills) {
    if (
      e.gap ||
      base?.currency !== e.currency ||
      grade(base?.fuel) !== grade(e.fuel)
    ) {
      base = undefined;
      volume = 0n;
      cost = 0;
    }
    if (base) {
      volume += volumeOf(e);
      cost = checked(cost + e.amount_minor);
      const distance = e.odometer - base.odometer;
      if (e.full && distance > 0) {
        const liters = volumeValue(volume);
        cycles.push({
          vehicle_id: e.vehicle_id,
          currency: e.currency,
          date: e.occurred_at.slice(0, 10),
          occurred_at: e.occurred_at,
          start_odometer: base.odometer,
          end_odometer: e.odometer,
          distance,
          liters,
          consumption: consumption(liters, distance, units),
          cost_minor: cost,
        });
      }
    }
    if (e.full) {
      base = e;
      volume = 0n;
      cost = 0;
    }
  }
  return cycles;
}

function cycleTotals(cycles: ReturnType<typeof fuelCycles>, units: Units) {
  const distance = sum(cycles, (c) => c.distance);
  const liters = cycles.reduce((total, c) => total + c.liters, 0);
  return {
    consumption: consumption(liters, distance, units),
    fuel_cost_per_km: costPerDistance(
      sum(cycles, (c) => c.cost_minor),
      distance,
    ),
  };
}

// A period starts at the latest reading on or before its first day.
// Use every confirmed reading, even if a cost filter hides that entry.
function mileage(vehicle: Vehicle, rows: Entry[], start = "", end = "") {
  const purchase = vehicle.purchase_date || "0001-01-01";
  if (end && end < purchase) return null;
  let baseline = vehicle.purchase_odometer;
  let baselineDate = purchase;
  let maximum = baseline;
  for (const entry of rows) {
    const date = entry.occurred_at.slice(0, 10);
    if (entry.odometer == null || date < purchase || (end && date > end))
      continue;
    maximum = Math.max(maximum, entry.odometer);
    if (start && (date <= start || date === purchase) && date >= baselineDate) {
      baseline =
        date === baselineDate
          ? Math.max(baseline, entry.odometer)
          : entry.odometer;
      baselineDate = date;
    }
  }
  return maximum - baseline;
}

function groupAmounts(rows: Entry[], key: (entry: Entry) => string) {
  const amounts = new Map<string, number>();
  for (const entry of rows) {
    const name = key(entry);
    amounts.set(name, checked((amounts.get(name) || 0) + entry.amount_minor));
  }
  return amounts;
}
const byName = ([a]: [string, number], [b]: [string, number]) =>
  a.localeCompare(b);
const chartPoint = ([name, minor]: [string, number]) => ({
  name,
  amount: minor / 100,
});

export function garageStatistics(state: State) {
  const units = displayUnits(state);
  const vehicles = Object.fromEntries(
    state.vehicles
      .filter((v) => !v.deleted)
      .map((v) => {
        const rows = activeEvents(state, v.id);
        const amounts = groupAmounts(
          rows.filter((e) => e.amount_minor),
          (e) => e.currency,
        );
        if (!amounts.size) amounts.set(defaultCurrency(state, v), 0);
        const distance = mileage(v, rows);
        const expenses = [...amounts]
          .sort(byName)
          .map(([currency, total_minor]) => ({
            currency,
            total_minor,
            cost_per_distance: costPerDistance(total_minor, distance),
          }));
        return [
          v.id,
          {
            expenses,
            consumption: cycleTotals(fuelCycles(rows, units), units)
              .consumption,
          },
        ];
      }),
  );
  return {
    vehicles,
    distance_unit: units.distance_unit,
    consumption_unit: units.consumption_unit,
  };
}

export function analytics(state: State, params: URLSearchParams) {
  const vehicleId = params.get("vehicle_id");
  const category = params.get("category");
  const kind = params.get("kind");
  const start = params.get("start") || "";
  const end = params.get("end") || "";
  if (start) validDay(start);
  if (end) validDay(end);
  if (start && end && start > end)
    throw new Error("Начало периода позже конца");
  const inPeriod = (date: string) =>
    (!start || date >= start) && (!end || date <= end);
  const currency = (params.get("currency") || defaultCurrency(state))
    .trim()
    .toUpperCase();
  const units = displayUnits(state, params);
  const vehicles = state.vehicles.filter(
    (v) => !v.deleted && (!vehicleId || v.id === vehicleId),
  );
  // Keep the original order for same-time fuel prices across different cars.
  const histories = new Map(vehicles.map((v) => [v.id, new Array<Entry>()]));
  const selected: Entry[] = [];
  for (const e of activeEvents(state)) {
    const history = histories.get(e.vehicle_id);
    if (!history) continue;
    history.push(e);
    if (
      inPeriod(e.occurred_at.slice(0, 10)) &&
      (!category || e.category === category) &&
      (!kind || e.kind === kind) &&
      e.currency === currency
    )
      selected.push(e);
  }
  const observed = (cutoff: string) => {
    let distance = 0;
    for (const vehicle of vehicles) {
      const reading = mileage(
        vehicle,
        histories.get(vehicle.id)!,
        start,
        cutoff,
      );
      if (reading == null) return null;
      distance += reading;
    }
    return distance || null;
  };
  const distance = observed(end);
  const total = sum(selected, (e) => e.amount_minor);
  const months = [
    ...groupAmounts(selected, (e) => e.occurred_at.slice(0, 7)),
  ].sort(byName);
  const cars = groupAmounts(selected, (e) => e.vehicle_id);
  const owned = vehicles.filter((v) => v.currency === currency);
  const purchases = sum(owned, (v) => v.purchase_minor || 0);
  const sales = sum(owned, (v) => v.sale_minor || 0);

  // Determine complete cycles before applying the date filter, as in the full app.
  const cycles = [...histories.values()]
    .flatMap((rows) => fuelCycles(rows, units))
    .filter((c) => c.currency === currency && inPeriod(c.date))
    .sort(
      (a, b) =>
        a.occurred_at.localeCompare(b.occurred_at) ||
        a.end_odometer - b.end_odometer,
    );
  const fuel = selected
    .filter((e) => e.kind === "fuel")
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  const fuelTotal = sum(fuel, (e) => e.amount_minor);
  const liters = volumeValue(
    fuel.reduce((total, e) => total + volumeOf(e), 0n),
  );

  const first =
    start ||
    selected.map((e) => e.occurred_at.slice(0, 10)).sort()[0] ||
    today();
  const span = Math.max(
    1,
    (Date.parse(end || today()) - Date.parse(first)) / 86400000 + 1,
  );
  // 365.25 days per year / 12 months. Round only once, in minor units.
  const average = (periods: bigint) =>
    checked(
      Number(
        roundRatio([BigInt(total) * 1461n, 4n * BigInt(span) * periods], 1n),
      ),
    );
  let accumulated = 0;
  return {
    currency,
    ...units,
    total_minor: total,
    fuel_minor: fuelTotal,
    maintenance_minor: sum(
      selected.filter(
        (e) => e.kind === "maintenance" || e.category === "Ремонт",
      ),
      (e) => e.amount_minor,
    ),
    mileage: distance,
    cost_per_km: costPerDistance(total, distance),
    average_month_minor: average(12n),
    average_year_minor: average(1n),
    average_liter_price: liters ? twoPlaces(fuelTotal / 100 / liters) : null,
    ...cycleTotals(cycles, units),
    purchase_minor: purchases,
    sale_minor: sales,
    ownership_minor: checked(total + (purchases - sales)),
    months: months.map(chartPoint),
    categories: [...groupAmounts(selected, (e) => e.category || "Прочее")]
      .filter(([, n]) => n)
      .sort((a, b) => b[1] - a[1])
      .map(chartPoint),
    years: [...groupAmounts(selected, (e) => e.occurred_at.slice(0, 4))]
      .sort(byName)
      .map(chartPoint),
    cars: vehicles.map((v) => ({
      name: v.name,
      amount: (cars.get(v.id) || 0) / 100,
    })),
    cost_trend: months.map(([name, minor]) => {
      accumulated += minor;
      const km = observed(name + "-31");
      return {
        name,
        cost: km
          ? Number(roundRatio([BigInt(accumulated), BigInt(km)], 1n)) / 100
          : null,
      };
    }),
    cycles,
    fuel_prices: fuel.map((e) => ({
      date: e.occurred_at.slice(0, 10),
      price: Number(e.price),
    })),
    missing_reason: distance
      ? ""
      : "Недостаточно подтверждённых показаний пробега на границах периода",
  };
}
