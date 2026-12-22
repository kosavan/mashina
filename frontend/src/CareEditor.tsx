import { useState, type FormEvent } from "react";
import { useApp } from "./context";
import { tr } from "./i18n";
import { Button } from "./components/ui/button";
import {
  CURRENCIES,
  categoryLabel,
  dateLabel,
  distanceShort,
  distanceUnit,
  exactMinor,
  today,
} from "./utils";
import type {
  Fault,
  Fluid,
  Group,
  Part,
  Row,
  Spec,
  Summary,
  Warranty,
} from "./care";
import type { Schedule } from "./serviceSchedule";
import type { Vehicle, Entry } from "./types";
import { createUuid } from "./uuid";

type Draft = Partial<Fault & Fluid & Part & Schedule & Warranty & Spec>;
export const serviceLabel = (event: Entry) =>
  dateLabel(event.occurred_at) +
  " · " +
  (event.description ||
    event.vendor ||
    categoryLabel(event.category) ||
    tr("ТО / ремонт"));
export function CareEditor({
  group,
  car,
  summary,
  initial,
  commit,
  busy,
  cancel,
}: {
  group: Group;
  car: Vehicle;
  summary: Summary;
  initial: Draft;
  commit: (row: Row, remove?: boolean) => Promise<void>;
  busy: boolean;
  cancel: () => void;
}) {
  const { state, upload } = useApp();
  const [draft, set] = useState<Draft>(() => ({
    ...initial,
    id: initial.id ?? createUuid(),
  }));
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const patch = (delta: Draft) => set((prev) => ({ ...prev, ...delta }));
  const { care, history } = summary;
  const unit = distanceShort(distanceUnit(state));
  const supplies: { id: string; name: string; part_number: string }[] =
    car.garage_details?.supplies ?? [];
  const available = state.attachments.filter((a) => a.vehicle_id === car.id);
  const cost = group !== "specs" && group !== "fluids";
  const selected = summary.parts.find((p) => p.row.id === draft.part_id);
  const warning =
    group === "parts" &&
    summary.parts.some(
      (p) =>
        p.installed &&
        p.row.id !== draft.id &&
        p.row.slot.toLowerCase() === draft.slot?.trim().toLowerCase() &&
        summary.warranties.some((w) => w.active && w.row.part_id === p.row.id),
    );
  function field(
    key: keyof Draft,
    label: string,
    type = "text",
    required = false,
    max = 120,
  ) {
    return (
      <label>
        {label}
        <input
          type={type}
          required={required}
          maxLength={max}
          min={type === "number" ? (key === "odometer" ? 0 : 1) : undefined}
          max={
            type === "number" ? (key === "months" ? 600 : 3000000) : undefined
          }
          value={String(draft[key] ?? "")}
          onChange={(e) =>
            patch({
              [key]:
                e.target.value === ""
                  ? undefined
                  : type === "number"
                    ? Number(e.target.value)
                    : e.target.value,
            })
          }
        />
      </label>
    );
  }
  function options(
    key: keyof Draft,
    label: string,
    items: [string, string][],
    required = false,
  ) {
    return (
      <label>
        {label}
        <select
          required={required}
          value={String(draft[key] ?? "")}
          onChange={(e) => {
            const v = e.target.value || undefined;
            patch({ [key]: v });
            if (key === "part_id" && v)
              patch({ event_id: care.parts.find((p) => p.id === v)?.event_id });
            if (key === "supply_id" && v) {
              const supply = supplies.find((s) => s.id === v);
              if (supply)
                patch({
                  name: draft.name || supply.name,
                  ...(group === "parts"
                    ? { number: draft.number || supply.part_number }
                    : {}),
                });
            }
          }}
        >
          <option value="">—</option>
          {items.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const row = { ...draft, name: draft.name?.trim() };
    try {
      if (cost) {
        const raw = String(
          new FormData(e.currentTarget).get("cost") ?? "",
        ).trim();
        const value = raw ? exactMinor(raw) : undefined;
        if (value != null && (value < 0n || value > 1000000000000n))
          throw Error(tr("Проверьте сумму"));
        row.cost_minor = value == null ? undefined : Number(value);
        row.currency =
          value == null ? undefined : draft.currency || car.currency;
      }
      if (group === "schedules" && !row.months && !row.km)
        throw Error(tr("Укажите хотя бы один интервал"));
      if (group === "warranties" && !row.until && !row.km)
        throw Error(tr("Укажите хотя бы один интервал"));
      if (group === "faults" || group === "warranties") {
        const note = String(
          new FormData(e.currentTarget).get("note") ?? "",
        ).trim();
        if (note)
          row.history = [...(row.history ?? []), { date: today(), text: note }];
        row.files ??= [];
        row.history ??= [];
      }
      if (group === "parts") {
        row.manufacturer ??= "";
        row.number ??= "";
      }
      if (group === "schedules") row.event_ids ??= [];
      await commit(row as Row);
    } catch (err) {
      setError(tr((err as Error).message));
    }
  }
  const services = history.map<[string, string]>((e) => [
    e.id,
    serviceLabel(e),
  ]);
  return (
    <form className="record-form care-editor" onSubmit={save}>
      {group === "schedules" && !initial.id && (
        <div className="care-templates">
          {[
            [tr("Моторное масло"), 10000, 12],
            [tr("Воздушный фильтр"), 15000, 12],
            [tr("Тормозная жидкость"), undefined, 24],
          ].map(([name, km, months]) => (
            <Button
              type="button"
              variant="outline"
              size="sm"
              key={name}
              onClick={() =>
                patch({
                  name: String(name),
                  km: km
                    ? Math.round(
                        Number(km) /
                          (distanceUnit(state) === "mi" ? 1.609344 : 1),
                      )
                    : undefined,
                  months: Number(months),
                })
              }
            >
              {name}
            </Button>
          ))}
          <small>{tr("Сверьте интервалы с регламентом производителя")}</small>
        </div>
      )}
      {group === "specs" && !initial.id && (
        <div className="care-templates">
          {[
            tr("Двигатель"),
            tr("Коробка передач"),
            tr("Объёмы жидкостей"),
            tr("Вязкость и допуски масла"),
            tr("Антифриз"),
            tr("Тормозная жидкость"),
            tr("Шины, диски и давление"),
            tr("Аккумулятор"),
            tr("Лампы"),
          ].map((name) => (
            <Button
              key={name}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => patch({ name })}
            >
              {name}
            </Button>
          ))}
        </div>
      )}
      {(group === "parts" || group === "fluids") &&
        options(
          "supply_id",
          tr("Склад"),
          supplies.map((s) => [s.id, s.name]),
        )}
      {field("name", tr("Название"), "text", true)}
      {group === "specs" && field("value", tr("Значение"), "text", true, 1500)}
      {group === "schedules" && (
        <>
          {field("months", tr("Интервал в месяцах"), "number")}
          {field("km", tr("Интервал") + " · " + unit, "number")}
          <fieldset>
            <legend>{tr("Подтверждённые замены")}</legend>
            {!history.length && (
              <small>{tr("Сначала добавьте запись ТО")}</small>
            )}
            {history.map((e) => (
              <label className="check-field" key={e.id}>
                <input
                  type="checkbox"
                  checked={draft.event_ids?.includes(e.id) ?? false}
                  onChange={(ev) =>
                    patch({
                      event_ids: ev.target.checked
                        ? [...(draft.event_ids ?? []), e.id]
                        : draft.event_ids?.filter((id) => id !== e.id),
                    })
                  }
                />
                {serviceLabel(e)}
              </label>
            ))}
          </fieldset>
        </>
      )}
      {group === "parts" && (
        <>
          {field("slot", tr("Позиция установки"), "text", true)}
          <small>{tr("Для замены укажите ту же позицию")}</small>
          {warning && (
            <p role="alert">{tr("Предыдущая деталь ещё на гарантии")}</p>
          )}
          {field("manufacturer", tr("Производитель"), "text", false, 160)}
          {field("number", tr("Артикул"), "text", false, 160)}
        </>
      )}
      {group === "warranties" && (
        <>
          {options(
            "part_id",
            tr("Деталь"),
            care.parts.map((p) => [
              p.id,
              p.name + " · " + p.slot + " " + p.number,
            ]),
          )}
          {field("until", tr("Гарантия до"), "date")}
          {field("km", tr("Гарантийный пробег") + " · " + unit, "number")}
        </>
      )}
      {(group === "parts" || group === "warranties") &&
        (selected ? (
          <small>{selected.start && serviceLabel(selected.start)}</small>
        ) : (
          options("event_id", tr("ТО / ремонт"), services, true)
        ))}
      {(group === "faults" || group === "fluids") &&
        field("date", tr("Дата"), "date", true)}
      {group === "faults" && (
        <>
          {field("system", tr("Узел автомобиля"), "text", true)}
          {field("symptoms", tr("Симптомы"), "text", true, 1500)}
          {options(
            "priority",
            tr("Приоритет"),
            [
              ["low", tr("Низкий")],
              ["normal", tr("Обычный")],
              ["high", tr("Высокий")],
            ],
            true,
          )}
          {options(
            "status",
            tr("Статус"),
            [
              ["open", tr("Открыта")],
              ["diagnosis", tr("Диагностика")],
              ["waiting", tr("Ожидает ремонта")],
              ["fixed", tr("Устранена")],
            ],
            true,
          )}
          {options("repair_id", tr("ТО / ремонт"), services)}
          {options(
            "previous_id",
            tr("Повторная неисправность"),
            care.faults
              .filter((f) => f.id !== draft.id)
              .map((f) => [f.id, f.date + " · " + f.name]),
          )}
        </>
      )}
      {group === "fluids" && (
        <>
          {field("odometer", tr("Пробег") + " · " + unit, "number", true)}
          {field("ml", tr("Объём, мл"), "number", true)}
          {field(
            "threshold_ml",
            tr("Порог, мл на 1 000") + " " + unit,
            "number",
          )}
          {options(
            "event_id",
            tr("Расход"),
            state.events
              .filter(
                (e) =>
                  !e.deleted &&
                  e.vehicle_id === car.id &&
                  ["expense", "maintenance"].includes(e.kind),
              )
              .map((e) => [e.id, serviceLabel(e)]),
          )}
        </>
      )}
      {cost && (
        <>
          <label>
            {group === "parts" ? tr("Стоимость") : tr("Оценка стоимости")}
            <input
              name="cost"
              inputMode="decimal"
              defaultValue={
                draft.cost_minor == null
                  ? ""
                  : (draft.cost_minor / 100).toFixed(2)
              }
            />
          </label>
          <label>
            {tr("Валюта")}
            <select
              value={draft.currency ?? car.currency}
              onChange={(e) => patch({ currency: e.target.value })}
            >
              {[
                ...new Set([draft.currency ?? car.currency, ...CURRENCIES]),
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </>
      )}
      {(group === "faults" || group === "warranties") && (
        <>
          <label>
            {group === "faults"
              ? tr("Результат диагностики")
              : tr("Гарантийное обращение")}
            <textarea name="note" maxLength={1500} />
          </label>
          <fieldset>
            <legend>{tr("Вложения")}</legend>
            {available.map((a) => (
              <label key={a.id} className="check-field">
                <input
                  type="checkbox"
                  checked={draft.files?.includes(a.id) ?? false}
                  onChange={(e) =>
                    patch({
                      files: e.target.checked
                        ? [...(draft.files ?? []), a.id]
                        : draft.files?.filter((id) => id !== a.id),
                    })
                  }
                />
                {a.title}
              </label>
            ))}
            <input
              aria-label={tr("Добавить файл")}
              type="file"
              accept="image/*,application/pdf,audio/*,video/*"
              disabled={sending || busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setSending(true);
                setError("");
                try {
                  const attachment = await upload(file, { vehicle_id: car.id });
                  set((prev) => ({
                    ...prev,
                    files: [...(prev.files ?? []), attachment.id],
                  }));
                } catch (err) {
                  setError((err as Error).message);
                } finally {
                  setSending(false);
                }
              }}
            />
          </fieldset>
        </>
      )}
      {error && <p role="alert">{tr(error)}</p>}
      <Button disabled={busy || sending}>{tr("Сохранить")}</Button>
      {initial.id && (
        <Button
          type="button"
          variant="destructive"
          disabled={busy || sending}
          onClick={() =>
            confirm
              ? void commit(draft as Row, true).catch((err) =>
                  setError(err.message),
                )
              : setConfirm(true)
          }
        >
          {confirm ? tr("Подтвердить удаление") : tr("Удалить")}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        disabled={busy || sending}
        onClick={cancel}
      >
        {tr("Отмена")}
      </Button>
    </form>
  );
}
