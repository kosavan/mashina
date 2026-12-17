import { useState, useRef, useEffect } from "react";
import { tr } from "./i18n";
import { money } from "./utils";
import "./highlights.css";
import { Scenarios } from "./Scenarios";
import { vehicleImage } from "./utils";
import { useApp } from "./context";

export function dailyAverage(total: number, days: number) {
  if (
    !Number.isSafeInteger(total) ||
    total < 0 ||
    !Number.isSafeInteger(days) ||
    days < 1
  )
    return null;
  return Number((BigInt(total) * 2n + BigInt(days)) / (2n * BigInt(days)));
}
type Props = {
  start: string;
  end: string;
  total: number;
  annual: number;
  car: string;
  mileage: number | null;
  maintenance: number;
  currency: string;
  distance: string;
  consumption: string;
};
function Card({
  dates,
  rows,
  photo,
}: {
  dates: string;
  rows: string[][];
  photo: string;
}) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const fill = ctx.createLinearGradient(0, 0, 720, 900);
    fill.addColorStop(0, "#263e3a");
    fill.addColorStop(1, "#101918");
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 720, 900);
    ctx.strokeStyle = "#b9ef7930";
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.arc(670, 50, 100 + i * 13, 0, Math.PI * 2);
      ctx.stroke();
    }
    function line(text: string, y: number, size: number, color: string) {
      if (!ctx) return;
      ctx.fillStyle = color;
      ctx.font = "700 " + size + "px Manrope, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(text, 54, y, 612);
    }
    line("M A S H I N A", 80, 25, "#baf27b");
    line(tr("Итоги"), 205, 76, "#ffffff");
    line(dates, 263, 31, "#dbebe4");
    rows.forEach(([label, value], i) => {
      line(label, 410 + i * 165, 29, "#c0d3ca");
      line(value, 485 + i * 165, 60, i === 0 ? "#baf27b" : "#ffffff");
    });
    if (!photo) return;
    const img = new Image();
    img.onload = () => {
      const scale = Math.max(720 / img.width, 370 / img.height);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 900, 720, 370);
      ctx.clip();
      ctx.drawImage(
        img,
        (720 - img.width * scale) / 2,
        900 + (370 - img.height * scale) / 2,
        img.width * scale,
        img.height * scale,
      );
      ctx.restore();
    };
    img.onerror = () => setFailed(true);
    img.src = photo;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [dates, rows, photo]);
  return (
    <>
      <canvas
        width={720}
        height={photo ? 1270 : 900}
        ref={ref}
        role="img"
        aria-label={[dates, ...rows.flat()].join(" ")}
      />
      {failed && (
        <p role="alert">
          {tr("Предпросмотр этого формата не поддерживается.")}
        </p>
      )}
      {typeof navigator.share === "function" && (
        <button
          className="text-link"
          onClick={() =>
            ref.current?.toBlob(async (blob) => {
              if (!blob) return;
              const files = [
                new File([blob], "MASHINA.png", { type: "image/png" }),
              ];
              try {
                await navigator.share({ files });
              } catch (e) {
                if ((e as Error).name !== "AbortError") setFailed(true);
              }
            })
          }
        >
          {tr("Поделиться")}
        </button>
      )}
      <button
        className="text-link"
        onClick={() => {
          const a = document.createElement("a");
          a.href = ref.current!.toDataURL();
          a.download = "MASHINA-" + dates.slice(0, 10) + ".png";
          a.click();
        }}
      >
        {tr("Скачать {0}", ["PNG"])}
      </button>
    </>
  );
}
export function Highlights({
  start,
  end,
  total,
  annual,
  car,
  mileage,
  maintenance,
  currency,
  distance,
  consumption,
}: Props) {
  const { state } = useApp();
  const vehicle = state.vehicles.find((v) => v.id === car);
  const photo = vehicle ? vehicleImage(vehicle, true) : "";
  const [include, setInclude] = useState(false);
  const [scenario, setScenario] = useState(false);
  const [show, setShow] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
  const daily = dailyAverage(total, days);
  if (daily === null) return null;
  const records = expanded
    ? state.events.filter(
        (e) =>
          !e.deleted &&
          (!car || e.vehicle_id === car) &&
          e.currency === currency &&
          e.occurred_at.slice(0, 10) >= start &&
          e.occurred_at.slice(0, 10) <= end,
      )
    : [];
  const rows = [
    [tr("Пробег за период"), distance],
    [tr("Средний расход"), consumption],
    [tr("Расходы за период"), show ? money(total, currency) : ""],
  ].filter((row) => row[1]);
  if (rows.length < 3 && records.length)
    rows.push([tr("Операции"), String(records.length)]);
  if (rows.length < 3 && records.some((e) => e.kind === "fuel"))
    rows.push([
      tr("Заправки"),
      String(records.filter((e) => e.kind === "fuel").length),
    ]);
  return (
    <details
      className="panel highlights"
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {tr("Итоги")} · {start} – {end}
      </summary>
      {expanded && (
        <div>
          <p>
            {tr("В день в среднем")} · <strong>{money(daily, currency)}</strong>
          </p>
          {days >= 30 && (
            <p>
              {tr("Прогноз")} · {tr("На 12 месяцев при том же темпе расходов")}{" "}
              ≈ <strong>{money(annual, currency)}</strong>
            </p>
          )}
          <details onToggle={(e) => setScenario(e.currentTarget.open)}>
            <summary>{tr("Сценарии расходов")}</summary>
            {scenario && (
              <Scenarios
                {...{
                  car,
                  start,
                  end,
                  total,
                  mileage,
                  currency,
                  maintenance,
                  days,
                }}
              />
            )}
          </details>
          {photo && (
            <label>
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => setInclude(e.target.checked)}
              />
              {tr("Добавить фото автомобиля")}
            </label>
          )}
          <label>
            <input
              type="checkbox"
              checked={show}
              onChange={(e) => setShow(e.target.checked)}
            />{" "}
            {tr("Показать суммы")}
          </label>
          {rows.length > 0 && (
            <Card
              key={String(include) + String(show)}
              dates={start + " – " + end}
              rows={rows}
              photo={include ? photo : ""}
            />
          )}
        </div>
      )}
    </details>
  );
}
