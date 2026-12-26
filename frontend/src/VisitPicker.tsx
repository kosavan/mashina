import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { RecordFormOptions } from "./context";
import { useApp } from "./context";
import { tr } from "./i18n";
import type { RecordBase, State, Vehicle } from "./types";
import "./service-visits.css";

type Option = {
  id: string;
  name: string;
  linked: boolean;
  version?: number;
  needsReading?: boolean;
};

function options(state: State, car: Vehicle, record?: RecordBase) {
  const applies = (ids?: string[]) => !!record && !!ids?.includes(record.id);
  const schedules: Option[] =
    car.can_edit === false
      ? []
      : (car.care?.schedules ?? []).map((s) => ({
          id: s.id,
          name: s.name,
          needsReading: !!s.km,
          linked: applies(s.event_ids),
        }));
  const reminders: Option[] = state.reminders
    .filter(
      (r) =>
        r.vehicle_id === car.id &&
        !r.deleted &&
        r.can_edit !== false &&
        !r.renewal_schedule &&
        !r.warranty_id &&
        ((r.enabled && !r.completed_at) || applies(r.visit_history?.event_ids)),
    )
    .map((r) => ({
      id: r.id,
      name: r.title,
      version: r.version,
      linked: applies(r.visit_history?.event_ids),
      needsReading: !!r.repeat_km,
    }));
  const closed = new Set(
    state.events.flatMap((e) =>
      e.vehicle_id === car.id && !e.deleted && e.id !== record?.id
        ? (e.service_visit?.concern_ids ?? [])
        : [],
    ),
  );
  const concerns: Option[] = state.events
    .filter(
      (e) =>
        e.vehicle_id === car.id &&
        !e.deleted &&
        e.service_concern &&
        e.can_edit !== false &&
        !closed.has(e.id),
    )
    .map((e) => ({
      id: e.id,
      name: e.description,
      linked: !!record?.service_visit?.concern_ids?.includes(e.id),
    }));
  // Retain links to historical concerns even after their source note is deleted.
  for (const id of record?.service_visit?.concern_ids ?? []) {
    if (!concerns.some((c) => c.id === id)) {
      const saved = record?.service_visit?.concerns?.find(
        (c: { id: string }) => c.id === id,
      );
      concerns.push({
        id,
        name: saved?.description || tr("Задача для СТО"),
        linked: true,
      });
    }
  }
  return { schedules, reminders, concerns, version: car.version };
}

export function VisitPicker({
  vehicle,
  record,
  draft,
}: {
  vehicle: Vehicle;
  record?: RecordBase;
  draft?: RecordFormOptions["serviceVisitDraft"];
}) {
  const { state } = useApp();
  // Snapshot versions at open. A background refresh must not silently approve a new deadline.
  const [initial] = useState(() => options(state, vehicle, record));
  const { schedules, reminders, concerns } = initial;
  const preset = [
    ...schedules.filter((s) => s.linked).map((s) => "s" + s.id),
    ...reminders
      .filter((r) => r.linked || draft?.reminderId === r.id)
      .map((r) => "r" + r.id),
    ...concerns
      .filter((e) => e.linked || draft?.concernIds.includes(e.id))
      .map((e) => "c" + e.id),
  ];
  const [chosen, setChosen] = useState(() => new Set(preset));
  const updates = (prefix: string, rows: Option[]) =>
    rows
      .filter((o) => o.linked !== chosen.has(prefix + o.id))
      .map((o) => ({
        id: o.id,
        selected: chosen.has(prefix + o.id),
        version: o.version,
      }));
  const changes = {
    vehicle_version: initial.version,
    schedules: updates("s", schedules),
    reminders: updates("r", reminders),
  };
  const needsReading =
    schedules.some((o) => o.needsReading && chosen.has("s" + o.id)) ||
    reminders.some((o) => o.needsReading && chosen.has("r" + o.id));
  if (!schedules.length && !reminders.length && !concerns.length) return null;
  function group(title: string, prefix: string, rows: Option[]) {
    if (!rows.length) return null;
    const limit = prefix === "c" ? 20 : 150;
    const count = rows.filter((o) => chosen.has(prefix + o.id)).length;
    return (
      <fieldset>
        <legend>{title}</legend>
        {rows.map((o) => {
          const key = prefix + o.id;
          return (
            <label className="check-field" key={key}>
              <input
                type="checkbox"
                checked={chosen.has(key)}
                disabled={count >= limit && !chosen.has(key)}
                onChange={(event) => {
                  const next = new Set(chosen);
                  if (event.currentTarget.checked) next.add(key);
                  else next.delete(key);
                  setChosen(next);
                }}
              />
              <span>{o.name}</span>
            </label>
          );
        })}
      </fieldset>
    );
  }
  return (
    <details className="visit-picker" open={!!draft}>
      <summary>
        <span>
          {tr("Выполнено за визит")} · {chosen.size}
        </span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <input
        type="hidden"
        name="visit_selection"
        value={JSON.stringify({
          concernIds: concerns
            .filter((o) => chosen.has("c" + o.id))
            .map((o) => o.id),
          links:
            changes.schedules.length || changes.reminders.length
              ? changes
              : undefined,
          needsReading,
        })}
      />
      {group(tr("Регламент ТО"), "s", schedules)}
      {group(tr("Напоминания"), "r", reminders)}
      {group(tr("Задачи для СТО"), "c", concerns)}
      {needsReading && (
        <p className="field-help">
          {tr(
            "Для повторения ТО по километрам укажите подтверждённый пробег при выполнении.",
          )}
        </p>
      )}
    </details>
  );
}

export function applyVisitFields(
  data: Record<string, unknown>,
  record?: RecordBase,
) {
  const selected = data.visit_selection
    ? JSON.parse(String(data.visit_selection))
    : undefined;
  const concernIds =
    selected?.concernIds ?? record?.service_visit?.concern_ids ?? [];
  if (selected?.needsReading && (data.odometer === "" || data.odometer == null))
    throw new Error(
      tr(
        "Для повторения ТО по километрам укажите подтверждённый пробег при выполнении.",
      ),
    );
  if (selected?.links) data.visit_links = selected.links;
  const followUp = String(data.service_visit_follow_up ?? "").trim();
  if (concernIds.length || followUp)
    data.service_visit = { concern_ids: concernIds, follow_up: followUp };
  else if (record?.service_visit) data.service_visit = null;
  delete data.visit_selection;
  delete data.service_visit_follow_up;
}
