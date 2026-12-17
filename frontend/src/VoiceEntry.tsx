import { useState } from "react";
import { Mic } from "lucide-react";
import { tr, getLocale } from "./i18n";
import type { OcrFields } from "./OcrReview";

export function spokenFields(input: string, kind: string): OcrFields {
  const text = input
    .toLowerCase()
    .replace(/(\d)[\u00a0\u202f ](?=\d{3}(?:\D|$))/g, "$1")
    .replace(/(\d),(\d)/g, "$1.$2");
  const fields: OcrFields = {};
  const amount =
    text.match(
      /(?:^|[^\d.])(\d+(?:\.\d{1,2})?)\s*(?:₽|руб|р\.|€|eur|usd|dollar|rub|доллар|евро|₹|元|pesos?|ريال)/u,
    )?.[1] ??
    text.match(
      /(?:сумма|итого|amount|total|betrag|precio|金额|राशि|المبلغ)\s*[:=]?\s*(\d+(?:\.\d{1,2})?)(?![\d.])/u,
    )?.[1];
  const liters = text.match(
    /(?:^|[^\d.])(\d+(?:\.\d{1,3})?)\s*(?:литр|л(?:\s|,|$)|lit|l\b|升|लीटर|لتر)/u,
  )?.[1];
  const odo =
    text.match(
      /(?:пробег|одометр|odometer|mileage|kilometerstand|compteur|kilometraje|里程|ओडोमीटर|عداد)\s*[:=]?\s*(\d+)(?![\d.])/u,
    )?.[1] ?? text.match(/(?:^|[^\d.])(\d+)\s*(?:км|km|公里|किमी|كم)/u)?.[1];
  if (amount && kind !== "odometer") fields.amount = amount;
  if (liters && kind === "fuel") fields.liters = liters;
  if (odo) fields.odometer = odo;
  if (kind === "expense" && amount) fields.description = input.trim();
  return fields;
}
export function VoiceEntry({
  kind,
  apply,
  currency,
  metric,
  litres,
}: {
  kind: string;
  apply: (f: OcrFields) => void;
  currency: string;
  metric: boolean;
  litres: boolean;
}) {
  const [value, setValue] = useState("");
  const normalized = /^[A-Z]{3}$/.test(currency)
    ? value.replace(new RegExp("(\\d)\\s*" + currency + "\\b", "ig"), "$1 RUB")
    : value;
  const fields = spokenFields(normalized, kind);
  if (fields.description) fields.description = value.trim();
  if (!metric) delete fields.odometer;
  if (!litres) delete fields.liters;
  const example = [
    kind === "fuel" && litres ? "42 L" : "",
    kind !== "odometer" ? "2800 " + currency : "",
    metric ? "84520 km" : "",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <details className="voice-entry">
      <summary>
        <Mic size={16} /> {tr("Голосовой ввод")}
      </summary>
      <label>
        {tr("Надиктуйте с клавиатуры или введите текст")}
        <input
          type="text"
          maxLength={240}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={
            getLocale() === "ru"
              ? example.replace(" L", " л").replace(" km", " км")
              : example
          }
        />
      </label>
      <output>
        {[
          fields.amount && fields.amount + " " + currency,
          fields.liters && fields.liters + " L",
          fields.odometer && fields.odometer + " km",
        ]
          .filter(Boolean)
          .join(" · ")}
      </output>
      <button
        type="button"
        className="text-link"
        disabled={!Object.keys(fields).length}
        onClick={(e) => {
          apply(fields);
          e.currentTarget.closest("details")?.removeAttribute("open");
        }}
      >
        {tr("Перенести в форму")}
      </button>
    </details>
  );
}
