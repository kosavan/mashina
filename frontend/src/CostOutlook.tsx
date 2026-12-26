import { useState } from "react";
import { ChevronDown, CalendarClock, ChartNoAxesCombined } from "lucide-react";
import { tr } from "./i18n";
import { useApp } from "./context";
import { dateLabel, today, categoryLabel, money } from "./utils";
import { EventRow } from "./Views";
import { Button } from "./components/ui/button";
import { requestOwnershipTab } from "./ownershipDestination";
import { type CostFilters, compareMonths, plan90 } from "./expenseInsights";
import type { Entry } from "./types";
import "./cost-outlook.css";

const signed = (amount: number, currency: string) =>
  (amount > 0 ? "+" : "") + money(amount, currency);
const display = (date: string) => dateLabel(date + "T12:00:00");

function CostRows({ entries }: { entries: Entry[] }) {
  const [limit, setLimit] = useState(8);
  return (
    <div className="outlook-records">
      {entries
        .slice()
        .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
        .slice(0, limit)
        .map((entry) => (
          <EventRow key={entry.id} entry={entry} />
        ))}
      {entries.length > limit && (
        <Button
          variant="outline"
          type="button"
          onClick={() => setLimit((n) => n + 8)}
        >
          {tr("Показать ещё")}
        </Button>
      )}
    </div>
  );
}

export function CostOutlook(filters: CostFilters) {
  const { state, selected, setSelected, setPage } = useApp();
  const [visible, setVisible] = useState<string>();
  const [planLimit, setPlanLimit] = useState(8);
  const { car, currency } = filters;
  const date = today();
  const { current, previous, categories, delta, comparable } = compareMonths(
    state.events,
    date,
    filters,
  );
  const plan = plan90(state.recurring_costs || [], state.reminders, date, car);
  const cars = state.vehicles.filter(
    (v) => !v.deleted && v.can_edit !== false && (!car || v.id === car),
  );
  const destination = cars.find((v) => v.id === selected) || cars[0];
  return (
    <section className="panel cost-outlook">
      <details>
        <summary>
          <ChartNoAxesCombined aria-hidden size={19} />
          <span>{tr("Что изменилось за месяц")}</span>
          {comparable && <strong dir="auto">{signed(delta, currency)}</strong>}
          <ChevronDown aria-hidden size={18} />
        </summary>
        <div className="outlook-content">
          {[current, previous].map((period) => (
            <div key={period.start} className="outlook-line">
              <span>
                {display(period.start)} – {display(period.end)}
              </span>
              <b>{period.total ? money(period.total, currency) : "—"}</b>
            </div>
          ))}
          {!comparable && (
            <p className="muted">
              {tr(
                "Для сравнения нужны расходы в обоих месяцах за одинаковое число дней.",
              )}
            </p>
          )}
          {categories.map((group) => (
            <div className="outlook-category" key={group.name}>
              <button
                type="button"
                aria-expanded={visible === group.name}
                onClick={() =>
                  setVisible(visible === group.name ? undefined : group.name)
                }
              >
                <span>
                  {categoryLabel(group.name)} · {group.rows.length}
                </span>
                {comparable && <b>{signed(group.delta, currency)}</b>}
                <ChevronDown aria-hidden size={16} />
              </button>
              {visible === group.name && <CostRows entries={group.rows} />}
            </div>
          ))}
        </div>
      </details>
      <details>
        <summary>
          <CalendarClock aria-hidden size={19} />
          <span>{tr("Ближайшие 90 дней")}</span>
          <strong>{plan.payments.length}</strong>
          <ChevronDown aria-hidden size={18} />
        </summary>
        <div className="outlook-content">
          <p className="muted">
            {display(date)} – {display(plan.end)} ·{" "}
            {tr(
              "Все валюты и категории. Только платежи и напоминания с датой.",
            )}
          </p>
          {[...plan.totals].map(([code, amount]) => (
            <div className="outlook-totals" key={code}>
              <div className="outlook-line">
                <strong>{code}</strong>
                <b>{money(amount.scheduled + amount.estimate, code)}</b>
              </div>
              <div className="outlook-line">
                <span>{tr("Регулярные платежи")}</span>
                <b>{money(amount.scheduled, code)}</b>
              </div>
              <div className="outlook-line">
                <span>{tr("Оценка по напоминаниям")}</span>
                <b>{money(amount.estimate, code)}</b>
              </div>
            </div>
          ))}
          {plan.unknown > 0 && (
            <span>
              {tr("Без оценки")} · {plan.unknown}
            </span>
          )}
          {plan.payments.length === 0 && (
            <span>{tr("На эти даты ничего не запланировано.")}</span>
          )}
          {plan.payments.slice(0, planLimit).map((payment) => (
            <div className="outlook-line" key={payment.id + payment.date}>
              <span>
                {payment.title}
                <small>
                  {display(payment.date)}
                  {!car &&
                    " · " +
                      (state.vehicles.find((v) => v.id === payment.vehicle_id)
                        ?.name ?? "")}
                </small>
              </span>
              <b>
                {payment.amount == null
                  ? tr("Без оценки")
                  : (payment.estimated ? "≈ " : "") +
                    money(payment.amount, payment.currency)}
              </b>
            </div>
          ))}
          {plan.payments.length > planLimit && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setPlanLimit((n) => n + 8)}
            >
              {tr("Показать ещё")}
            </Button>
          )}
          {destination && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                requestOwnershipTab("budget");
                setSelected(destination.id);
                setPage("maintenance");
              }}
            >
              {tr("Бюджет")} · {destination.name}
            </Button>
          )}
        </div>
      </details>
    </section>
  );
}
