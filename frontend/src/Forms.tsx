import { requestOwnershipTab } from "./ownershipDestination";
import { number, volumeShort } from "./utils";
import { applyVisitFields, VisitPicker } from "./VisitPicker";
import { VehicleIdentityFields } from "./VehicleIdentityFields";
import {
  CURRENCIES,
  categories,
  categoryLabel,
  currencySymbol,
  defaultCurrency,
  distanceUnit,
  documentTypes,
  kindNames,
  money,
  today,
  volumeUnit,
} from "./utils";
import { tr } from "./i18n";
import { useRef, useState } from "react";
import {
  Plus,
  Trash2,
  Upload,
  ChevronDown,
  Check,
  AlertTriangle,
} from "lucide-react";
import { useApp, type RecordFormOptions } from "./context";
import type {
  InspectionStatus,
  Item,
  Kind,
  RecordBase,
  RenewalData,
  RenewalSchedule,
} from "./types";
import { Button } from "./components/ui/button";
import { Sheet } from "./components/ui/dialog";
import { OcrReview, type OcrFields } from "./OcrReview";
import { FuelAmountFields, FuelDetailsFields } from "./FuelDetailsFields";
import type { FuelValues } from "./calculations";
import { inspectionLabels, renewalLabels } from "./renewals";
import "./form-polish.css";
import { VoiceEntry } from "./VoiceEntry";

const maintenanceTemplates = [
  "Замена моторного масла",
  "Замена фильтров",
  "Замена свечей",
  "Тормозные колодки",
  "Тормозная жидкость",
  "Масло в коробке",
  "Замена аккумулятора",
  "Сезонная смена шин",
];
const clockOptions = Array.from({ length: 60 }, (_, value) =>
  String(value).padStart(2, "0"),
);

function Field({
  label,
  name,
  value = "",
  type = "text",
  required = false,
  placeholder = "",
  step,
  list,
  readOnly = false,
  children,
}: {
  label: string;
  name: string;
  value?: any;
  type?: string;
  required?: boolean;
  placeholder?: string;
  step?: string;
  list?: string;
  readOnly?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <label>
      {tr(label)}
      {children || (
        <input
          name={name}
          type={type}
          defaultValue={value ?? ""}
          required={required}
          placeholder={placeholder}
          step={step}
          list={list}
          readOnly={readOnly}
          inputMode={type === "number" ? "decimal" : undefined}
        />
      )}
    </label>
  );
}

export function RecordForm({
  type,
  record,
  onClose,
  continueWith,
  chooseCar,
  charge,
  oilChange,
  createdVehicleId,
  expenseDraft,
  serviceVisitDraft,
  renewalType,
  reminderDraft,
}: {
  type: Kind | "vehicle" | "reminder" | "document" | "category";
  record?: RecordBase;
  onClose: () => void;
} & RecordFormOptions) {
  const { state, selected, save, upload, notify, open, setSelected, setPage } =
    useApp();
  const isCharge =
    type === "expense" && (charge || Boolean(record?.charge_kwh));
  const submitting = useRef(false);
  const renewal =
    type === "expense"
      ? (record?.renewal as RenewalData | undefined)
      : undefined;
  const renewalKind = renewal?.type ?? renewalType;
  const reminderRenewalType =
    type === "reminder"
      ? ((record?.renewal_schedule as RenewalSchedule | undefined)?.type ??
        reminderDraft?.renewalType)
      : undefined;
  const allowedVehicles = state.vehicles.filter(
    (v) => !["reminder", "document"].includes(type) || v.can_edit !== false,
  );
  const [vehicleId, setVehicleId] = useState(
    record?.vehicle_id ||
      createdVehicleId ||
      expenseDraft?.vehicleId ||
      serviceVisitDraft?.vehicleId ||
      (chooseCar
        ? ""
        : allowedVehicles.find((v) => v.id === selected)?.id ||
          allowedVehicles[0]?.id ||
          ""),
  );
  const vehicle = state.vehicles.find((v) => v.id === vehicleId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState<RecordBase | undefined>(undefined);
  const [files, setFiles] = useState<File[]>([]);
  const [items, setItems] = useState<Item[]>(record?.items || []);
  const [spokenStation, setSpokenStation] = useState<{
    vehicle: string;
    name: string;
  }>();
  const [openedAt] = useState(() => new Date());
  const [fuelValues, setFuelValues] = useState<FuelValues>({
    liters: String(record?.liters ?? ""),
    price: String(record?.price ?? ""),
    amount: String(record?.amount ?? ""),
  });
  const form = useRef<HTMLFormElement>(null);
  const title = isCharge
    ? tr("Зарядка")
    : renewalKind
      ? tr(renewalLabels[renewalKind])
      : type === "vehicle"
        ? record
          ? tr("Профиль автомобиля")
          : tr("Новый автомобиль")
        : type === "document"
          ? tr("Добавить документ")
          : type === "reminder"
            ? record
              ? tr("Настроить напоминание")
              : tr("Новое напоминание")
            : type === "category"
              ? tr("Новая категория")
              : `${record ? tr("Редактировать · ") : ""}${kindNames[type]}`;
  function close() {
    if (submitting.current) return;
    if (
      dirty &&
      !confirm(tr("Закрыть форму и потерять несохранённые изменения?"))
    )
      return;
    onClose();
  }
  function chooseFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const list = Array.from(e.target.files || []);
    if (list.some((f) => f.size > 20 * 1024 * 1024)) {
      setError(tr("Каждый файл должен быть меньше 20 МБ"));
      return;
    }
    setFiles(list);
    setDirty(true);
  }
  function updateItem(index: number, key: keyof Item, value: string) {
    setItems((prev) =>
      prev.map((i, n) => (n === index ? { ...i, [key]: value } : i)),
    );
    setDirty(true);
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    let accepted: RecordBase | undefined;
    setBusy(true);
    setError("");
    try {
      let undo: (() => void) | undefined;
      const fields = new FormData(e.currentTarget);
      const data: Record<string, any> = Object.fromEntries(fields);
      delete data.file;
      if (type === "vehicle") {
        data.purchase_odometer_known = data.purchase_odometer !== "";
        if (!data.purchase_odometer_known) data.purchase_odometer = 0;
        if (!record && !saved && data.initial_odometer) {
          data.initial_reading = {
            odometer: data.initial_odometer,
            occurred_at: today(),
          };
        }
        delete data.initial_odometer;
      }
      for (const key of ["full", "gap", "odometer_confirmed", "enabled"])
        if (form.current?.elements.namedItem(key))
          data[key] = (
            form.current.elements.namedItem(key) as HTMLInputElement
          ).checked;
      if (type !== "vehicle" && type !== "category")
        data.vehicle_id = vehicleId;
      if (reminderRenewalType) {
        data.renewal_schedule = {
          type: reminderRenewalType,
          lead_days: Number(data.warning_days),
        };
      }
      if (type === "document") {
        if (!files.length)
          throw new Error(tr("Выберите документ для загрузки"));
        await upload(files[0], data as Record<string, string>);
      } else {
        if (
          ["expense", "fuel", "maintenance", "odometer", "note"].includes(type)
        ) {
          data.kind = type;
          data.items = items;
          if (type === "maintenance") {
            data.maintenance_groups = fields.getAll("maintenance_groups");
            applyVisitFields(data, record);
          }
          if (type === "expense" && renewalKind) {
            if (data.renewal_expires_on < data.occurred_at.slice(0, 10))
              throw new Error(
                tr("Срок действия не может закончиться до даты оплаты."),
              );
            const nextRenewal: RenewalData = {
              type: renewalKind,
              expires_on: data.renewal_expires_on,
            };
            if (renewalKind === "registration")
              nextRenewal.inspection_status =
                data.renewal_inspection as InspectionStatus;
            data.renewal = nextRenewal;
            delete data.renewal_expires_on;
            delete data.renewal_inspection;
          }
          if (type === "fuel") {
            const { occurred_hour, occurred_minute } = data;
            data.occurred_at += `T${occurred_hour}:${occurred_minute}`;
            delete data.occurred_hour;
            delete data.occurred_minute;
            Object.assign(data, fuelValues);
          }
        }
        const entity =
          type === "vehicle"
            ? "vehicle"
            : type === "category"
              ? "category"
              : type === "reminder"
                ? "reminder"
                : "event";
        const attachments =
          entity === "event"
            ? files.map((file) => ({
                file,
                document_type: renewalKind
                  ? "Прочее"
                  : type === "maintenance"
                    ? "Заказ-наряд"
                    : type === "fuel"
                      ? "Чек"
                      : "Фотография",
              }))
            : [];
        const result = await save(
          entity,
          data,
          saved || record,
          undefined,
          attachments,
        );
        if (
          entity === "event" &&
          !record &&
          !saved &&
          !result.pending &&
          !files.length &&
          !data.visit_links &&
          !renewalKind &&
          !serviceVisitDraft
        ) {
          undo = () => {
            void save("event", {}, result, "delete").catch((error) =>
              notify((error as Error).message),
            );
          };
        }
        accepted = result;
        setSaved(result);
        if (files.length && entity !== "event") {
          if (result.pending)
            throw new Error(
              tr(
                "Запись сохранена офлайн. Файлы выберите и загрузите после синхронизации.",
              ),
            );
          for (const file of files) {
            const attachment = await upload(file, {
              vehicle_id: type === "vehicle" ? result.id : vehicleId,
              event_id: "",
              title: file.name,
              document_type: "Фотография",
            });
            if (type === "vehicle")
              await save(
                "vehicle",
                { ...result, photo_id: attachment.id },
                result,
              );
          }
        }
      }
      setDirty(false);
      const summary =
        accepted &&
        !record &&
        type !== "vehicle" &&
        type !== "category" &&
        type !== "reminder"
          ? [
              vehicle?.name,
              type === "fuel"
                ? number(Number(accepted.liters), 3) + " " + volumeShort(vUnit)
                : isCharge
                  ? tr("Зарядка")
                  : kindNames[type],
              accepted.amount_minor != null &&
              ["expense", "fuel", "maintenance"].includes(type)
                ? money(accepted.amount_minor, accepted.currency)
                : "",
            ]
              .filter(Boolean)
              .join(" · ")
          : "";
      if (!(type === "vehicle" && continueWith && !accepted?.pending))
        notify(
          accepted?.pending
            ? [summary, tr("Сохранено на устройстве · ожидает синхронизации")]
                .filter(Boolean)
                .join(" · ")
            : record
              ? tr("Изменения сохранены")
              : summary || tr("Готово. История стала полнее."),
          undo,
          Boolean(undo),
        );
      onClose();
      if (
        oilChange &&
        type === "maintenance" &&
        accepted &&
        vehicle?.can_edit !== false &&
        !record
      ) {
        setSelected(vehicleId);
        open("reminder", undefined, {
          chooseCar: false,
          reminderDraft: {
            title: accepted.description || tr("Замена моторного масла"),
            due_date: "",
          },
        });
      }
      if (type === "vehicle" && !record && accepted) {
        if (continueWith || !state.vehicles.length) setSelected(accepted.id);
        if (continueWith === "import") {
          requestOwnershipTab("import");
          setPage("maintenance");
        } else if (continueWith)
          open(continueWith, undefined, {
            charge,
            oilChange,
            createdVehicleId: accepted.id,
            chooseCar: false,
          });
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const allCategories = [
    ...categories,
    ...state.categories.filter((c) => !c.deleted).map((c) => c.name),
  ];
  function applyOcr(
    fields: OcrFields,
    source?: File,
    recognizedItems: Item[] = [],
  ) {
    if (recognizedItems.length && items.length)
      throw new Error(
        tr("В записи уже есть позиции. Добавьте новые вручную после проверки."),
      );
    if (fields.amount && items.length)
      throw new Error(
        tr(
          "В записи уже есть позиции. Проверьте их итог перед переносом суммы.",
        ),
      );
    for (const [name, value] of Object.entries(fields)) {
      if (type === "fuel" && ["amount", "liters", "price"].includes(name))
        continue;
      const input = form.current?.elements.namedItem(name) as
        HTMLInputElement | HTMLTextAreaElement | null;
      if (input)
        input.value =
          name === "occurred_at" && type !== "fuel" ? value + "T12:00" : value;
    }
    if (type === "fuel")
      setFuelValues((current) => ({
        ...current,
        ...(fields.amount === undefined ? {} : { amount: fields.amount }),
        ...(fields.liters === undefined ? {} : { liters: fields.liters }),
        ...(fields.price === undefined ? {} : { price: fields.price }),
      }));
    if (source) setFiles((current) => [...current, source]);
    if (recognizedItems.length) setItems(recognizedItems);
    setDirty(true);
  }
  const dUnit = distanceUnit(state);
  const vUnit = volumeUnit(state);
  const lastFuel =
    type === "fuel" && !record
      ? state.events
          .filter(
            (e) =>
              !e.deleted && e.vehicle_id === vehicleId && e.kind === "fuel",
          )
          .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0]
      : undefined;
  const [currencyInput, setCurrencyInput] = useState<string>();
  const activeCurrency =
    currencyInput ??
    (record?.currency ||
      expenseDraft?.currency ||
      (type === "vehicle"
        ? defaultCurrency(state)
        : defaultCurrency(state, vehicle)));
  const sym = currencySymbol(activeCurrency);
  const purchasePriceLabel =
    activeCurrency === "RUB"
      ? tr("Цена покупки, ₽")
      : `${tr("Цена покупки")}, ${sym}`;
  const amountLabel =
    activeCurrency === "RUB" ? tr("Сумма, ₽") : `${tr("Сумма")}, ${sym}`;
  const unitPriceLabel =
    activeCurrency === "RUB" ? tr("Цена, ₽") : `${tr("Цена")}, ${sym}`;
  const discountLabel =
    activeCurrency === "RUB" ? tr("Скидка, ₽") : `${tr("Скидка")}, ${sym}`;
  const adjustmentLabel =
    activeCurrency === "RUB"
      ? tr("Корректировка итога, ₽ (можно отрицательную)")
      : `${tr("Корректировка итога (можно отрицательную)")}, ${sym}`;
  const fuelVolumeLabel = vUnit === "l" ? tr("Литры") : tr("Галлоны");
  const fuelPriceLabel =
    vUnit === "l"
      ? activeCurrency === "RUB"
        ? tr("Цена за литр, ₽")
        : `${tr("Цена за литр")}, ${sym}`
      : activeCurrency === "RUB"
        ? tr("Цена за галлон, ₽")
        : `${tr("Цена за галлон")}, ${sym}`;
  return (
    <Sheet open onClose={close} title={tr(title)} wide={type === "vehicle"}>
      <form
        ref={form}
        data-record-form=""
        data-vehicle-id={vehicleId}
        data-dirty={dirty}
        aria-busy={busy}
        className={
          type === "fuel"
            ? "record-form record-form--fuel"
            : type === "vehicle"
              ? "record-form vehicle-create"
              : "record-form"
        }
        onSubmit={submit}
        onChange={(e) => {
          setDirty(true);
          if (
            e.target instanceof HTMLInputElement &&
            e.target.name === "currency" &&
            ["fuel", "expense"].includes(type)
          )
            setCurrencyInput(e.target.value.trim().toUpperCase());
        }}
      >
        <datalist id="currency-options">
          {CURRENCIES.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {type !== "vehicle" && type !== "category" && (
          <label>
            {tr("Автомобиль")}
            <select
              value={vehicleId}
              disabled={
                !!record || !!serviceVisitDraft || !!reminderRenewalType
              }
              onChange={(e) => {
                setCurrencyInput(undefined);
                setVehicleId(e.target.value);
              }}
              required
            >
              {chooseCar && (
                <option value="" disabled>
                  {tr("Выберите автомобиль")}
                </option>
              )}
              {allowedVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.status !== "active" ? tr(" · архив") : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {!state.vehicles.length &&
          type !== "vehicle" &&
          type !== "category" && (
            <div className="error-box">
              {tr("Сначала добавьте автомобиль в гараж.")}
            </div>
          )}
        {type === "vehicle" ? (
          <>
            <Field
              label={tr("Название автомобиля")}
              name="name"
              value={record?.name}
              required
              placeholder={tr("Например, Volvo XC60")}
            />
            {continueWith === "import" && (
              <p className="field-help">
                {tr("После сохранения выберите CSV для этого автомобиля.")}
              </p>
            )}
            <div className="field-grid">
              {!record && (
                <Field
                  label={
                    tr("Пробег сейчас") +
                    " · " +
                    (dUnit === "mi" ? tr(" ми") : tr(" км"))
                  }
                  name="initial_odometer"
                  type="number"
                  step="1"
                />
              )}
              <Field
                label={
                  dUnit === "mi"
                    ? tr("Пробег при покупке, ми")
                    : tr("Пробег при покупке, км")
                }
                name="purchase_odometer"
                type="number"
                step="1"
                value={
                  record?.purchase_odometer_known === false
                    ? ""
                    : (record?.purchase_odometer ?? "")
                }
              />
            </div>
            <p className="field-help">
              {tr(
                "Не знаете пробег при покупке? Оставьте поле пустым. Ноль означает новую машину.",
              )}
            </p>
            <details
              className="vehicle-extra"
              open={!!record || !!state.vehicles.length}
            >
              <summary>
                {tr("Подробнее")}
                <ChevronDown size={16} />
              </summary>
              <div className="form-stack">
                <VehicleIdentityFields
                  record={record}
                  vehicles={state.vehicles}
                  onDirty={() => setDirty(true)}
                />
                <div className="field-grid">
                  <Field
                    label={tr("Год выпуска")}
                    name="year"
                    type="number"
                    value={record?.year}
                  />
                  <Field
                    label={tr("Госномер")}
                    name="plate"
                    value={record?.plate}
                    placeholder={tr("А777АА 777")}
                  />
                </div>
                <div className="field-grid">
                  <Field
                    label={tr("Дата покупки")}
                    name="purchase_date"
                    type="date"
                    value={record?.purchase_date}
                  />
                  <Field
                    label={purchasePriceLabel}
                    name="purchase_amount"
                    type="number"
                    step="0.01"
                    value={
                      record?.purchase_minor ? record.purchase_minor / 100 : ""
                    }
                  />
                </div>
                <label className="upload-zone">
                  <Upload size={24} />
                  <strong>
                    {files.length
                      ? files[0].name
                      : tr("Фотография вашего автомобиля")}
                  </strong>
                  <span>{tr("JPEG, PNG, WebP · до 20 МБ")}</span>
                  <small>
                    {tr(
                      "Обложка будет видна всем участникам этого автомобиля.",
                    )}
                  </small>
                  <input
                    name="file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={chooseFiles}
                  />
                </label>
                <details open={!!record}>
                  <summary>
                    {tr("Характеристики и владение")}
                    <ChevronDown size={16} />
                  </summary>
                  <div className="field-grid">
                    <Field
                      label={tr("Поколение")}
                      name="generation"
                      value={record?.generation}
                    />
                    <Field
                      label={tr("Комплектация")}
                      name="trim"
                      value={record?.trim}
                    />
                    <Field label="VIN" name="vin" value={record?.vin} />
                    <Field
                      label={tr("Коробка передач")}
                      name="transmission"
                      value={record?.transmission}
                    />
                    <Field
                      label={tr("Привод")}
                      name="drive"
                      value={record?.drive}
                    />
                    <Field
                      label={tr("Топливо")}
                      name="fuel"
                      value={record?.fuel}
                    />
                    <Field
                      label={tr("Валюта")}
                      name="currency"
                      value={record?.currency || defaultCurrency(state)}
                      list="currency-options"
                    />
                  </div>
                  <Field label={tr("Статус")} name="status">
                    <select
                      name="status"
                      defaultValue={record?.status || "active"}
                    >
                      <option value="active">{tr("В гараже")}</option>
                      <option value="archived">{tr("В архиве")}</option>
                      <option value="sold">{tr("Продан")}</option>
                    </select>
                  </Field>
                  <div className="field-grid">
                    <Field
                      label={tr("Дата продажи")}
                      name="sale_date"
                      type="date"
                      value={record?.sale_date}
                    />
                    <Field
                      label={tr("Цена продажи")}
                      name="sale_amount"
                      type="number"
                      step="0.01"
                      value={record?.sale_minor ? record.sale_minor / 100 : ""}
                    />
                  </div>
                  <Field
                    label={tr("Заметки")}
                    name="notes"
                    value={record?.notes}
                  />
                </details>
              </div>
            </details>
          </>
        ) : type === "category" ? (
          <>
            <Field
              label={tr("Название категории")}
              name="name"
              value={record?.name}
              required
            />
            <Field label={tr("Родительская категория")} name="parent_id">
              <select name="parent_id" defaultValue="">
                <option value="">{tr("Самостоятельная категория")}</option>
                {state.categories
                  .filter((c) => !c.parent_id && !c.deleted)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </Field>
          </>
        ) : type === "document" ? (
          <>
            <Field label={tr("Название")} name="title" required />
            <Field label={tr("Тип документа")} name="document_type">
              <select name="document_type">
                {documentTypes.map((t) => (
                  <option key={t} value={t}>
                    {tr(t)}
                  </option>
                ))}
              </select>
            </Field>
            <div className="field-grid">
              <Field label={tr("Дата выдачи")} name="issued" type="date" />
              <Field label={tr("Действует до")} name="expires" type="date" />
            </div>
            <Field label={tr("Связать с событием")} name="event_id">
              <select name="event_id" defaultValue={record?.event_id || ""}>
                <option value="">{tr("Документ автомобиля")}</option>
                {state.events
                  .filter((e) => e.vehicle_id === vehicleId && !e.deleted)
                  .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.occurred_at.slice(0, 10)} ·{" "}
                      {e.description || kindNames[e.kind]}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={tr("Заметка")} name="notes" />
            <label className="upload-zone">
              <Upload size={24} />
              <strong>{files[0]?.name || tr("Выберите файл")}</strong>
              <span>{tr("Изображение, PDF или другой файл · до 20 МБ")}</span>
              <input name="file" type="file" onChange={chooseFiles} required />
            </label>
          </>
        ) : type === "reminder" ? (
          <>
            <Field
              label={tr("Что нужно сделать")}
              name="title"
              value={record?.title ?? reminderDraft?.title}
              required
              placeholder={tr("Замена моторного масла")}
            />
            {reminderRenewalType ? (
              <>
                <div className="field-grid">
                  <Field
                    label={tr("К дате")}
                    name="due_date"
                    type="date"
                    value={record?.due_date ?? reminderDraft?.due_date}
                    readOnly
                  />
                  <Field
                    label={tr("Предупредить за, дней")}
                    name="warning_days"
                  >
                    <select
                      name="warning_days"
                      defaultValue={record?.renewal_schedule?.lead_days ?? 30}
                    >
                      {[7, 14, 30].map((days) => (
                        <option key={days} value={days}>
                          {days}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <p className="field-help">
                  {tr("Срок обновится, когда появится новое продление.")}
                </p>
              </>
            ) : (
              <>
                <div className="field-grid">
                  <Field
                    label={tr("К дате")}
                    name="due_date"
                    type="date"
                    value={record?.due_date ?? reminderDraft?.due_date}
                  />
                  <Field
                    label={
                      dUnit === "mi"
                        ? tr("На пробеге, ми")
                        : tr("На пробеге, км")
                    }
                    name="due_odometer"
                    type="number"
                    step="1"
                    value={record?.due_odometer}
                  />
                </div>
                <p className="field-help">
                  {tr(
                    "Если заданы оба условия, напомним при наступлении любого.",
                  )}
                </p>
                <div className="field-grid">
                  <Field
                    label={tr("Предупредить за, дней")}
                    name="warning_days"
                    type="number"
                    value={record?.warning_days ?? 30}
                  />
                  <Field
                    label={
                      dUnit === "mi"
                        ? tr("Предупредить за, ми")
                        : tr("Предупредить за, км")
                    }
                    name="warning_km"
                    type="number"
                    value={record?.warning_km ?? 1000}
                  />
                  <Field
                    label={tr("Повтор каждые, дней")}
                    name="repeat_days"
                    type="number"
                    value={record?.repeat_days || 0}
                  />
                  <Field
                    label={
                      dUnit === "mi"
                        ? tr("Повтор каждые, ми")
                        : tr("Повтор каждые, км")
                    }
                    name="repeat_km"
                    type="number"
                    value={record?.repeat_km || 0}
                  />
                </div>
              </>
            )}
            <Field
              name="assignee"
              label={tr("Ответственный")}
              value={record?.assignee}
            />
            <label className="check-field">
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={record?.enabled ?? true}
              />
              {tr("Напоминание включено")}
            </label>
            <details
              className="advanced-fields"
              open={record?.estimated_cost_minor != null}
            >
              <summary>
                {tr("Плановая стоимость обслуживания ")}
                <ChevronDown size={16} />
              </summary>
              <p className="field-help">
                {tr(
                  "Необязательная оценка для плана. Пусто — стоимость неизвестна. Фактический расход вносится отдельно.",
                )}
              </p>
              <div className="field-grid">
                <Field
                  label={tr("Ориентировочная стоимость")}
                  name="estimated_cost"
                  type="number"
                  step="0.01"
                  value={
                    record?.estimated_cost_minor == null
                      ? ""
                      : record.estimated_cost_minor / 100
                  }
                />
                <Field
                  key={`cost-curr-${vehicleId}`}
                  label={tr("Валюта оценки")}
                  name="cost_currency"
                  value={
                    record?.cost_currency || defaultCurrency(state, vehicle)
                  }
                  list="currency-options"
                />
              </div>
            </details>
          </>
        ) : (
          <>
            {type === "fuel" && (
              <FuelAmountFields
                values={fuelValues}
                labels={{
                  liters: fuelVolumeLabel,
                  price: fuelPriceLabel,
                  amount: amountLabel,
                }}
                currency={activeCurrency}
                volume={vUnit}
                onChange={(key, value) => {
                  setFuelValues((previous) => ({ ...previous, [key]: value }));
                }}
              />
            )}
            <div className="field-grid">
              <Field
                label={
                  renewalKind
                    ? "Дата оплаты"
                    : type === "fuel"
                      ? "Дата"
                      : "Дата и время"
                }
                name="occurred_at"
                type={type === "fuel" ? "date" : "datetime-local"}
                value={
                  type === "fuel"
                    ? record?.occurred_at?.slice(0, 10) || today(openedAt)
                    : renewalKind && record?.occurred_at?.length === 10
                      ? record.occurred_at + "T12:00"
                      : record?.occurred_at?.slice(0, 16) || today() + "T12:00"
                }
                required
              />
              {renewalKind ? (
                <Field
                  label="Действует до"
                  name="renewal_expires_on"
                  type="date"
                  value={renewal?.expires_on}
                  required
                />
              ) : (
                <Field
                  key={vehicleId}
                  label={dUnit === "mi" ? tr("Пробег, ми") : tr("Пробег, км")}
                  name="odometer"
                  type="number"
                  step="1"
                  value={
                    (type !== "fuel" || record?.vehicle_id === vehicleId
                      ? record?.odometer
                      : undefined) ??
                    (vehicle?.purchase_odometer_known === false &&
                    !vehicle.current_odometer
                      ? undefined
                      : vehicle?.current_odometer) ??
                    ""
                  }
                  required={type === "fuel" || type === "odometer"}
                />
              )}
            </div>
            {type === "fuel" && (
              <div className="quick-flags">
                {" "}
                <label className="check-field">
                  <input
                    name="full"
                    type="checkbox"
                    defaultChecked={record?.full ?? false}
                  />
                  {tr("Полный бак")}
                </label>
                <label className="check-field">
                  <input
                    name="gap"
                    type="checkbox"
                    defaultChecked={record?.gap ?? false}
                  />
                  {tr("Перед этой записью была пропущенная заправка")}
                </label>
                <p className="field-help">
                  {tr(
                    "Пропуск прерывает расчёт расхода до следующего полного бака.",
                  )}
                </p>
              </div>
            )}
            {lastFuel &&
              lastFuel.price > 0 &&
              lastFuel?.currency === activeCurrency &&
              !fuelValues.price &&
              (!fuelValues.amount || !fuelValues.liters) && (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => applyOcr({ price: String(lastFuel.price) })}
                >
                  {tr("Последняя цена")} · {lastFuel.price} {activeCurrency}
                </button>
              )}
            {!record &&
              !items.length &&
              !renewalKind &&
              ["fuel", "expense", "odometer"].includes(type) && (
                <VoiceEntry
                  key={vehicleId}
                  kind={type}
                  apply={({ station, ...fields }) => {
                    if (station)
                      setSpokenStation({ vehicle: vehicleId, name: station });
                    applyOcr(fields);
                  }}
                  currency={activeCurrency}
                  metric={dUnit === "km"}
                  litres={vUnit === "l"}
                />
              )}
            {["fuel", "expense", "maintenance", "odometer"].includes(type) && (
              <OcrReview kind={type} vehicleId={vehicleId} onApply={applyOcr} />
            )}
            {isCharge && (
              <div className="field-grid">
                <Field
                  name="charge_kwh"
                  type="number"
                  step="0.001"
                  required
                  label={tr("Энергия, кВт·ч")}
                  value={record?.charge_kwh}
                />
                <Field
                  name="station"
                  label={tr("Станция зарядки")}
                  value={record?.station}
                />
              </div>
            )}
            {renewalKind === "registration" && (
              <Field label="Техосмотр" name="renewal_inspection">
                <select
                  name="renewal_inspection"
                  defaultValue={renewal?.inspection_status ?? "pending"}
                >
                  {Object.entries(inspectionLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {tr(label)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {type === "fuel" ? (
              <>
                <div className="field-grid">
                  <Field label="Часы (24 ч)" name="occurred_hour">
                    <select
                      name="occurred_hour"
                      defaultValue={
                        record
                          ? record.occurred_at?.slice(11, 13) || "12"
                          : clockOptions[openedAt.getHours()]
                      }
                      required
                    >
                      {clockOptions.slice(0, 24).map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Минуты" name="occurred_minute">
                    <select
                      name="occurred_minute"
                      defaultValue={
                        record
                          ? record.occurred_at?.slice(14, 16) || "00"
                          : clockOptions[openedAt.getMinutes()]
                      }
                      required
                    >
                      {clockOptions.map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <FuelDetailsFields
                  stationHint={
                    spokenStation?.vehicle === vehicleId
                      ? spokenStation
                      : undefined
                  }
                  key={vehicleId}
                  record={record}
                  vehicle={vehicle}
                  events={state.events}
                  onDirty={() => setDirty(true)}
                />
              </>
            ) : type === "expense" || type === "maintenance" ? (
              <>
                {type === "maintenance" && vehicle?.can_edit !== false && (
                  <label>
                    {tr("Готовый шаблон")}
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const input = form.current?.elements.namedItem(
                          "description",
                        ) as HTMLInputElement;
                        if (input) input.value = e.target.value;
                        setDirty(true);
                      }}
                    >
                      <option value="">{tr("Выберите работу")}</option>
                      {maintenanceTemplates.map((t) => (
                        <option key={t} value={t}>
                          {tr(t)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="field-grid">
                  <Field
                    label={amountLabel}
                    name="amount"
                    type="number"
                    step="0.01"
                    value={record?.amount ?? expenseDraft?.amount ?? ""}
                    required={!items.length}
                  />
                  <Field label={tr("Категория")} name="category">
                    <select
                      name="category"
                      defaultValue={
                        record?.category ||
                        expenseDraft?.category ||
                        (isCharge
                          ? "Топливо"
                          : renewalKind === "insurance"
                            ? "Страхование"
                            : renewalKind === "registration"
                              ? "Налоги"
                              : type === "maintenance"
                                ? "Плановое ТО"
                                : "Прочее")
                      }
                    >
                      {allCategories.map((c) => (
                        <option key={c} value={c}>
                          {categoryLabel(c)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </>
            ) : null}
            <Field
              label={type === "note" ? tr("Ваша заметка") : tr("Описание")}
              name="description"
              value={
                record?.description ??
                expenseDraft?.description ??
                (oilChange ? tr("Замена моторного масла") : undefined) ??
                (serviceVisitDraft?.reminderId
                  ? state.reminders.find(
                      (r) => r.id === serviceVisitDraft.reminderId,
                    )?.title
                  : undefined)
              }
              required={type === "note"}
              placeholder={
                type === "maintenance"
                  ? tr("Что сделали с автомобилем?")
                  : tr("Что важно сохранить?")
              }
            />
            {type === "maintenance" && (
              <>
                {vehicle && (
                  <VisitPicker
                    key={vehicle.id}
                    vehicle={vehicle}
                    record={record}
                    draft={serviceVisitDraft}
                  />
                )}
                {serviceVisitDraft?.concernIds.length ? (
                  <p className="field-help">
                    {tr(
                      "После сохранения будут закрыты выбранные задачи для СТО.",
                    )}
                  </p>
                ) : null}
                <label>
                  {tr("Что проверить после визита")}
                  <textarea
                    name="service_visit_follow_up"
                    maxLength={1500}
                    defaultValue={record?.service_visit?.follow_up ?? ""}
                  />
                </label>
              </>
            )}
            {(type === "maintenance" || type === "expense") && (
              <details open={type === "maintenance" || !!items.length}>
                <summary>
                  {tr("Позиции, запчасти и работы")}
                  <ChevronDown size={16} />
                </summary>
                <p className="field-help">
                  {tr(
                    "Если есть позиции, итог рассчитывается из них, а не из поля «Сумма».",
                  )}
                </p>
                <div className="items-list">
                  {items.map((item, index) => (
                    <div className="item-editor" key={index}>
                      <div className="item-editor-title">
                        <span>
                          {tr("ПОЗИЦИЯ ")}
                          {index + 1}
                        </span>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={tr("Удалить позицию {0}", [index + 1])}
                          onClick={() =>
                            setItems((v) => v.filter((_, i) => i !== index))
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <label>
                        {tr("Название")}
                        <input
                          value={item.name}
                          onChange={(e) =>
                            updateItem(index, "name", e.target.value)
                          }
                          required
                        />
                      </label>
                      <label>
                        {tr("Артикул")}
                        <input
                          value={item.part_number}
                          onChange={(e) =>
                            updateItem(index, "part_number", e.target.value)
                          }
                        />
                      </label>
                      <div className="field-grid">
                        {(
                          [
                            ["brand", "Производитель позиции", 100],
                            ["specification", "Допуск или спецификация", 150],
                            ["unit", "Единица количества", 24],
                          ] as const
                        ).map(([key, label, maxLength]) => (
                          <label key={key}>
                            {tr(label)}
                            <input
                              maxLength={maxLength}
                              value={item[key] ?? ""}
                              onChange={(e) =>
                                updateItem(index, key, e.target.value)
                              }
                            />
                          </label>
                        ))}
                      </div>
                      <div className="field-grid three">
                        {(
                          [
                            ["quantity", tr("Кол-во")],
                            ["unit_price", unitPriceLabel],
                            ["discount", discountLabel],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key}>
                            {tr(label)}
                            <input
                              type="number"
                              step="0.01"
                              min={key === "quantity" ? "0.01" : "0"}
                              required
                              value={item[key]}
                              onChange={(e) =>
                                updateItem(index, key, e.target.value)
                              }
                            />
                          </label>
                        ))}
                      </div>
                      {item.amount_minor != null && (
                        <small>
                          {tr("Сохранённый итог: ")}
                          {money(item.amount_minor, activeCurrency)}
                        </small>
                      )}
                    </div>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="full"
                  onClick={() =>
                    setItems((v) => [
                      ...v,
                      {
                        name: "",
                        part_number: "",
                        quantity: "1",
                        unit_price: "0",
                        discount: "0",
                      },
                    ])
                  }
                >
                  <Plus size={17} />
                  {tr("Добавить позицию")}
                </Button>
                <Field
                  label={adjustmentLabel}
                  name="adjustment"
                  type="number"
                  step="0.01"
                  value={record?.adjustment || "0"}
                />
              </details>
            )}
            <details>
              <summary>
                {tr("Дополнительные поля")}
                <ChevronDown size={16} />
              </summary>
              <div className="field-grid">
                <Field
                  label={tr("Сервис / продавец")}
                  name="vendor"
                  value={record?.vendor}
                />
                <Field
                  label={tr("Адрес сервиса")}
                  name="service_address"
                  value={record?.service_address}
                />
                <Field
                  label={tr("Широта сервиса")}
                  name="service_latitude"
                  type="number"
                  step="any"
                  value={record?.service_latitude}
                />
                <Field
                  label={tr("Долгота сервиса")}
                  name="service_longitude"
                  type="number"
                  step="any"
                  value={record?.service_longitude}
                />
                <Field
                  label={tr("Способ оплаты")}
                  name="payment"
                  value={record?.payment}
                />
                <Field label={tr("Теги")} name="tags" value={record?.tags} />
                {renewalKind && record?.odometer != null && (
                  <input
                    type="hidden"
                    name="odometer"
                    value={record.odometer}
                  />
                )}
                <Field
                  key={`curr-${vehicleId}`}
                  label={tr("Валюта")}
                  name="currency"
                  value={
                    record?.currency ||
                    expenseDraft?.currency ||
                    defaultCurrency(state, vehicle)
                  }
                  list="currency-options"
                />
              </div>
              {type === "maintenance" && (
                <>
                  <label>
                    {tr("Комментарий для отчёта о продаже")}
                    <textarea
                      name="report_comment"
                      maxLength={300}
                      defaultValue={record?.report_comment ?? ""}
                    />
                  </label>
                  <fieldset>
                    <legend>{tr("Узлы для сводки в PDF")}</legend>
                    {(
                      [
                        ["engine_oil", "Моторное масло"],
                        ["gearbox", "Коробка передач"],
                        ["brakes", "Тормоза"],
                        ["spark_plugs", "Свечи зажигания"],
                        ["timing", "ГРМ"],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="check-field">
                        <input
                          type="checkbox"
                          name="maintenance_groups"
                          value={key}
                          defaultChecked={record?.maintenance_groups?.includes(
                            key,
                          )}
                        />
                        {tr(label)}
                      </label>
                    ))}
                  </fieldset>
                </>
              )}
              <p className="field-help">
                {tr(
                  "Адрес хранится локально. Координаты необязательны: добавьте их парой для просмотра карты. Геокодирование не выполняется.",
                )}
              </p>
              <label className="check-field warning-text">
                <input
                  type="checkbox"
                  name="odometer_confirmed"
                  defaultChecked={false}
                />
                <span>
                  {tr(
                    "Я проверил пробег и подтверждаю исправление, даже если оно нарушает хронологию",
                  )}
                </span>
              </label>
            </details>
            <label className="file-attach">
              <Upload size={17} />
              <span>
                {files.length
                  ? files.map((f) => f.name).join(", ")
                  : tr(
                      renewalKind === "registration"
                        ? "Прикрепить документ или отчёт техосмотра"
                        : renewalKind === "insurance"
                          ? "Прикрепить страховой полис"
                          : "Прикрепить чек, фото или заказ-наряд",
                    )}
              </span>
              <input name="file" type="file" multiple onChange={chooseFiles} />
            </label>
            <small className="muted">
              {tr("Вложения загружаются при подключении к серверу.")}
            </small>
          </>
        )}
        {error && (
          <div className="error-box" role="alert">
            <AlertTriangle size={16} />
            <span>{tr(error)}</span>
          </div>
        )}
        <div className="form-footer">
          <Button variant="outline" type="button" onClick={close}>
            {tr("Отмена")}
          </Button>
          <Button
            type="submit"
            disabled={
              busy || (!vehicleId && type !== "vehicle" && type !== "category")
            }
          >
            {busy
              ? tr("Сохраняем…")
              : saved
                ? tr("Повторить сохранение")
                : tr("Сохранить")}
            {!busy && <Check size={17} />}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
