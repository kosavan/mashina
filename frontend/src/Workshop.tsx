import { useMemo, useState } from "react";
import { Copy, Search } from "lucide-react";
import { Button } from "./components/ui/button";
import { useApp } from "./context";
import { careSummary, type Summary } from "./care";
import { tr } from "./i18n";
import type { Entry, Vehicle } from "./types";
import { dateLabel, distanceShort, distanceUnit, number, today } from "./utils";
import { EventRow } from "./Views";

type Stock = {
  name: string;
  part_number?: string;
  stock: string;
  unit: string;
  shopping: boolean;
  uses: { quantity: string }[];
};

function stockLine(item: Stock) {
  const milli = (n: string) => Math.round(Number(n) * 1000);
  const left =
    (milli(item.stock) -
      item.uses.reduce((sum, row) => sum + milli(row.quantity), 0)) /
    1000;
  return [
    item.name,
    item.part_number,
    tr("В наличии: {0} {1}", [number(left, 3), item.unit]),
    item.shopping ? tr("Купить к обслуживанию") : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function recentWork(summary: Summary, visits: Entry[], query: string) {
  const text = query.trim().toLocaleLowerCase();
  const matches = (value?: string) =>
    !!value && value.toLocaleLowerCase().includes(text);
  const confirmed = new Map<string, string[]>();
  function add(id: string, label: string) {
    const values = confirmed.get(id) ?? [];
    if (!values.includes(label)) values.push(label);
    confirmed.set(id, values);
  }
  for (const s of summary.plans)
    if (matches(s.row.name))
      for (const id of s.row.event_ids) add(id, s.row.name);
  for (const p of summary.parts) {
    const label = [p.row.name, p.row.manufacturer, p.row.number, p.row.slot]
      .filter(Boolean)
      .join(" · ");
    if (matches(label)) add(p.row.event_id, label);
  }
  const last = visits.find((v) => confirmed.has(v.id));
  const mentions = text
    ? visits
        .filter(
          (v) =>
            !confirmed.has(v.id) &&
            [
              v.description,
              v.vendor,
              v.tags,
              ...(v.items ?? []).flatMap((i) => [
                i.name,
                i.brand,
                i.part_number,
              ]),
            ].some(matches),
        )
        .slice(0, 4)
    : [];
  return { last, labels: last ? confirmed.get(last.id) : [], mentions };
}

function next(
  date: string | undefined,
  odo: number | undefined | null,
  unit: string,
) {
  return [date && dateLabel(date), odo != null && number(odo) + " " + unit]
    .filter(Boolean)
    .join(" · ");
}
export function Workshop({
  vehicle,
  visits,
  chosen,
  copy,
}: {
  vehicle: Vehicle;
  visits: Entry[];
  chosen: Entry[];
  copy: (text: string) => Promise<void>;
}) {
  const { state } = useApp();
  const [query, setQuery] = useState("");
  const [prepare, setPrepare] = useState(false);
  const day = today();
  const summary = useMemo(
    () => careSummary(vehicle, state.events, day),
    [vehicle, state.events, day],
  );
  const { last, labels, mentions } = recentWork(summary, visits, query);
  const unit = distanceShort(distanceUnit(state));
  const stock: Stock[] = vehicle.garage_details?.supplies ?? [];
  const reminders = state.reminders.filter(
    (r) =>
      r.vehicle_id === vehicle.id &&
      !r.deleted &&
      r.enabled &&
      !r.completed_at &&
      !r.warranty_id &&
      !r.renewal_schedule,
  );
  const plans = summary.plans.filter((p) => p.last);
  const deadlines = [
    ...plans.map((p) =>
      [
        p.row.name,
        next(
          p.due,
          p.row.km && p.last?.odometer != null
            ? Number(p.last.odometer) + p.row.km
            : undefined,
          unit,
        ),
      ]
        .filter(Boolean)
        .join(" · "),
    ),
    ...reminders.map((r) =>
      [r.title, next(r.due_date, r.due_odometer, unit)]
        .filter(Boolean)
        .join(" · "),
    ),
  ];
  const warranties = summary.warranties.filter((w) => w.active);
  const checklist = [
    [tr("Задачи для СТО"), chosen.map((e) => e.description)],
    [tr("Регламент ТО"), [...new Set(deadlines)]],
    [
      tr("Установленные детали"),
      summary.parts
        .filter((p) => p.installed)
        .map((p) =>
          [p.row.name, p.row.manufacturer, p.row.number]
            .filter(Boolean)
            .join(" · "),
        ),
    ],
    [tr("Склад"), stock.map(stockLine)],
    [
      tr("Гарантии"),
      warranties.map((w) =>
        [
          w.row.name,
          next(
            w.row.until,
            w.km != null ? vehicle.current_odometer + w.km : undefined,
            unit,
          ),
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    ],
  ] as const;
  const sections = checklist.filter(([, rows]) => rows.length);
  const passed =
    last?.odometer != null && vehicle.current_odometer >= last.odometer
      ? vehicle.current_odometer - last.odometer
      : undefined;
  const related = last
    ? warranties.filter((w) => w.row.event_id === last.id)
    : [];
  return (
    <>
      <details className="workshop-reference">
        <summary>{tr("Когда меняли?")}</summary>
        <label className="workshop-search">
          <span>
            <Search size={16} /> {tr("Деталь, работа или артикул")}
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
        </label>
        {last ? (
          <div className="workshop-proof">
            <strong>
              {tr("Последняя замена")} · {labels?.join(", ")}
            </strong>
            {passed != null && (
              <p>
                {tr("С момента замены")} · {number(passed)} {unit}
              </p>
            )}
            {related.map((w) => (
              <p key={w.row.id}>
                {tr("Гарантия")} · {w.row.name} ·{" "}
                {next(
                  w.row.until,
                  w.km != null ? vehicle.current_odometer + w.km : undefined,
                  unit,
                )}
              </p>
            ))}
            <EventRow entry={last} />
          </div>
        ) : (
          <p className="muted">{tr("Нет подтверждённых замен")}</p>
        )}
        {mentions.length > 0 && (
          <div className="workshop-proof">
            <strong>{tr("Упоминания без подтверждения замены")}</strong>
            {mentions.map((e) => (
              <EventRow key={e.id} entry={e} />
            ))}
          </div>
        )}
      </details>
      <details
        className="workshop-reference"
        onToggle={(e) => setPrepare(e.currentTarget.open)}
      >
        <summary>{tr("Подготовиться к визиту")}</summary>
        {prepare &&
          (sections.length ? (
            <>
              {sections.map(([name, rows]) => (
                <section key={name}>
                  <strong>{name}</strong>
                  <ul>
                    {rows.map((row, index) => (
                      <li key={index}>{row}</li>
                    ))}
                  </ul>
                </section>
              ))}
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  void copy(
                    [
                      vehicle.name,
                      ...sections.flatMap(([label, rows]) => [
                        "",
                        label,
                        ...rows.map((row) => "• " + row),
                      ]),
                    ].join("\n"),
                  )
                }
              >
                <Copy size={16} />
                {tr("Скопировать памятку")}
              </Button>
            </>
          ) : (
            <p className="muted">{tr("Пока нет записей")}</p>
          ))}
      </details>
    </>
  );
}
