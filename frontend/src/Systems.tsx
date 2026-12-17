import { useState } from "react";
import { tr } from "./i18n";
import type { Entry } from "./types";
import { EventRow } from "./Views";
import "./systems.css";

const systems = [
  [
    "Двигатель",
    50,
    20,
    /мотор|двигател|грм|свеч|engine|motor|timing|spark|moteur|发动机|इंजन|محرك/i,
    ["engine_oil", "timing", "spark_plugs"],
  ],
  [
    "Электрика",
    75,
    26,
    /электр|аккум|батаре|генератор|battery|batterie|batería|electric|电池|बैटरी|بطارية/i,
    [],
  ],
  [
    "Тормоза",
    23,
    31,
    /тормоз|колодк|brake|brems|freno|frein|刹车|ब्रेक|فرامل/i,
    ["brakes"],
  ],
  [
    "Коробка передач",
    50,
    45,
    /коробк|акпп|мкпп|вариатор|gearbox|transmission|getriebe|caja de cambios|变速|गियर|ناقل/i,
    ["gearbox"],
  ],
  [
    "Подвеска",
    54,
    73,
    /подвеск|амортиз|рычаг|сайлентблок|suspens|shock absorber|fahrwerk|悬架|सस्पेंशन|تعليق/i,
    [],
  ],
  [
    "Шины",
    78,
    80,
    /шин[аыоуе]|покрыш|резин|кол[её]с|tyre|tire|reifen|neumático|pneu|轮胎|टायर|إطار/i,
    [],
  ],
] as const;
export function systemHistory(events: Entry[], index: number) {
  const [, , , pattern, groups] = systems[index];
  return events
    .filter(
      (e) =>
        !e.deleted &&
        ["maintenance", "expense", "note"].includes(e.kind) &&
        (groups.some((g) => e.maintenance_groups?.includes(g)) ||
          pattern.test(
            [
              e.description,
              e.category,
              ...(e.items || []).map((item) => item.name),
            ].join(" "),
          )),
    )
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
}
export default function Systems({ events }: { events: Entry[] }) {
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(5);
  const rows = open ? systemHistory(events, active) : [];
  function select(i: number) {
    setActive(i);
    setLimit(5);
  }
  return (
    <details
      className="panel systems"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>{tr("Узлы автомобиля")}</summary>
      {open && (
        <>
          <div className="system-grid">
            <div className="system-map">
              <svg
                viewBox="0 0 240 380"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  fill="currentColor"
                  fillOpacity=".06"
                  d="M37 68Q39 20 73 15Q120 7 167 15Q201 20 203 68L208 310Q210 355 179 362Q120 373 61 362Q30 355 32 310Z"
                />
                <path
                  opacity=".5"
                  d="M51 47Q120 25 189 47L178 110Q120 91 62 110ZM59 118Q120 97 181 118L168 159H72ZM73 171H167V267H73ZM66 278H174L187 324Q120 346 53 324ZM120 180V257M55 92H185M55 292H185"
                />
                {[42, 173].flatMap((x) =>
                  [73, 270].map((y) => (
                    <rect
                      key={x + y}
                      x={x}
                      y={y}
                      rx="8"
                      width="25"
                      height="55"
                      fill="currentColor"
                      fillOpacity=".25"
                    />
                  )),
                )}
                <path
                  strokeWidth="5"
                  d="M68 285L93 269L120 286L147 269L172 285M87 72H153M120 85V151"
                />
              </svg>
              {systems.map(([name, x, y], i) => (
                <button
                  type="button"
                  key={name}
                  style={{ left: x + "%", top: y + "%" }}
                  aria-label={tr(name)}
                  aria-pressed={i === active}
                  onClick={() => select(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <div>
              {systems.map(([name], i) => (
                <button
                  type="button"
                  className="system-choice"
                  key={name}
                  aria-pressed={i === active}
                  onClick={() => select(i)}
                >
                  {i + 1} · {tr(name)}
                </button>
              ))}
            </div>
          </div>
          <h3>
            {tr(systems[active][0])} · {rows.length}
          </h3>
          <p className="muted">
            {tr("По отметкам и ключевым словам в истории")}
          </p>
          {rows.slice(0, limit).map((entry) => (
            <EventRow key={entry.id} entry={entry} />
          ))}
          {rows.length > limit && (
            <button className="text-link" onClick={() => setLimit(limit + 10)}>
              {tr("Показать ещё")}
            </button>
          )}
        </>
      )}
    </details>
  );
}
