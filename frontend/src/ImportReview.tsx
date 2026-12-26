import { useState } from "react";
import { useApp } from "./context";
import { api } from "./api";
import { tr } from "./i18n";
import { money, distanceShort, number } from "./utils";
import { Button } from "./components/ui/button";
import type { Entry } from "./types";
import "./import-review.css";

interface SummaryRow {
  occurred_at: string;
  amount_minor: number;
  currency: string;
  odometer?: number | null;
}

export function importSummary(rows: SummaryRow[]) {
  const sums = new Map<string, number>();
  const dates: string[] = [];
  const readings: number[] = [];
  for (const row of rows) {
    sums.set(row.currency, (sums.get(row.currency) ?? 0) + row.amount_minor);
    dates.push(row.occurred_at.slice(0, 10));
    if (row.odometer != null) readings.push(row.odometer);
  }
  dates.sort();
  return { sums, dates, readings };
}

export function ImportReview({
  rows,
  title,
}: {
  rows: SummaryRow[];
  title: string;
}) {
  if (!rows.length) return null;
  const { sums, dates, readings } = importSummary(rows);
  return (
    <div className="import-summary">
      <strong>
        {title} · {rows.length}
      </strong>
      <span dir="ltr">
        {dates[0]}
        {dates.at(-1) !== dates[0] && " – " + dates.at(-1)}
      </span>
      {readings.length > 0 && (
        <span>
          {tr("Пробег")} · {number(Math.min(...readings))} –{" "}
          {number(Math.max(...readings))} {distanceShort("km")}
        </span>
      )}
      {[...sums].map(([currency, value]) => (
        <b key={currency}>
          {currency} · {money(value, currency)}
        </b>
      ))}
    </div>
  );
}

export function ImportBatch({ entries }: { entries: Entry[] }) {
  const { selected, session, refresh, queue } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"undone" | "restored">();
  const canUndo = entries.every((e) => !e.deleted && e.version === 1);
  const canRestore = entries.every((e) => e.deleted && e.version === 2);
  const restore = status === "undone" || (status === undefined && canRestore);
  const label = restore ? tr("Восстановить импорт") : tr("Отменить импорт");
  return (
    <div className="import-batch">
      <ImportReview
        rows={entries}
        title={restore ? tr("Импорт отменён") : tr("Импортировано")}
      />
      {status !== "restored" && (canUndo || canRestore) && (
        <Button
          type="button"
          variant="outline"
          disabled={busy || queue.length > 0 || !navigator.onLine}
          onClick={async () => {
            if (!confirm(label + " · " + entries.length + "?")) return;
            setError("");
            setBusy(true);
            try {
              await api(
                "/import/csv/batch",
                {
                  method: "POST",
                  body: JSON.stringify({
                    vehicle_id: selected,
                    batch_id: entries[0].csv_batch_id,
                    ids: entries.map((e) => e.id),
                    action: restore ? "restore" : "delete",
                  }),
                },
                session.csrf,
              );
              setStatus(restore ? "restored" : "undone");
              await refresh().catch(() =>
                setError(tr("Список не обновился. Обновите страницу.")),
              );
            } catch (e) {
              setError(tr((e as Error).message));
            } finally {
              setBusy(false);
            }
          }}
        >
          {label}
        </Button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function PastImports({ exclude }: { exclude?: string }) {
  const { selected, state, session } = useApp();
  const [open, setOpen] = useState(false);
  const batches = new Map<string, Entry[]>();
  for (const entry of state.events) {
    const id = entry.csv_batch_id;
    if (
      !id ||
      id === exclude ||
      entry.created_by !== session.id ||
      entry.vehicle_id !== selected
    )
      continue;
    if (!batches.has(id)) batches.set(id, []);
    batches.get(id)!.push(entry);
  }
  if (!batches.size) return null;
  return (
    <details
      className="past-imports"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        {tr("Предыдущие импорты")} · {batches.size}
      </summary>
      {open &&
        [...batches]
          .reverse()
          .map(([id, entries]) => <ImportBatch key={id} entries={entries} />)}
    </details>
  );
}
