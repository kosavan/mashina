import {
  CURRENCIES,
  categories,
  categoryLabel,
  consumptionShort,
  consumptionUnit,
  defaultCurrency,
  distanceShort,
  distanceUnit,
  money,
  number,
  today,
  volumeUnit,
} from "./utils";
import { intlLocale, tr } from "./i18n";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
} from "recharts";
import {
  ChartNoAxesCombined,
  ArrowUpRight,
  Fuel,
  Gauge,
  Wallet,
  Info,
  SlidersHorizontal,
  ChevronDown,
} from "lucide-react";
import { useApp } from "./context";
import { cachedAPI } from "./offline";
import { PageHeading, Metric } from "./Views";
import "./analytics-polish.css";
import { CostOutlook } from "./CostOutlook";
import { Highlights } from "./Highlights";
type Data = {
  total_minor: number;
  fuel_minor: number;
  maintenance_minor: number;
  mileage: number | null;
  cost_per_km: number | null;
  average_month_minor: number;
  average_year_minor: number;
  consumption: number | null;
  average_liter_price: number | null;
  fuel_cost_per_km: number | null;
  purchase_minor: number;
  sale_minor: number;
  ownership_minor: number;
  months: any[];
  categories: any[];
  years: any[];
  cars: any[];
  cycles: any[];
  fuel_prices: any[];
  missing_reason: string;
  currency: string;
  cost_trend?: any[];
};
const colors = [
  "var(--signal)",
  "var(--chart-jade)",
  "var(--chart-amber)",
  "#7395b2",
  "#d48366",
  "#6a9672",
  "#8fbfc1",
  "#bd914d",
  "#b1bd84",
  "#497b82",
  "#d89986",
  "#778987",
];
function monthFormatter(months: Data["months"]) {
  const firstYear = months[0]?.name.slice(0, 4);
  const multiYear = months.some((m) => !m.name.startsWith(firstYear));
  const formatter = new Intl.DateTimeFormat(intlLocale(), {
    month: "short",
    year: multiYear ? "2-digit" : undefined,
  });
  return (value: string) => formatter.format(new Date(value + "-01T12:00:00"));
}
function ChartEmpty() {
  return (
    <div className="chart-no-data">
      <ChartNoAxesCombined size={26} />
      <span>{tr("Недостаточно данных для графика")}</span>
    </div>
  );
}
export default function Analytics({ fuel = false }: { fuel?: boolean }) {
  const { state, session, selected } = useApp();
  const initialCarId = fuel ? selected : "";
  const initialCar = state.vehicles.find((v) => v.id === initialCarId);
  const [car, setCar] = useState(initialCarId);
  const [period, setPeriod] = useState(fuel ? "all" : "year");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [category, setCategory] = useState("");
  const [kind, setKind] = useState(fuel ? "fuel" : "");
  const [currency, setCurrency] = useState(defaultCurrency(state, initialCar));
  const dUnit = distanceUnit(state);
  const vUnit = volumeUnit(state);
  const cUnit = consumptionUnit(state);
  const cUnitLabel =
    cUnit === "l_100km" ? tr("л/100 км") : consumptionShort(cUnit);
  const from =
    period === "year"
      ? today().slice(0, 4) + "-01-01"
      : period === "month"
        ? today().slice(0, 7) + "-01"
        : period === "custom"
          ? start
          : "";
  const to = period === "custom" ? end : from ? today() : "";
  const params = new URLSearchParams({
    vehicle_id: car,
    start: from,
    end: to,
    category,
    kind,
    currency,
    distance_unit: dUnit,
    volume_unit: vUnit,
    consumption_unit: cUnit,
  });
  const query = useQuery({
    queryKey: ["analytics", session.id, params.toString(), state.events],
    queryFn: () => cachedAPI<Data>(session, "/analytics?" + params),
  });
  const d = query.data;
  const tooltip = {
    contentStyle: {
      background: "var(--panel)",
      border: "1px solid var(--border)",
      borderRadius: 14,
      color: "var(--text)",
      boxShadow: "0 6px 24px #0002",
      fontSize: 13,
    },
    itemStyle: { color: "var(--text)", fontWeight: 600 },
    labelStyle: { color: "var(--muted)" },
    isAnimationActive: false,
    formatter: (value: any) => number(Number(value), 2),
  };
  const axis = {
    stroke: "var(--muted)",
    fontSize: 12,
    tickLine: false,
    axisLine: false,
    minTickGap: 12,
    tickMargin: 8,
  };
  const currencyOptions = Array.from(
    new Set(
      [
        defaultCurrency(state),
        ...state.vehicles.map((v) => v.currency),
        ...state.events.map((e) => e.currency),
        ...CURRENCIES,
      ].filter(Boolean),
    ),
  );
  return (
    <>
      <PageHeading
        eyebrow={tr("ЦИФРЫ СТАНОВЯТСЯ ПОНЯТНЕЕ")}
        title={tr("Аналитика")}
        description={tr(
          "Понимайте стоимость каждой поездки и картину целиком.",
        )}
      />
      <div className="analytics-filters">
        <select
          aria-label={tr("Автомобиль аналитики")}
          value={car}
          onChange={(e) => {
            const next = e.target.value;
            setCar(next);
            const v = state.vehicles.find((x) => x.id === next);
            if (v?.currency) setCurrency(v.currency);
          }}
        >
          <option value="">{tr("Все автомобили")}</option>
          {state.vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <div className="segmented" role="group" aria-label={tr("Период")}>
          {[
            ["month", tr("Месяц")],
            ["year", tr("Год")],
            ["all", tr("Всё время")],
            ["custom", tr("Период")],
          ].map(([k, v]) => (
            <button
              key={k}
              className={period === k ? "active" : ""}
              aria-pressed={period === k}
              onClick={() => setPeriod(k)}
            >
              {v}
            </button>
          ))}
        </div>
        <details className="analytics-more">
          <summary>
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>{tr("Дополнительные фильтры")}</span>
            <span className="analytics-filter-currency">{currency}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <div className="analytics-more-grid">
            <label>
              {tr("Категория")}
              <select
                aria-label={tr("Категория аналитики")}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">{tr("Все категории")}</option>
                {[
                  ...categories,
                  ...state.categories
                    .filter((c) => !c.deleted)
                    .map((c) => c.name),
                ].map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(c)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tr("Тип расходов")}
              <select
                aria-label={tr("Тип расходов")}
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="">{tr("Все расходы")}</option>
                <option value="fuel">{tr("Топливо")}</option>
                <option value="maintenance">{tr("Обслуживание")}</option>
                <option value="expense">{tr("Прочие расходы")}</option>
              </select>
            </label>
            <label>
              {tr("Валюта")}
              <select
                aria-label={tr("Валюта аналитики")}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {currencyOptions.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(c)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </details>
      </div>
      {period === "custom" && (
        <div className="filters compact">
          <input
            aria-label={tr("С даты")}
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
          <input
            aria-label={tr("До даты")}
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </div>
      )}
      {query.isLoading ? (
        <div className="skeleton-panel" />
      ) : query.error ? (
        <div className="error-box" role="alert">
          {tr((query.error as Error).message)}
          <button className="text-link" onClick={() => query.refetch()}>
            {tr("Повторить")}
          </button>
        </div>
      ) : (
        d && (
          <>
            <section className="analytics-metrics panel">
              <Metric
                label={tr("Расходы за период")}
                value={money(d.total_minor, currency)}
                icon={Wallet}
                detail={tr("Только эксплуатационные затраты")}
              />
              <Metric
                label={tr("На топливо")}
                value={money(d.fuel_minor, currency)}
                icon={Fuel}
                detail={
                  d.average_liter_price != null
                    ? tr(
                        vUnit === "l"
                          ? "{0} за литр в среднем"
                          : "{0} за галлон в среднем",
                        [number(d.average_liter_price, 2)],
                      )
                    : tr("Заправки появятся здесь")
                }
              />
              <Metric
                label={
                  dUnit === "mi"
                    ? tr("Стоимость мили")
                    : tr("Стоимость километра")
                }
                value={number(d.cost_per_km, 2)}
                unit={
                  dUnit === "mi"
                    ? currency === "RUB"
                      ? tr("₽/ми")
                      : currency + tr("/ми")
                    : currency === "RUB"
                      ? tr("₽/км")
                      : currency + tr("/км")
                }
                icon={Gauge}
                detail={
                  d.cost_per_km == null
                    ? tr("Нужны подтверждённые показания")
                    : tr("По пробегу за период владения")
                }
              />
              <Metric
                label={tr("В месяц в среднем")}
                value={money(d.average_month_minor, currency)}
                icon={ArrowUpRight}
                detail={tr("С учётом длительности периода")}
              />
            </section>
            {!fuel && (
              <CostOutlook
                car={car}
                category={category}
                kind={kind}
                currency={currency}
              />
            )}
            <div className="analytics-chart-grid analytics-overview">
              <section className="panel chart-panel chart-main">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">{tr("ДИНАМИКА")}</span>
                    <h3>{tr("Расходы по месяцам")}</h3>
                  </div>
                  <span className="chart-unit">{currency}</span>
                </div>
                {d.months.length ? (
                  <div className="chart-container">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        accessibilityLayer
                        title={tr("Расходы по месяцам")}
                        data={d.months}
                        margin={{ left: 0, right: 12, top: 15, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id="areaFill"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="var(--signal)"
                              stopOpacity={0.36}
                            />
                            <stop
                              offset="100%"
                              stopColor="var(--chart-jade)"
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          stroke="var(--border)"
                          vertical={false}
                          strokeDasharray="3 4"
                        />
                        <XAxis
                          dataKey="name"
                          {...axis}
                          tickFormatter={monthFormatter(d.months)}
                        />
                        <YAxis
                          {...axis}
                          width={55}
                          tickFormatter={(v) =>
                            v >= 1000
                              ? tr("{0}к", [number(v / 1000)])
                              : number(v)
                          }
                        />
                        <Tooltip
                          {...tooltip}
                          cursor={{
                            stroke: "var(--muted)",
                            strokeDasharray: "4 5",
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="amount"
                          name={tr("Расходы")}
                          stroke="var(--signal)"
                          fill="url(#areaFill)"
                          strokeWidth={3}
                          dot={
                            d.months.length < 20 && {
                              r: 3.5,
                              fill: "var(--panel)",
                              strokeWidth: 2,
                            }
                          }
                          activeDot={{
                            r: 6,
                            stroke: "var(--panel)",
                            fill: "var(--signal)",
                          }}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <ChartEmpty />
                )}
              </section>
              <section className="panel chart-panel">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">{tr("СТРУКТУРА")}</span>
                    <h3>{tr("Куда уходят деньги")}</h3>
                  </div>
                </div>
                {d.categories.length ? (
                  <>
                    <div className="donut-container">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart title={tr("Куда уходят деньги")}>
                          <Pie
                            data={d.categories.map((c) => ({
                              ...c,
                              name: categoryLabel(c.name),
                            }))}
                            dataKey="amount"
                            nameKey="name"
                            innerRadius="72%"
                            outerRadius="94%"
                            paddingAngle={Math.min(3, 60 / d.categories.length)}
                            startAngle={90}
                            endAngle={-270}
                            cornerRadius={4}
                            stroke="none"
                            isAnimationActive={false}
                          >
                            {d.categories.map((_, i) => (
                              <Cell key={i} fill={colors[i % colors.length]} />
                            ))}
                          </Pie>
                          <Tooltip {...tooltip} />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="donut-center">
                        <span>{tr("Всего")}</span>
                        <strong>
                          {new Intl.NumberFormat(intlLocale(), {
                            minimumFractionDigits: d.total_minor % 100 ? 2 : 0,
                            maximumFractionDigits: 2,
                          }).format(d.total_minor / 100)}
                        </strong>
                        <small>{currency}</small>
                      </div>
                    </div>
                    <div className="chart-legend">
                      {d.categories.map((c, i) => (
                        <div key={c.name}>
                          <i
                            style={{ background: colors[i % colors.length] }}
                          />
                          <span>{categoryLabel(c.name)}</span>
                          <strong>
                            {money(Math.round(c.amount * 100), currency)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <ChartEmpty />
                )}
              </section>
            </div>
            {!fuel &&
              !category &&
              !kind &&
              from &&
              to &&
              d.months.length > 0 && (
                <Highlights
                  key={params.toString()}
                  start={from}
                  end={to}
                  total={d.total_minor}
                  annual={d.average_year_minor}
                  car={car}
                  mileage={d.mileage}
                  maintenance={d.maintenance_minor}
                  currency={currency}
                  distance={
                    d.mileage == null
                      ? ""
                      : number(d.mileage) + " " + distanceShort(dUnit)
                  }
                  consumption={
                    d.consumption == null
                      ? ""
                      : number(d.consumption, 2) + " " + cUnitLabel
                  }
                />
              )}
            <div className="analytics-detail-strip">
              <div>
                <span>{tr("Пробег за период")}</span>
                <strong>
                  {number(d.mileage)} <small>{distanceShort(dUnit)}</small>
                </strong>
              </div>
              <div>
                <span>{tr("Ремонт и обслуживание")}</span>
                <strong>{money(d.maintenance_minor, currency)}</strong>
              </div>
              <div>
                <span>{tr("Среднегодовые расходы")}</span>
                <strong>{money(d.average_year_minor, currency)}</strong>
              </div>
            </div>
            {d.missing_reason && (
              <div className="info-box inline">
                <Info size={17} />
                {tr(d.missing_reason)}
                {tr(". Нулевой показатель не подставляется.")}
              </div>
            )}
            <section className="section-heading">
              <h3>{tr("Топливо в деталях")}</h3>
              <span className="tiny muted">
                {tr("Только завершённые достоверные циклы")}
              </span>
            </section>
            <section className="metrics-grid three">
              <Metric
                label={tr("Средний расход")}
                value={number(d.consumption, 2)}
                unit={cUnitLabel}
                detail={
                  d.consumption == null
                    ? tr("Нужны два полных бака без пропусков")
                    : tr("Полный бак → полный бак")
                }
              />
              <Metric
                label={
                  vUnit === "l"
                    ? tr("Средняя цена литра")
                    : tr("Средняя цена галлона")
                }
                value={number(d.average_liter_price, 2)}
                unit={currency}
              />
              <Metric
                label={
                  dUnit === "mi"
                    ? tr("Топливо на милю")
                    : tr("Топливо на километр")
                }
                value={number(d.fuel_cost_per_km, 2)}
                unit={tr(dUnit === "mi" ? "{0}/ми" : "{0}/км", [currency])}
              />
            </section>
            <div className="analytics-chart-grid equal">
              <section className="panel chart-panel">
                <h3>{tr("Динамика расхода")}</h3>
                {d.cycles.length ? (
                  <div className="chart-container small">
                    <ResponsiveContainer>
                      <LineChart
                        accessibilityLayer
                        title={tr("Динамика расхода")}
                        data={d.cycles}
                      >
                        <CartesianGrid
                          stroke="var(--border)"
                          vertical={false}
                        />
                        <XAxis dataKey="date" {...axis} />
                        <YAxis {...axis} width={35} />
                        <Tooltip {...tooltip} />
                        <Line
                          dataKey="consumption"
                          name={cUnitLabel}
                          stroke="var(--signal)"
                          strokeWidth={2.5}
                          dot={
                            d.cycles.length < 32 && {
                              r: 3,
                              fill: "var(--panel)",
                            }
                          }
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <ChartEmpty />
                )}
              </section>
              <section className="panel chart-panel">
                <h3>
                  {vUnit === "l"
                    ? tr("Цена литра топлива")
                    : tr("Цена галлона топлива")}
                </h3>
                {d.fuel_prices.length ? (
                  <div className="chart-container small">
                    <ResponsiveContainer>
                      <LineChart
                        accessibilityLayer
                        title={
                          vUnit === "l"
                            ? tr("Цена литра топлива")
                            : tr("Цена галлона топлива")
                        }
                        data={d.fuel_prices}
                      >
                        <CartesianGrid
                          stroke="var(--border)"
                          vertical={false}
                        />
                        <XAxis dataKey="date" {...axis} />
                        <YAxis {...axis} domain={["auto", "auto"]} width={35} />
                        <Tooltip {...tooltip} />
                        <Line
                          dataKey="price"
                          name={currency + tr(vUnit === "l" ? "/л" : "/гал")}
                          stroke="var(--chart-jade)"
                          strokeWidth={2.5}
                          dot={
                            d.fuel_prices.length < 32 && {
                              r: 3,
                              fill: "var(--panel)",
                            }
                          }
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <ChartEmpty />
                )}
              </section>
            </div>
            {(d.cars.length > 1 || d.years.length > 1) && (
              <div className="analytics-chart-grid equal">
                {(
                  [
                    [tr("Сравнение автомобилей"), d.cars],
                    [tr("Сравнение годов"), d.years],
                  ] as const
                )
                  .filter(([, data]) => data.length > 1)
                  .map(([title, data]) => (
                    <section className="panel chart-panel" key={String(title)}>
                      <h3>{String(title)}</h3>
                      <div className="chart-container small">
                        <ResponsiveContainer>
                          <BarChart
                            accessibilityLayer
                            title={String(title)}
                            data={data}
                          >
                            <CartesianGrid
                              stroke="var(--border)"
                              vertical={false}
                            />
                            <XAxis dataKey="name" {...axis} />
                            <YAxis
                              {...axis}
                              width={55}
                              tickFormatter={(v) => number(v / 1000) + tr("к")}
                            />
                            <Tooltip
                              {...tooltip}
                              cursor={{ fill: "var(--panel-2)" }}
                            />
                            <Bar
                              dataKey="amount"
                              name={tr("Расходы")}
                              fill="var(--signal)"
                              radius={[8, 8, 0, 0]}
                              maxBarSize={75}
                              isAnimationActive={false}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </section>
                  ))}
              </div>
            )}
            <section className="panel chart-panel">
              <h3>
                {dUnit === "mi"
                  ? tr("Динамика стоимости мили")
                  : tr("Динамика стоимости километра")}
              </h3>
              <p className="muted">
                {tr(
                  "Накопленные расходы и подтверждённый пробег с начала выбранного периода. Пробел означает недостаток показаний.",
                )}
              </p>
              {d.cost_trend?.some((row) => row.cost !== null) ? (
                <div className="chart-container small">
                  <ResponsiveContainer>
                    <LineChart
                      accessibilityLayer
                      title={
                        dUnit === "mi"
                          ? tr("Динамика стоимости мили")
                          : tr("Динамика стоимости километра")
                      }
                      data={d.cost_trend}
                    >
                      <CartesianGrid stroke="var(--border)" vertical={false} />
                      <XAxis
                        dataKey="name"
                        {...axis}
                        tickFormatter={monthFormatter(d.cost_trend)}
                      />
                      <YAxis {...axis} width={55} />
                      <Tooltip {...tooltip} />
                      <Line
                        dataKey="cost"
                        name={currency + tr(dUnit === "mi" ? "/ми" : "/км")}
                        stroke="var(--signal)"
                        dot={{ r: 3, fill: "var(--panel)" }}
                        strokeWidth={2.5}
                        isAnimationActive={false}
                        connectNulls={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <ChartEmpty />
              )}
            </section>
            {d.cycles.length > 0 && (
              <section className="panel chart-panel">
                <h3>{tr("Расстояния между полными баками")}</h3>
                <div className="cycle-list">
                  {d.cycles.map((c, i) => (
                    <div key={i}>
                      <span className="cycle-reading">
                        <span>{c.date}</span>
                        {c.start_odometer != null && c.end_odometer != null && (
                          <span>
                            {tr("Пробег")}: {number(c.start_odometer)} →{" "}
                            {number(c.end_odometer)}{" "}
                            {dUnit === "mi" ? tr(" ми") : tr(" км")}
                          </span>
                        )}
                      </span>
                      <strong>
                        {number(c.distance)}{" "}
                        {dUnit === "mi" ? tr(" ми") : tr(" км")}
                      </strong>
                      <span>
                        {number(c.liters, 2)}{" "}
                        {vUnit === "l" ? tr(" л") : tr(" гал")}
                      </span>
                      <span>
                        {number(c.consumption, 2)}{" "}
                        {cUnit === "l_100km"
                          ? tr(" л/100 км")
                          : " " + cUnitLabel}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
            <section className="panel ownership-panel">
              <div>
                <span className="eyebrow">
                  {tr("СТОИМОСТЬ ВЛАДЕНИЯ · ВЫБРАННЫЕ АВТОМОБИЛИ")}
                </span>
                <h3>{tr("Эксплуатация и капитал — отдельно")}</h3>
                <p className="muted">
                  {tr(
                    "Покупка и продажа не включены в эксплуатационные графики. Изменение рыночной стоимости без оценки не рассчитывается.",
                  )}
                </p>
              </div>
              <dl>
                <div>
                  <dt>{tr("Покупка автомобилей")}</dt>
                  <dd>{money(d.purchase_minor, currency)}</dd>
                </div>
                <div>
                  <dt>{tr("Продажа автомобилей")}</dt>
                  <dd>{money(d.sale_minor, currency)}</dd>
                </div>
                <div>
                  <dt>{tr("Эксплуатация за выбранный период")}</dt>
                  <dd>{money(d.total_minor, currency)}</dd>
                </div>
                <div>
                  <dt>{tr("Покупка − продажа + выбранная эксплуатация")}</dt>
                  <dd>{money(d.ownership_minor, currency)}</dd>
                </div>
              </dl>
            </section>
          </>
        )
      )}
    </>
  );
}
