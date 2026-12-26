import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ReceiptText } from "lucide-react";
import { APIError, api } from "./api";
import { useApp } from "./context";
import { tr } from "./i18n";
import { OcrReview } from "./OcrReview";
import { receiptDrafts, updateReceiptDrafts } from "./offline";
import type { ReceiptDraft, ReceiptFields } from "./receiptDraft";
import { serializeFile } from "./localFile";
import {
  dateLabel,
  defaultCurrency,
  distanceUnit,
  volumeUnit,
  money,
  kindNames,
  today,
} from "./utils";
import { estimatedCost } from "./calculations";
import type { Entry } from "./types";
import { createUuid } from "./uuid";
import { Button } from "./components/ui/button";
import { Sheet } from "./components/ui/dialog";
import { Empty, PageHeading } from "./Views";

const photoTypes = ["image/jpeg", "image/png", "image/webp"];
const mib = 1024 * 1024;
const kinds = ["expense", "fuel", "maintenance", "attach"] as const;

function entryLabel(event: Entry, compact = false) {
  return [
    dateLabel(event.occurred_at.slice(0, 10) + "T12:00:00"),
    money(event.amount_minor, event.currency),
    !compact && kindNames[event.kind],
    !compact && (event.description || event.station),
  ]
    .filter(Boolean)
    .join(" · ");
}

function receiptAmount(value: string) {
  try {
    return estimatedCost(value);
  } catch {
    return null;
  }
}

function ReceiptReview({
  draft,
  onClose,
  onChange,
}: {
  draft: ReceiptDraft;
  onClose: () => void;
  onChange: (drafts: ReceiptDraft[]) => void;
}) {
  const { session, state, selected, refresh, notify } = useApp();
  const startingCar = draft.vehicleId
    ? state.vehicles.find((car) => car.id === draft.vehicleId)
    : state.vehicles.find((car) => car.id === selected) || state.vehicles[0];
  const [fields, setFields] = useState<ReceiptFields>(
    () =>
      draft.commit ||
      draft.fields || {
        vehicle_id: startingCar?.id || "",
        occurred_at: draft.takenAt,
        currency: defaultCurrency(state, startingCar),
        amount: "",
        category: "",
        description: "",
      },
  );
  const [imageUrl, setImageUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  const kind = fields.kind || "expense";
  const targets = useMemo(
    () =>
      state.events
        .filter(
          (e) =>
            !e.deleted &&
            !e.pending &&
            e.vehicle_id === fields.vehicle_id &&
            e.can_edit !== false,
        )
        .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)),
    [state.events, fields.vehicle_id],
  );
  const amount = receiptAmount(fields.amount);
  const matches =
    amount === null
      ? []
      : targets.filter(
          (e) =>
            e.occurred_at.slice(0, 10) === fields.occurred_at &&
            e.amount_minor === amount &&
            e.currency === fields.currency,
        );
  const needle = query.trim().toLowerCase();
  const filtered = !needle
    ? targets
    : targets.filter((e) =>
        [
          e.description,
          e.station,
          e.occurred_at,
          e.amount,
          e.vendor,
          kindNames[e.kind],
        ]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      );
  const active = targets.find((e) => e.id === fields.event_id);
  const visible = filtered.slice(0, limit);
  if (active && !visible.includes(active)) visible.unshift(active);
  const canSubmit =
    state.vehicles.some((car) => car.id === fields.vehicle_id) &&
    (kind !== "attach" || !!active);
  useEffect(() => {
    const url = URL.createObjectURL(draft.image);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [draft.image]);

  function update(values: Partial<ReceiptFields>) {
    setFields((prior) => ({ ...prior, ...values }));
    setDirty(true);
  }

  function close() {
    if (busy) return;
    if (
      !draft.commit &&
      dirty &&
      !confirm(tr("Закрыть форму и потерять несохранённые изменения?"))
    )
      return;
    onClose();
  }

  async function saveDraft() {
    setBusy(true);
    try {
      const saved = await updateReceiptDrafts(session.id, (rows) => {
        if (!rows.some((row) => row.id === draft.id && !row.commit))
          throw new Error(tr("Черновик чека уже закрыт"));
        return rows.map((row) =>
          row.id === draft.id ? { ...row, fields } : row,
        );
      });
      onChange(saved);
      notify(tr("Фото чека сохранено на устройстве"));
      onClose();
    } catch (failure) {
      setError(tr((failure as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canSubmit) return;
    setError("");
    if (!navigator.onLine) {
      setError(
        tr(
          "Подключитесь к серверу для подтверждения. Черновик можно сохранить сейчас.",
        ),
      );
      return;
    }
    setBusy(true);
    try {
      const pending = await updateReceiptDrafts(session.id, (rows) => {
        if (!rows.some((row) => row.id === draft.id))
          throw new Error(tr("Черновик чека уже закрыт"));
        return rows.map((row) =>
          row.id === draft.id ? { ...row, commit: row.commit || fields } : row,
        );
      });
      const current = pending.find((row) => row.id === draft.id)!;
      setFields(current.commit!);
      onChange(pending);
      const body = new FormData();
      body.set("draft_id", current.id);
      body.set("file", current.image, current.image.name);
      const committing = current.commit!;
      if (committing.kind === "attach") {
        body.set("vehicle_id", committing.vehicle_id);
        body.set("event_id", committing.event_id!);
      } else {
        for (const [key, value] of Object.entries(committing))
          if (value !== undefined) body.set(key, value);
      }
      try {
        await api(
          committing.kind === "attach"
            ? "/receipt-inbox/attach"
            : "/receipt-inbox/confirm",
          { method: "POST", body },
          session.csrf,
        );
      } catch (failure) {
        if (failure instanceof APIError && failure.status === 422)
          onChange(
            await updateReceiptDrafts(session.id, (rows) =>
              rows.map((row) =>
                row.id === draft.id ? { ...row, commit: undefined } : row,
              ),
            ),
          );
        throw failure;
      }
      onChange(
        await updateReceiptDrafts(session.id, (rows) =>
          rows.filter((row) => row.id !== draft.id),
        ),
      );
      notify(
        tr(
          committing.kind === "attach"
            ? "Чек прикреплён"
            : committing.kind && committing.kind !== "expense"
              ? "Запись и чек сохранены"
              : "Расход и чек сохранены",
        ),
      );
      onClose();
      void refresh().catch((failure: Error) => notify(tr(failure.message)));
    } catch (failure) {
      setError(tr((failure as Error).message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={close} title={tr("Проверить чек")} wide>
      <form
        className="record-form receipt-review"
        onSubmit={(event) => void submit(event)}
      >
        {imageUrl && (
          <img src={imageUrl} alt={tr("Фото чека")} className="receipt-photo" />
        )}
        {kind === "attach" && (
          <p className="field-help">
            {tr("Только прикрепить фото. Сумма не изменится.")}
          </p>
        )}
        {draft.commit && (
          <p role="status">
            {tr(
              kind === "expense"
                ? "Повторите подтверждение. Расход будет сохранён один раз."
                : "Повторите подтверждение. Чек будет прикреплён один раз.",
            )}
          </p>
        )}
        <fieldset disabled={busy || !!draft.commit} className="receipt-fields">
          <div className="field-grid">
            <label className="field">
              <span>{tr("Действие с чеком")}</span>
              <select
                value={kind}
                onChange={(event) => {
                  const next = kinds.find((k) => k === event.target.value);
                  update({ kind: next, category: "", event_id: "" });
                  setQuery("");
                }}
              >
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {k === "attach" ? tr("Прикрепить") : kindNames[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{tr("Автомобиль")}</span>
              <select
                required
                value={fields.vehicle_id}
                onChange={(event) => {
                  const vehicle_id = event.target.value;
                  update({
                    vehicle_id,
                    event_id: "",
                    odometer: "",
                    currency: defaultCurrency(
                      state,
                      state.vehicles.find((car) => car.id === vehicle_id),
                    ),
                  });
                }}
              >
                <option value="">{tr("Выберите автомобиль")}</option>
                {state.vehicles.map((car) => (
                  <option key={car.id} value={car.id}>
                    {car.name}
                  </option>
                ))}
              </select>
            </label>
            {kind !== "attach" && (
              <>
                <label className="field">
                  <span>{tr("Дата")}</span>
                  <input
                    type="date"
                    required
                    max={today()}
                    value={fields.occurred_at}
                    onChange={(event) =>
                      update({ occurred_at: event.target.value })
                    }
                  />
                </label>
                <label className="field">
                  <span>{tr("Сумма")}</span>
                  <input
                    required
                    inputMode="decimal"
                    maxLength={16}
                    value={fields.amount}
                    pattern="[0-9]+([.,][0-9]{1,2})?"
                    onChange={(event) => update({ amount: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>{tr("Валюта")}</span>
                  <input
                    required
                    pattern="[A-Z]{3}"
                    maxLength={3}
                    value={fields.currency}
                    onChange={(event) =>
                      update({ currency: event.target.value.toUpperCase() })
                    }
                  />
                </label>
                {(kind === "fuel" || kind === "maintenance") && (
                  <label className="field">
                    <span>
                      {tr(
                        distanceUnit(state) === "mi"
                          ? "Пробег, ми"
                          : "Пробег, км",
                      )}
                    </span>
                    <input
                      required={kind === "fuel"}
                      inputMode="numeric"
                      pattern="[0-9]+"
                      maxLength={7}
                      value={fields.odometer || ""}
                      onChange={(e) => update({ odometer: e.target.value })}
                    />
                  </label>
                )}
                {kind === "fuel" && (
                  <>
                    <label className="field">
                      <span>
                        {tr(volumeUnit(state) === "l" ? "Литры" : "Галлоны")}
                      </span>
                      <input
                        required
                        inputMode="decimal"
                        pattern="[0-9]+([.,][0-9]{1,3})?"
                        maxLength={16}
                        value={fields.liters || ""}
                        onChange={(e) => update({ liters: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span>{tr("Топливо")}</span>
                      <input
                        maxLength={300}
                        value={fields.fuel || ""}
                        onChange={(e) => update({ fuel: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span>{tr("АЗС")}</span>
                      <input
                        maxLength={300}
                        value={fields.station || ""}
                        onChange={(e) => update({ station: e.target.value })}
                      />
                    </label>
                    <label className="check-field">
                      <input
                        type="checkbox"
                        checked={fields.full === "true"}
                        onChange={(e) =>
                          update({ full: e.target.checked ? "true" : "false" })
                        }
                      />
                      {tr("Полный бак")}
                    </label>
                    <label className="check-field">
                      <input
                        type="checkbox"
                        checked={fields.gap === "true"}
                        onChange={(e) =>
                          update({ gap: e.target.checked ? "true" : "false" })
                        }
                      />
                      {tr("Перед этой записью была пропущенная заправка")}
                    </label>
                  </>
                )}
              </>
            )}
          </div>
          {kind === "attach" ? (
            <>
              <label className="field">
                <span>{tr("Поиск по истории")}</span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setLimit(30);
                    update({ event_id: "" });
                  }}
                />
              </label>
              <label className="field">
                <span>{tr("Прикрепить к записи")}</span>
                <select
                  value={fields.event_id || ""}
                  required
                  onChange={(e) => update({ event_id: e.target.value })}
                >
                  <option value="">{tr("Выберите запись")}</option>
                  {visible.map((row) => (
                    <option key={row.id} value={row.id}>
                      {entryLabel(row, row.id === active?.id)}
                    </option>
                  ))}
                </select>
              </label>
              {active && (
                <p className="field-help" style={{ overflowWrap: "anywhere" }}>
                  {[
                    kindNames[active.kind],
                    active.description || active.station,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              {!active && filtered.length > limit && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setLimit(limit + 30)}
                >
                  {tr("Показать ещё")}
                </Button>
              )}
            </>
          ) : (
            <>
              {!!matches.length && (
                <div className="info-box receipt-match" role="status">
                  <strong>{tr("Такая сумма уже есть за этот день")}</strong>
                  {matches.slice(0, 3).map((row) => (
                    <div key={row.id} style={{ overflowWrap: "anywhere" }}>
                      <p>{entryLabel(row)}</p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          update({ kind: "attach", event_id: row.id })
                        }
                      >
                        {tr("Прикрепить к записи")}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              {kind !== "fuel" && (
                <label className="field">
                  <span>{tr("Категория")}</span>
                  <input
                    maxLength={300}
                    value={fields.category}
                    onChange={(event) =>
                      update({ category: event.target.value })
                    }
                  />
                </label>
              )}
              <label className="field">
                <span>{tr("Описание")}</span>
                <textarea
                  maxLength={4000}
                  value={fields.description}
                  onChange={(event) =>
                    update({ description: event.target.value })
                  }
                />
              </label>
              {fields.vehicle_id && (
                <OcrReview
                  key={kind}
                  kind={kind}
                  vehicleId={fields.vehicle_id}
                  sourceFile={draft.image}
                  onApply={(selectedFields) =>
                    update({
                      amount: selectedFields.amount || fields.amount,
                      occurred_at:
                        selectedFields.occurred_at?.slice(0, 10) ||
                        fields.occurred_at,
                      description:
                        selectedFields.description || fields.description,
                      liters: selectedFields.liters || fields.liters,
                      odometer: selectedFields.odometer || fields.odometer,
                    })
                  }
                />
              )}
            </>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="intake-actions">
          <Button type="submit" disabled={busy || !canSubmit}>
            {tr(
              kind === "attach"
                ? "Прикрепить к записи"
                : kind === "expense"
                  ? "Подтвердить расход"
                  : "Подтвердить",
            )}
          </Button>
          {!draft.commit && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void saveDraft()}
            >
              {tr("Продолжить позже")}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={close}
            disabled={busy}
          >
            {tr("Закрыть")}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

export default function ReceiptInbox() {
  const { session, notify, selected } = useApp();
  const client = useQueryClient();
  const queryKey = ["receipt-inbox", session.id];
  const inbox = useQuery({
    queryKey,
    queryFn: () => receiptDrafts(session.id),
    networkMode: "always",
    retry: false,
  });
  const [active, setActive] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const draft = inbox.data?.find((item) => item.id === active);
  const setDrafts = (drafts: ReceiptDraft[]) =>
    client.setQueryData(queryKey, drafts);

  async function capture(image: File) {
    setError("");
    if (!photoTypes.includes(image.type)) {
      setError(tr("Выберите фотографию чека в формате JPEG, PNG или WebP"));
      return;
    }
    if (!image.size || image.size > 20 * mib) {
      setError(tr("Файл должен быть от 1 байта до 20 МБ"));
      return;
    }
    setBusy(true);
    try {
      const takenAt = today();
      const newDraft = {
        image: await serializeFile(image),
        takenAt,
        id: createUuid(),
        vehicleId: selected,
      };
      setDrafts(
        await updateReceiptDrafts(session.id, (rows) => {
          if (
            rows.length >= 24 ||
            rows.reduce((size, row) => size + row.image.size, image.size) >
              64 * mib
          )
            throw new Error(
              tr(
                "В папке чеков закончилось место. Разберите сохранённые чеки.",
              ),
            );
          return [newDraft, ...rows];
        }),
      );
      void navigator.storage?.persist?.().catch(() => {});
      notify(tr("Фото чека сохранено на устройстве"));
    } catch (failure) {
      setError(tr((failure as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: ReceiptDraft) {
    if (!confirm(tr("Удалить фотографию из черновиков чеков?"))) return;
    setError("");
    setBusy(true);
    try {
      setDrafts(
        await updateReceiptDrafts(session.id, (rows) =>
          rows.filter((row) => row.id !== item.id),
        ),
      );
    } catch (failure) {
      setError(tr((failure as Error).message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading
        level={2}
        eyebrow={tr("ОБСЛУЖИВАНИЕ")}
        title={tr("Чеки на проверку")}
        description={tr(
          "Снимите чек сейчас, разберите позже. Черновики хранятся на этом устройстве.",
        )}
      />
      <section className="panel receipt-inbox">
        <label className="intake-picker">
          <Camera size={17} aria-hidden="true" />
          <span>{tr("Добавить фото чека")}</span>
          <input
            aria-label={tr("Добавить фото чека")}
            type="file"
            accept={photoTypes.join(",")}
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void capture(file);
            }}
          />
        </label>
        {inbox.isLoading && <p role="status">{tr("Загрузка…")}</p>}
        {(error || inbox.isError) && (
          <p role="alert" className="form-error">
            {error || tr("Не удалось загрузить черновики чеков")}
          </p>
        )}
        {!inbox.isLoading && !inbox.isError && !inbox.data?.length && (
          <Empty
            icon={ReceiptText}
            title={tr("Здесь будут фотографии чеков")}
            description={tr(
              "Снимите чек сейчас, разберите позже. Черновики хранятся на этом устройстве.",
            )}
          />
        )}
        {!!inbox.data?.length && (
          <ul className="receipt-list">
            {inbox.data.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.image.name || tr("Фото чека")}</strong>
                  <div className="muted">
                    {dateLabel(item.takenAt + "T12:00:00")}
                  </div>
                </div>
                <div className="intake-actions">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setActive(item.id)}
                  >
                    {tr("Проверить чек")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void remove(item)}
                  >
                    {tr("Удалить фото")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {draft && (
        <ReceiptReview
          key={draft.id}
          draft={draft}
          onChange={setDrafts}
          onClose={() => setActive("")}
        />
      )}
    </>
  );
}
