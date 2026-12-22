import { useState } from "react";
import { Mic } from "lucide-react";
import { tr } from "./i18n";
import { distanceShort, volumeShort } from "./utils";
import type { OcrFields } from "./OcrReview";

type Suggestions = OcrFields & { station?: string };
export function spokenFields(
  input: string,
  kind: string,
  currency?: string,
): Suggestions {
  const text = input
    .toLowerCase()
    .replace(/(\d)[\u00a0\u202f ](?=\d{3}(?:\D|$))/g, "$1")
    .replace(/(\d),(\d)/g, "$1.$2");
  const fields: Suggestions = {};
  const units: Record<string, string> = {
    "₽": "RUB",
    руб: "RUB",
    "р.": "RUB",
    "€": "EUR",
    евро: "EUR",
    доллар: "USD",
    dollar: "USD",
    "₹": "INR",
    元: "CNY",
    "£": "GBP",
    $: "USD",
  };
  const explicit = text.match(
    /(?:^|[^\d.])(\d+(?:\.\d{1,2})?)\s*(₽|руб|р\.|€|dollar|доллар|евро|₹|元|£|\$|(?:rub|usd|eur|gbp|cny|inr|kzt|byn|try|aed|chf|cad|aud|pln|brl)\b)/u,
  );
  const code = explicit && (units[explicit[2]] || explicit[2].toUpperCase());
  const station = input
    .match(/(?:заправил(?:ся|ась) на|азс|station)\s+([^\d,;]{2,45})/iu)?.[1]
    ?.trim();
  if (station && kind === "fuel") fields.station = station;
  const amount =
    explicit?.[1] ??
    text.match(
      /(?:сумма|итого|amount|total|betrag|precio|金额|राशि|المبلغ)\s*[:=]?\s*(\d+(?:\.\d{1,2})?)(?![\d.])/u,
    )?.[1];
  const liters = text.match(
    /(?:^|[^\d.])(\d+(?:\.\d{1,3})?)\s*(?:литр|л(?:\s|,|$)|lit|l\b|升|लीटर|ली(?=\s|,|$)|لتر|ل(?=\s|,|$))/u,
  )?.[1];
  const odo =
    text.match(
      /(?:пробег|одометр|odometer|mileage|kilometerstand|compteur|kilometraje|里程|ओडोमीटर|عداد)\s*[:=]?\s*(\d+)(?![\d.])/u,
    )?.[1] ?? text.match(/(?:^|[^\d.])(\d+)\s*(?:км|km|公里|किमी|كم)/u)?.[1];
  if (
    amount &&
    kind !== "odometer" &&
    (currency === undefined || !code || code === currency)
  )
    fields.amount = amount;
  if (liters && kind === "fuel") fields.liters = liters;
  if (odo) fields.odometer = odo;
  if (kind === "expense" && fields.amount) fields.description = input.trim();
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
  apply: (f: Suggestions) => void;
  currency: string;
  metric: boolean;
  litres: boolean;
}) {
  const [value, setValue] = useState("");
  const fields = spokenFields(value, kind, currency);
  if (fields.description) fields.description = value.trim();
  if (!metric) delete fields.odometer;
  if (!litres) delete fields.liters;
  const example = [
    kind === "fuel" && litres ? "42 " + volumeShort("l") : "",
    kind !== "odometer" ? "2800 " + currency : "",
    metric ? "84520 " + distanceShort("km") : "",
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
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
          maxLength={240}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={example}
        />
      </label>
      <output>
        {[
          fields.station,
          fields.amount && fields.amount + " " + currency,
          fields.liters && fields.liters + " " + volumeShort("l"),
          fields.odometer && fields.odometer + " " + distanceShort("km"),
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
