import { useState } from "react";
import { ratio, roundRatio } from "./calculations";
import { tr } from "./i18n";
import { money, distanceShort, distanceUnit } from "./utils";
import { useApp } from "./context";
import type { Entry } from "./types";

export function costProjection(rate: string, price: string, km: string) {
  try {
    const [a, b] = ratio(rate),
      [p, q] = ratio(price),
      [x, y] = ratio(km);
    if (a <= 0n || p <= 0n || x <= 0n) return null;
    const result = Number(roundRatio([a * p * x, b * q * y], 1n));
    return Number.isSafeInteger(result) ? result : null;
  } catch {
    return null;
  }
}
export function partPrices(entries: Entry[]) {
  const parts = new Map<string, { date: string; price: string }[]>();
  for (const e of entries) {
    if (e.deleted || !["maintenance", "expense"].includes(e.kind)) continue;
    for (const item of e.items || []) {
      const key = item.part_number?.trim().toUpperCase();
      if (!key || !item.unit_price) continue;
      const name = [key, item.brand, item.unit].filter(Boolean).join(" · ");
      const list = parts.get(name) || [];
      list.push({ date: e.occurred_at, price: item.unit_price });
      parts.set(name, list);
    }
  }
  return [...parts]
    .filter(([, list]) => list.length > 1)
    .map(([name, list]) => ({
      name,
      list: list.sort((a, b) => a.date.localeCompare(b.date)),
    }));
}
export function Scenarios({
  car,
  start,
  end,
  total,
  mileage,
  currency,
  maintenance,
  days,
}: {
  car: string;
  start: string;
  end: string;
  total: number;
  mileage: number | null;
  currency: string;
  maintenance: number;
  days: number;
}) {
  const { state } = useApp();
  const [loss, setLoss] = useState("");
  const [km, setKm] = useState("");
  const [rates, setRates] = useState([
    ["", ""],
    ["", ""],
    ["", ""],
    ["", ""],
  ]);
  const [limit, setLimit] = useState(6);
  const comparison = rates.map(([rate, price]) =>
    costProjection(rate, price, km),
  );
  const unit = distanceUnit(state);
  const prices = partPrices(
    state.events.filter(
      (e) =>
        (!car || e.vehicle_id === car) &&
        e.currency === currency &&
        e.occurred_at.slice(0, 10) >= start &&
        e.occurred_at.slice(0, 10) <= end,
    ),
  );
  let perUnit = null;
  if (
    mileage &&
    /^\d{1,12}([.,]\d{1,2})?$/.test(loss) &&
    Number.isSafeInteger(total)
  ) {
    const [n, d] = ratio(loss);
    const [x, y] = ratio(mileage);
    const value = Number(
      roundRatio([(BigInt(total) * d + n * 100n) * y, d * x], 1n),
    );
    if (Number.isSafeInteger(value)) perUnit = value;
  }
  return (
    <>
      {days >= 30 && maintenance > 0 && Number.isSafeInteger(maintenance) && (
        <p>
          {tr("В месяц на обслуживание по истории")} ≈{" "}
          <strong>
            {money(
              Number(
                roundRatio(
                  [BigInt(maintenance) * 36525n, BigInt(days) * 1200n],
                  1n,
                ),
              ),
              currency,
            )}
          </strong>
        </p>
      )}
      {mileage != null && mileage > 0 && (
        <label>
          {tr("Потеря стоимости за период")} · {currency}
          <input
            inputMode="decimal"
            maxLength={15}
            value={loss}
            placeholder="0"
            onChange={(e) => setLoss(e.target.value)}
          />
          <output>
            {perUnit !== null
              ? money(perUnit, currency) + " / " + distanceShort(unit)
              : "—"}
          </output>
        </label>
      )}
      <label>
        {tr("Пробег")} · {distanceShort("km")} / {tr("Год")}
        <input
          value={km}
          inputMode="numeric"
          placeholder="15 000"
          maxLength={9}
          onChange={(e) => setKm(e.target.value)}
        />
      </label>
      <div className="energy-grid">
        {[
          tr("Бензин"),
          tr("Дизель"),
          tr("Сжиженный газ"),
          tr("Электричество"),
        ].map((name, i) => (
          <fieldset key={name}>
            <legend>{name}</legend>
            {rates[i].map((value, j) => (
              <label key={j}>
                {j
                  ? tr("Цена за единицу") + " · " + currency
                  : i === 3
                    ? tr("кВт⋅ч / 100 км")
                    : tr("л / 100 км")}
                <input
                  value={value}
                  inputMode="decimal"
                  maxLength={12}
                  onChange={(e) =>
                    setRates(
                      rates.map((row, k) =>
                        i === k
                          ? row.map((v, l) => (j === l ? e.target.value : v))
                          : row,
                      ),
                    )
                  }
                />
              </label>
            ))}
            <output>
              {comparison[i] === null ? "—" : money(comparison[i], currency)}
            </output>
          </fieldset>
        ))}
      </div>
      {comparison.filter((v) => v !== null).length >= 2 && (
        <p>
          {tr("Разница за год при одинаковом пробеге")} ·{" "}
          {money(
            Math.max(...comparison.filter((v) => v !== null)) -
              Math.min(...comparison.filter((v) => v !== null)),
            currency,
          )}
        </p>
      )}
      {prices.length > 0 && (
        <>
          <h3>{tr("Цены запчастей по артикулам")}</h3>
          {prices.slice(0, limit).map(({ name, list }) => (
            <p key={name}>
              {name} · {list[0].date.slice(0, 10)} — {list[0].price} →{" "}
              {list.at(-1)?.date.slice(0, 10)} — {list.at(-1)?.price} {currency}
            </p>
          ))}
          {prices.length > limit && (
            <button className="text-link" onClick={() => setLimit(limit + 10)}>
              {tr("Показать ещё")}
            </button>
          )}
        </>
      )}
    </>
  );
}
