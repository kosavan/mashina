import { useApp } from "./context";
import { tr } from "./i18n";
import type { Entry, Vehicle, Reminder, Mutation, State } from "./types";
import {
  money,
  number,
  distanceUnit,
  distanceShort,
  activeEvents,
  dateLabel,
} from "./utils";
import { roundRatio, ratio } from "./calculations";

export function urgency(a: Reminder, b: Reminder) {
  const score = (r: Reminder) =>
    r.status === "overdue"
      ? 0
      : r.status === "soon"
        ? 1
        : r.status === "normal"
          ? 2
          : 3;
  const near = (r: Reminder) =>
    Math.min(
      (r.remaining_days ?? Infinity) / 30,
      (r.remaining_km ?? Infinity) / 1000,
    );
  return (
    score(a) - score(b) ||
    near(a) - near(b) ||
    (a.due_date || "9999").localeCompare(b.due_date || "9999")
  );
}

export function observedDistance(v: Vehicle, rows: Entry[]) {
  if (v.purchase_odometer_known !== false)
    return Math.max(0, v.current_odometer - v.purchase_odometer);
  const sorted = rows
    .filter((e) => !e.deleted && e.vehicle_id === v.id && e.odometer != null)
    .sort(
      (a, b) =>
        a.occurred_at.localeCompare(b.occurred_at) ||
        Number(a.odometer) - Number(b.odometer),
    );
  if (
    sorted.length < 2 ||
    rows.some(
      (e) =>
        !e.deleted &&
        e.vehicle_id === v.id &&
        e.amount_minor &&
        e.occurred_at.slice(0, 10) < sorted[0].occurred_at.slice(0, 10),
    )
  )
    return null;
  const n = v.current_odometer - Number(sorted[0].odometer);
  return n > 0 ? n : null;
}

export function ConflictValues({
  state,
  operation,
}: {
  state: State;
  operation: Mutation;
}) {
  const event = state.events.find((e) => e.id === operation.id);
  const row = event?.serverValues ?? (!event?.pending ? event : null);
  if (!row) return null;
  const fields = [
    ["amount", tr("Сумма")],
    ["occurred_at", tr("Дата")],
    ["odometer", tr("Пробег")],
    ["price", tr("Цена")],
  ];
  const changed = fields.filter(
    ([k]) =>
      k in operation.data &&
      String(operation.data[k] ?? "") !== String(row[k] ?? ""),
  );
  if (!changed.length) return null;
  const format = (k: string, r: Record<string, unknown>) =>
    String(r[k] ?? "—") +
    " " +
    (k === "odometer"
      ? distanceShort(distanceUnit(state))
      : k === "price" || k === "amount"
        ? r.currency || row.currency
        : "");
  return (
    <div className="conflict-values">
      <b>
        {tr("На сервере")} / {tr("На устройстве")}
      </b>
      {changed.map(([k, label]) => (
        <p key={k}>
          {label} · {format(k, row)} / {format(k, operation.data)}
        </p>
      ))}
    </div>
  );
}

export function ChargeHistory({ vehicleId }: { vehicleId: string }) {
  const { state, open } = useApp();
  const rows = activeEvents(state, vehicleId).filter(
    (e) => e.kind === "fuel" || e.charge_kwh,
  );
  const charges = rows
    .filter((e) => e.charge_kwh)
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  if (!charges.length) return null;
  const car = state.vehicles.find((v) => v.id === vehicleId);
  const km = car ? observedDistance(car, state.events) : null;
  let milli = 0n;
  for (const e of charges) {
    try {
      milli += roundRatio(ratio(e.charge_kwh), 1000n);
    } catch {
      /* Pending invalid data is flagged by the sync queue. */
    }
  }
  const currencies = [...new Set(rows.map((e) => e.currency))];
  return (
    <details className="panel energy-summary" open>
      <summary>
        {tr("Зарядки")} · {number(Number(milli) / 1000, 3)} {tr("кВт·ч")}
      </summary>
      {currencies.map((code) => {
        const forCode = rows.filter((e) => e.currency === code);
        const total = forCode.reduce((s, e) => s + BigInt(e.amount_minor), 0n);
        const charge = forCode
          .filter((e) => e.charge_kwh)
          .reduce((s, e) => s + BigInt(e.amount_minor), 0n);
        return (
          <div key={code}>
            <strong>
              {tr("Электричество")} · {money(Number(charge), code)}
            </strong>
            <p>
              {tr("Топливо и зарядки")} · {money(Number(total), code)}
              {km &&
              currencies.length === 1 &&
              car &&
              (car.purchase_odometer_known !== false ||
                !rows.some((e) => e.odometer == null))
                ? " · " +
                  money(Number(roundRatio([total, BigInt(km)], 1n)), code) +
                  "/" +
                  distanceShort(distanceUnit(state))
                : ""}
            </p>
          </div>
        );
      })}
      {charges.map((e) => (
        <button
          type="button"
          className="energy-item"
          key={e.id}
          disabled={e.can_edit === false}
          onClick={() => open("expense", e)}
        >
          <span>
            {dateLabel(e.occurred_at.slice(0, 10))} ·{" "}
            {state.vehicles.find((v) => v.id === e.vehicle_id)?.name}{" "}
            {e.station}
          </span>
          <b>
            {number(Number(e.charge_kwh), 3)} {tr("кВт·ч")} ·{" "}
            {money(e.amount_minor, e.currency)}
            {Number(e.charge_kwh) > 0 && (
              <small>
                {" "}
                ·{" "}
                {money(
                  Number(
                    roundRatio(
                      [
                        BigInt(e.amount_minor) * 1000n,
                        roundRatio(ratio(e.charge_kwh), 1000n),
                      ],
                      1n,
                    ),
                  ),
                  e.currency,
                )}
                /{tr("кВт·ч")}
              </small>
            )}
          </b>
        </button>
      ))}
    </details>
  );
}
