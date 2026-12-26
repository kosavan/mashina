import { tr } from "./i18n";
import { useState, useEffect, useRef } from "react";
import {
  FileDown,
  ShieldCheck,
  Image,
  Receipt,
  Fingerprint,
  Wrench,
  Paperclip,
  MessageSquare,
  MapPin,
} from "lucide-react";
import { useApp } from "./context";
import { Sheet } from "./components/ui/dialog";
import { Button } from "./components/ui/button";
import { apiResponse } from "./api";

export default function SaleReport({ vehicleId }: { vehicleId: string }) {
  const { session, state } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const [previewSize, setPreviewSize] = useState(0);
  const focusPreview = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (preview) focusPreview.current?.focus();
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);
  const privateOptions = {
    include_cover: false,
    include_costs: false,
    include_identifiers: false,
    include_descriptions: false,
    include_vin_suffix: false,
    include_workshops: false,
    include_document_markers: false,
    include_report_comments: false,
  };
  const [options, setOptions] = useState(privateOptions);
  const vehicle = state.vehicles.find((v) => v.id === vehicleId);
  const disclosures = [
    [
      "include_cover",
      tr("Обложка автомобиля"),
      tr(
        "Фото не анонимизируется: на нём могут быть номер и окружающая обстановка.",
      ),
      Image,
    ],
    [
      "include_costs",
      tr("Финансовые суммы"),
      tr(
        "Эксплуатационные расходы и отдельно цена покупки/продажи. Валюты не смешиваются.",
      ),
      Receipt,
    ],
    [
      "include_identifiers",
      tr("VIN и государственный номер"),
      tr(
        "Включайте только если готовы передать эти сведения получателю отчёта.",
      ),
      Fingerprint,
    ],
    [
      "include_descriptions",
      tr("Названия выполненных работ"),
      tr(
        "Свободный текст ваших записей. Проверьте, нет ли там личных сведений.",
      ),
      Wrench,
    ],
    [
      "include_vin_suffix",
      tr("Последние 6 знаков VIN"),
      tr("Подходит для сверки машины без полного VIN и номера."),
      Fingerprint,
    ],
    [
      "include_workshops",
      tr("Названия сервисов"),
      tr("Включает поле «Сервис / продавец» из записи обслуживания."),
      MapPin,
    ],
    [
      "include_document_markers",
      tr("Отметки о вложениях"),
      tr("Показывает наличие вложения без самого файла и его имени."),
      Paperclip,
    ],
    [
      "include_report_comments",
      tr("Комментарии для отчёта"),
      tr("Включает только комментарии, подготовленные для отчёта о продаже."),
      MessageSquare,
    ],
  ] as const;
  if (!vehicle || vehicle.can_edit === false) return null;
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <FileDown size={16} />
        {tr("Отчёт для продажи")}
      </Button>
      <Sheet
        open={open}
        onClose={() => {
          if (!busy) {
            setOpen(false);
            setPreview("");
            setOptions(privateOptions);
          }
        }}
        title={tr("История, которой можно поделиться")}
      >
        <form
          className="record-form report-form"
          onChange={(e) => {
            e.currentTarget.dataset.changed = "true";
            setPreview("");
          }}
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            const form = event.currentTarget;
            delete form.dataset.changed;
            const show =
              (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
                "value",
              ) === "preview";
            setBusy(true);
            setError("");
            try {
              if (!navigator.onLine)
                throw new Error(
                  tr("Для подготовки PDF нужно подключиться к вашему серверу."),
                );
              const dates = Object.fromEntries(
                new FormData(event.currentTarget),
              );
              const {
                include_vin_suffix,
                include_workshops,
                include_document_markers,
                include_report_comments,
                ...originalOptions
              } = options;
              const response = await apiResponse(
                `/vehicles/${vehicleId}/sale-report`,
                {
                  method: "POST",
                  body: JSON.stringify({
                    start: dates.start || "",
                    end: dates.end || "",
                    ...originalOptions,
                    ...(include_vin_suffix && { include_vin_suffix }),
                    ...(include_workshops && { include_workshops }),
                    ...(include_document_markers && {
                      include_document_markers,
                    }),
                    ...(include_report_comments && { include_report_comments }),
                  }),
                },
                session.csrf,
              );
              if (!response.ok) {
                const result = await response.json().catch(() => ({}));
                throw new Error(
                  typeof result.detail === "string"
                    ? result.detail
                    : tr(
                        "Не удалось подготовить отчёт. Проверьте даты и попробуйте снова.",
                      ),
                );
              }
              if (
                !response.headers
                  .get("Content-Type")
                  ?.startsWith("application/pdf")
              )
                throw new Error(
                  tr("Сервер вернул неподходящий файл. Повторите запрос."),
                );
              const blob = await response.blob();
              const url = URL.createObjectURL(blob);
              setPreviewSize(blob.size);
              if (show) {
                if (!form.isConnected || form.dataset.changed === "true")
                  URL.revokeObjectURL(url);
                else setPreview(url);
                return;
              }
              const link = document.createElement("a");
              link.href = url;
              link.download = "mashina-sale-report.pdf";
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="report-intro">
            <span className="event-icon">
              <FileDown size={24} />
            </span>
            <div>
              <h3>{vehicle.name}</h3>
              <p className="muted">
                {tr(
                  "Законченный PDF с характеристиками, пробегом и историей обслуживания.",
                )}
              </p>
            </div>
          </div>
          {session.demo && (
            <div className="info-box">
              {tr("Это демонстрационный отчёт с вымышленными данными.")}
            </div>
          )}
          <div className="field-grid">
            <label>
              {tr("Начало периода")}
              <input name="start" type="date" />
            </label>
            <label>
              {tr("Конец периода")}
              <input name="end" type="date" />
            </label>
          </div>
          <small className="muted">
            {tr(
              "Оставьте даты пустыми, чтобы включить всю историю. До 500 работ и 5 000 событий за период.",
            )}
          </small>
          <div className="report-presets">
            <Button
              variant="outline"
              type="button"
              disabled={busy}
              onClick={() => {
                setOptions(privateOptions);
                setPreview("");
              }}
            >
              {tr("Покупателю · скрыть личное")}
            </Button>
          </div>
          <details className="report-custom">
            <summary>{tr("Настроить состав")}</summary>
            <h3>{tr("Что раскрыть получателю")}</h3>
            <div className="report-options">
              {disclosures.map(([key, label, explanation, Icon]) => (
                <label className="report-option" key={key}>
                  <Icon size={20} />
                  <span>
                    <strong>{tr(label)}</strong>
                    <small>{explanation}</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={options[key]}
                    onChange={(e) =>
                      setOptions({
                        ...options,
                        ...(e.target.checked &&
                          key === "include_identifiers" && {
                            include_vin_suffix: false,
                          }),
                        ...(e.target.checked &&
                          key === "include_vin_suffix" && {
                            include_identifiers: false,
                          }),
                        [key]: e.target.checked,
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </details>
          <p aria-live="polite">
            <b>{tr("В отчёте дополнительно")}</b> ·{" "}
            {disclosures
              .filter(([key]) => options[key])
              .map(([, label]) => label)
              .join(", ") || tr("Ничего не выбрано")}
          </p>
          <div className="info-box">
            <ShieldCheck size={17} />
            <div>
              {tr(
                "PDF включает характеристики, пробег, сводку работ и сведения о позициях. Личные документы, обычные заметки и данные аккаунта остаются в гараже.",
              )}
            </div>
          </div>
          <p className="tiny muted">
            {tr(
              "Файл готовится на вашем сервере и скачивается на это устройство. Публичная ссылка не создаётся; никому ничего не отправляется.",
            )}
          </p>
          {error && (
            <div className="error-box" role="alert">
              {tr(error)}
            </div>
          )}
          {preview ? (
            <div className="pdf-preview">
              <strong>
                {vehicle.name} · PDF · {Math.ceil(previewSize / 1024)}{" "}
                {tr("КБ")}
              </strong>
              <a
                href={preview}
                target="_blank"
                rel="noreferrer"
                ref={focusPreview}
              >
                {tr("Открыть PDF отдельно")}
              </a>
              {navigator.pdfViewerEnabled !== false ? (
                <iframe title={tr("Предпросмотр PDF")} src={preview} />
              ) : (
                <p className="muted">
                  {tr(
                    "Встроенный просмотр недоступен. Откройте файл в приложении для PDF и проверьте его перед отправкой.",
                  )}
                </p>
              )}
              <a href={preview} download="mashina-sale-report.pdf">
                <FileDown size={17} />
                {tr("Скачать PDF")}
              </a>
            </div>
          ) : (
            <>
              <Button
                type="submit"
                variant="outline"
                value="preview"
                disabled={busy}
              >
                {tr("Предпросмотр PDF")}
              </Button>
              <Button disabled={busy}>
                <FileDown size={17} />
                {busy ? tr("Готовим ваш отчёт…") : tr("Скачать PDF")}
              </Button>
            </>
          )}
        </form>
      </Sheet>
    </>
  );
}
