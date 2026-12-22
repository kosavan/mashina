import { lazy, Suspense, useState } from "react";
import {
  ChevronRight,
  ClipboardList,
  Copy,
  Droplets,
  Settings2,
  ShieldCheck,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import { Sheet } from "./components/ui/dialog";
import { Button } from "./components/ui/button";
import { tr } from "./i18n";
import { useApp } from "./context";
import { careSummary, type Group, type Row, type Fault } from "./care";
import {
  dateLabel,
  distanceShort,
  distanceUnit,
  fileURL,
  money,
  number,
  today,
} from "./utils";
import type { Entry, Vehicle } from "./types";
import "./care.css";
const Editor = lazy(() =>
  import("./CareEditor").then((m) => ({ default: m.CareEditor })),
);
const Chart = lazy(() => import("./FluidChart"));
const label = (s: string) => dateLabel(s + "T12:00:00");
export function CarePanel({
  car,
  events,
  compact = false,
}: {
  car: Vehicle;
  events: Entry[];
  compact?: boolean;
}) {
  const { save, state, notify, open } = useApp();
  const [group, select] = useState<Group>();
  const [editing, edit] = useState<Row | true>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [limit, more] = useState(20);
  const summary = careSummary(car, events, today());
  const { care, plans, estimates, nearest, faults, parts, warranties, fluids } =
    summary;
  const unit = distanceShort(distanceUnit(state));
  const editable = car.can_edit !== false;
  const counts = {
    overdue: plans.filter((p) => p.state === "overdue").length,
    soon: plans.filter((p) => ["soon", "due"].includes(p.state)).length,
    open: faults.filter((f) => !f.fixed).length,
    active: warranties.filter((w) => w.active).length,
  };
  const titles = {
    schedules: tr("Регламент ТО"),
    specs: tr("Технический паспорт"),
    parts: tr("Установленные детали"),
    warranties: tr("Гарантии"),
    faults: tr("Неисправности"),
    fluids: tr("Доливки"),
  };
  const icons = {
    schedules: Wrench,
    specs: ClipboardList,
    parts: Settings2,
    warranties: ShieldCheck,
    faults: TriangleAlert,
    fluids: Droplets,
  };
  const alerts = warranties.filter((w) => w.soon).length;
  const changes = fluids.filter((f) => f.alert).length;
  function go(key?: Group) {
    select(key);
    more(20);
    edit(undefined);
    setError("");
  }
  function link(
    key: Group,
    title: string,
    value: string | number,
    warn = false,
  ) {
    const Icon = icons[key];
    return (
      <button
        type="button"
        className={warn ? "care-warn" : ""}
        onClick={() => go(key)}
      >
        <Icon size={16} />
        <span>{title}</span>
        <strong>{value}</strong>
        <ChevronRight size={14} />
      </button>
    );
  }
  async function commit(row: Row, remove = false) {
    if (!group || busy) return;
    setBusy(true);
    try {
      const rows: Row[] = care[group];
      const next = remove
        ? rows.filter((r) => r.id !== row.id)
        : rows.some((r) => r.id === row.id)
          ? rows.map((r) => (r.id === row.id ? row : r))
          : [row, ...rows];
      await save("vehicle", { care: { ...care, [group]: next } }, car);
      edit(undefined);
      notify(tr("Сохранено"));
    } finally {
      setBusy(false);
    }
  }
  async function concern(row: Fault) {
    setError("");
    setBusy(true);
    try {
      await save("event", {
        vehicle_id: car.id,
        occurred_at: today(),
        kind: "note",
        description: Array.from(row.name + " · " + row.symptoms)
          .slice(0, 240)
          .join(""),
        care_fault_id: row.id,
        service_concern: true,
      });
      notify(tr("Сохранено"));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const price = (r: { cost_minor?: number; currency?: string }) =>
    r.cost_minor != null ? money(r.cost_minor, r.currency) : "";
  const subs = (items: (string | undefined | false)[]) =>
    items.filter(Boolean).join(" · ");
  const plansById = new Map(plans.map((p) => [p.row.id, p]));
  const status = {
    overdue: tr("Просрочено"),
    due: tr("Пора обслужить"),
    soon: tr("Скоро"),
    later: tr("По плану"),
    unknown: tr("Нет данных"),
  };
  const rows: Row[] = group ? care[group] : [];
  const total = [...estimates].map(([c, n]) => money(n, c)).join(" + ");
  return (
    <>
      <section
        className={compact ? "care-strip" : "panel care-panel"}
        aria-label={titles.schedules}
      >
        <div className="care-links">
          {compact && !car.care ? (
            link("schedules", titles.schedules, tr("Настроить"))
          ) : (
            <>
              {link(
                "schedules",
                tr("Просрочено"),
                counts.overdue,
                counts.overdue > 0,
              )}
              {link("schedules", tr("Скоро"), counts.soon)}
              {link("faults", titles.faults, counts.open, counts.open > 0)}
              {link(
                "warranties",
                titles.warranties,
                alerts
                  ? counts.active + " · " + tr("Скоро") + " " + alerts
                  : counts.active,
                alerts > 0,
              )}
              {link(
                "schedules",
                tr("Ближайшее ТО"),
                nearest ? label(nearest) : "—",
              )}
              {link("schedules", tr("Оценка стоимости"), total || "—")}
            </>
          )}
          {(!compact || changes > 0) &&
            link(
              "fluids",
              titles.fluids,
              changes ? tr("Выше порога") : care.fluids.length,
              changes > 0,
            )}
          {!compact && link("specs", titles.specs, care.specs.length)}
          {!compact &&
            link(
              "parts",
              titles.parts,
              parts.filter((p) => p.installed).length,
            )}
        </div>
      </section>
      {group && (
        <Sheet
          open
          title={titles[group]}
          onClose={() => {
            if (busy) return;
            if (editing) edit(undefined);
            else go();
          }}
        >
          <Suspense
            fallback={
              <div role="status" className="skeleton-panel">
                {tr("Загрузка…")}
              </div>
            }
          >
            {!editing ? (
              <div className="care-list">
                {editable && (
                  <Button onClick={() => edit(true)}>{tr("Добавить")}</Button>
                )}
                {error && <p role="alert">{tr(error)}</p>}
                {!rows.length && <p className="muted">{tr("Нет данных")}</p>}
                {group === "fluids" &&
                  fluids.map((f) => (
                    <div key={f.name}>
                      <strong>{f.name}</strong> ·{" "}
                      {f.last == null
                        ? tr("Недостаточно данных")
                        : number(f.last, 3) +
                          " " +
                          tr("л") +
                          " / 1 000 " +
                          unit}
                      {f.alert && (
                        <p className="care-warn">{tr("Выше порога")}</p>
                      )}
                      {f.points.length > 1 && <Chart points={f.points} />}
                    </div>
                  ))}
                {group === "parts" && <Comparison parts={parts} unit={unit} />}
                {rows.slice(0, limit).map((row) => {
                  const plan = plansById.get(row.id);
                  const part = parts.find((p) => p.row.id === row.id);
                  const fault = faults.find((f) => f.row.id === row.id);
                  const warranty = warranties.find((w) => w.row.id === row.id);
                  const doc = fault?.row ?? warranty?.row;
                  const stock =
                    "supply_id" in row && row.supply_id
                      ? car.garage_details?.supplies?.find(
                          (s: { id: string }) => s.id === row.supply_id,
                        )
                      : undefined;
                  const event =
                    "event_id" in row &&
                    events.find((e) => e.id === row.event_id);
                  return (
                    <article className="care-card" key={row.id}>
                      <div className="care-heading">
                        <strong>{row.name}</strong>
                        {editable && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => edit(row)}
                          >
                            {tr("Изменить")}
                          </Button>
                        )}
                      </div>
                      {"value" in row && (
                        <button
                          className="care-copy"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(row.value);
                              notify(tr("Скопировано"));
                            } catch {
                              setError(tr("Не удалось скопировать"));
                            }
                          }}
                        >
                          {row.value}
                          <Copy size={17} />
                        </button>
                      )}
                      {plan && (
                        <>
                          <strong
                            className={
                              plan.state === "overdue" ? "care-warn" : ""
                            }
                          >
                            {status[plan.state]}
                          </strong>
                          {plan.remaining != null && (
                            <progress
                              value={plan.remaining}
                              max={1}
                              aria-label={row.name}
                            />
                          )}
                          <p>
                            {subs([
                              plan.km != null &&
                                (plan.km < 0
                                  ? tr("Просрочено")
                                  : tr("Осталось")) +
                                  " " +
                                  number(Math.abs(plan.km)) +
                                  " " +
                                  unit,
                              plan.due && label(plan.due),
                              price(plan.row),
                            ])}
                          </p>
                          {plan.forecast && (
                            <small>
                              {tr("Прогноз")} · {label(plan.forecast)}
                            </small>
                          )}
                          {plan.last && (
                            <p>
                              {tr("Последняя замена")} ·{" "}
                              {dateLabel(plan.last.occurred_at)}
                            </p>
                          )}
                        </>
                      )}
                      {part && (
                        <>
                          <p>
                            {subs([
                              part.row.slot,
                              part.row.manufacturer,
                              part.row.number,
                              price(part.row),
                            ])}
                          </p>
                          <p>
                            {subs([
                              part.installed && tr("Установлено"),
                              part.distance != null &&
                                number(part.distance) + " " + unit,
                              part.days != null &&
                                number(part.days) + " " + tr("дн."),
                            ])}
                          </p>
                        </>
                      )}
                      {warranty && (
                        <p className={warranty.soon ? "care-warn" : ""}>
                          {subs([
                            warranty.expired
                              ? tr("Истекла")
                              : warranty.active
                                ? tr("Действует")
                                : tr("Нет данных"),
                            warranty.row.until && label(warranty.row.until),
                            warranty.km != null &&
                              number(warranty.km) + " " + unit,
                            warranty.soon && tr("Скоро"),
                          ])}
                        </p>
                      )}
                      {warranty &&
                        editable &&
                        warranty.active &&
                        !state.reminders.some(
                          (r) =>
                            !r.deleted &&
                            r.vehicle_id === car.id &&
                            r.warranty_id === row.id,
                        ) && (
                          <Button
                            variant="outline"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setError("");
                              try {
                                await save("reminder", {
                                  vehicle_id: car.id,
                                  title: row.name,
                                  warranty_id: row.id,
                                  due_date: warranty.row.until ?? "",
                                  due_odometer:
                                    warranty.km == null
                                      ? null
                                      : car.current_odometer + warranty.km,
                                  enabled: true,
                                  warning_days: 30,
                                  warning_km: 1000,
                                });
                                notify(tr("Сохранено"));
                              } catch (err) {
                                setError((err as Error).message);
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            {tr("Настроить напоминание")}
                          </Button>
                        )}
                      {fault && (
                        <>
                          <p>
                            {subs([
                              label(fault.row.date),
                              fault.row.system,
                              {
                                low: tr("Низкий"),
                                normal: tr("Обычный"),
                                high: tr("Высокий"),
                              }[fault.row.priority],
                              price(fault.row),
                            ])}
                          </p>
                          <strong>
                            {fault.fixed
                              ? tr("Устранена")
                              : fault.row.status === "waiting"
                                ? tr("Ожидает ремонта")
                                : fault.row.status === "diagnosis"
                                  ? tr("Диагностика")
                                  : tr("Открыта")}
                          </strong>
                          <p>{fault.row.symptoms}</p>
                          {fault.row.previous_id && (
                            <small>
                              {tr("Повторная неисправность")} ·{" "}
                              {
                                care.faults.find(
                                  (f) => f.id === fault.row.previous_id,
                                )?.name
                              }
                            </small>
                          )}
                          {fault.repair && (
                            <p>
                              {dateLabel(fault.repair.occurred_at)} ·{" "}
                              {money(
                                fault.repair.amount_minor,
                                fault.repair.currency,
                              )}
                            </p>
                          )}
                          {!fault.fixed && editable && (
                            <Button
                              disabled={busy}
                              variant="outline"
                              onClick={() => {
                                if (!fault.concernId) void concern(fault.row);
                                else {
                                  go();
                                  open("maintenance", undefined, {
                                    serviceVisitDraft: {
                                      vehicleId: car.id,
                                      concernIds: [fault.concernId],
                                    },
                                  });
                                }
                              }}
                            >
                              {fault.concernId
                                ? tr("ТО / ремонт")
                                : tr("В задачи СТО")}
                            </Button>
                          )}
                        </>
                      )}
                      {doc?.history.map((h, i) => (
                        <p key={i}>
                          {label(h.date)} · {h.text}
                        </p>
                      ))}
                      {doc?.files?.map((id) => {
                        const a = state.attachments.find((f) => f.id === id);
                        return (
                          a && (
                            <a
                              key={id}
                              href={fileURL(id)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {a.title}
                            </a>
                          )
                        );
                      })}
                      {"ml" in row && (
                        <p>
                          {label(row.date)} · {number(row.odometer)} {unit} ·{" "}
                          {number(row.ml)} {tr("мл")}
                        </p>
                      )}
                      {stock && (
                        <small>
                          {tr("Склад")} · {stock.name}
                        </small>
                      )}
                      {event && (
                        <small>
                          {subs([
                            dateLabel(event.occurred_at),
                            event.odometer != null &&
                              number(event.odometer) + " " + unit,
                            event.description,
                            money(event.amount_minor, event.currency),
                          ])}
                        </small>
                      )}
                    </article>
                  );
                })}
                {rows.length > limit && (
                  <Button variant="outline" onClick={() => more(limit + 20)}>
                    {tr("Показать ещё")}
                  </Button>
                )}
              </div>
            ) : (
              <Editor
                group={group}
                car={car}
                summary={summary}
                initial={
                  editing === true
                    ? group === "faults"
                      ? { date: today(), status: "open", priority: "normal" }
                      : group === "fluids"
                        ? { date: today(), odometer: car.current_odometer }
                        : {}
                    : editing
                }
                commit={commit}
                busy={busy}
                cancel={() => edit(undefined)}
              />
            )}
          </Suspense>
        </Sheet>
      )}
    </>
  );
}
function Comparison({
  parts,
  unit,
}: {
  parts: ReturnType<typeof careSummary>["parts"];
  unit: string;
}) {
  const groups = new Map<string, number[]>();
  for (const { row, end, distance } of parts) {
    if (!end || distance == null || !row.manufacturer) continue;
    const key = row.slot + " · " + row.manufacturer;
    groups.set(key, [...(groups.get(key) ?? []), distance]);
  }
  if (!groups.size) return null;
  return (
    <details>
      <summary>{tr("Средний срок службы")}</summary>
      {[...groups].map(([key, values]) => (
        <p key={key}>
          {key} · {number(values.reduce((a, b) => a + b, 0) / values.length)}{" "}
          {unit} ({values.length})
        </p>
      ))}
    </details>
  );
}
