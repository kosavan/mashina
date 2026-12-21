import { useState } from "react";
import { ChevronDown, Settings2 } from "lucide-react";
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

function Chassis({ active }: { active: number }) {
  const tone = (index: number) =>
    active === index ? "var(--signal)" : "currentColor";
  return (
    <svg
      viewBox="0 0 240 380"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path
        fill="currentColor"
        fillOpacity=".06"
        d="M37 68Q39 20 73 15Q120 7 167 15Q201 20 203 68L208 310Q210 355 179 362Q120 373 61 362Q30 355 32 310Z"
      />
      <path
        opacity=".6"
        d="M49 47Q120 24 191 47M45 333Q120 354 195 333M44 121L45 266L69 236V161ZM196 121L195 266L171 236V161ZM51 111Q120 94 189 111L169 153Q120 144 71 153ZM69 245Q120 255 171 245L182 271H58ZM36 124L23 129Q15 135 36 137M204 124L217 129Q225 135 204 137"
      />
      <path
        d="M57 33L77 25L86 29M183 33L163 25L154 29M56 344L78 350M184 344L162 350"
        stroke="var(--jade)"
        strokeWidth="3"
      />
      <path
        d="M116 174V286H124V174M83 112V262M157 112V262M79 110H161M85 239H155"
        opacity=".8"
      />
      <g stroke={tone(0)}>
        <rect
          x="83"
          y="51"
          width="74"
          height="48"
          rx="8"
          fill={tone(0)}
          fillOpacity=".16"
        />
        <path d="M77 62H83M77 83H83M157 62H163M157 83H163M91 46H149M89 58H151M89 92H151M91 64V86M99 64V86M141 64V86M149 64V86" />
      </g>
      <g stroke={tone(1)}>
        <path d="M157 74H179V95M169 112H159V178" strokeDasharray="3 4" />
        <rect
          x="164"
          y="84"
          width="33"
          height="30"
          rx="3"
          fill={tone(1)}
          fillOpacity=".14"
        />
        <path d="M169 90H176M172.5 87V93M185 90H192" />
      </g>
      <g stroke={tone(3)}>
        <path
          d="M105 99H135V120L145 140V172L128 192H112L95 172V140L105 120Z"
          fill={tone(3)}
          fillOpacity=".14"
        />
        <path d="M111 107V120L101 140V169M129 107V120L139 140V169M109 133H131M104 141H136M104 149H136" />
      </g>
      <g stroke={tone(4)}>
        <path
          strokeWidth="4"
          d="M55 289L89 267L120 286L151 267L185 289M55 303L89 315L120 290L151 315L185 303"
        />
        <path
          strokeWidth="2"
          d="M65 296H175M70 97H170M71 128L97 118M169 128L143 118"
        />
      </g>
      {[42, 173].flatMap((x) =>
        [73, 270].map((y) => (
          <g key={x + y} transform={`translate(${x} ${y})`}>
            <rect
              rx="7"
              width="25"
              height="55"
              fill="var(--panel)"
              stroke={tone(5)}
              strokeWidth="2"
            />
            <path
              d="M6 4V51M12 4V51M18 4V51"
              strokeDasharray="5 3"
              stroke={tone(5)}
            />
            <rect
              x={x === 42 ? 27 : -7}
              y="14"
              width="5"
              height="27"
              rx="2.5"
              fill={tone(2)}
              stroke={tone(2)}
            />
          </g>
        )),
      )}
    </svg>
  );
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
      <summary>
        <Settings2 size={20} aria-hidden="true" />
        {tr("Узлы автомобиля")}
        <ChevronDown size={18} aria-hidden="true" />
      </summary>
      {open && (
        <>
          <div className="system-grid">
            <div className="system-map">
              <Chassis active={active} />
              {systems.map(([name, x, y], i) => (
                <button
                  type="button"
                  key={name}
                  style={{ left: x + "%", top: y + "%" }}
                  aria-label={tr(name)}
                  aria-pressed={i === active}
                  onClick={() => select(i)}
                >
                  <span>{i + 1}</span>
                </button>
              ))}
            </div>
            <div className="system-choices">
              {systems.map(([name], i) => (
                <button
                  type="button"
                  className="system-choice"
                  key={name}
                  aria-pressed={i === active}
                  onClick={() => select(i)}
                >
                  <span>{i + 1}</span> {tr(name)}
                </button>
              ))}
            </div>
          </div>
          <h3 aria-live="polite">
            {tr(systems[active][0])} <span>{rows.length}</span>
          </h3>
          <p className="muted">
            {tr("По отметкам и ключевым словам в истории")}
          </p>
          {!rows.length && (
            <p className="system-empty">{tr("Пока нет записей")}</p>
          )}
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
