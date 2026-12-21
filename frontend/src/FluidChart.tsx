import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { intlLocale, tr } from "./i18n";
import { number } from "./utils";
export default function FluidChart({
  points,
}: {
  points: { date: string; rate: number }[];
}) {
  const date = new Intl.DateTimeFormat(intlLocale(), {
    day: "numeric",
    month: "short",
  });
  const short = (value: string) => date.format(new Date(value + "T12:00:00"));
  return (
    <ResponsiveContainer width="100%" height={160}>
      <LineChart accessibilityLayer title={tr("Доливки")} data={points}>
        <CartesianGrid
          vertical={false}
          stroke="var(--border)"
          strokeDasharray="3 4"
        />
        <XAxis
          dataKey="date"
          fontSize={12}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          stroke="var(--muted)"
          tickFormatter={short}
        />
        <YAxis
          direction="ltr"
          width={48}
          fontSize={12}
          tickLine={false}
          axisLine={false}
          stroke="var(--muted)"
          tickFormatter={(v) => number(v, 3)}
        />
        <Tooltip
          isAnimationActive={false}
          cursor={{ stroke: "var(--muted)", strokeDasharray: "4 5" }}
          labelFormatter={(value) => short(String(value))}
          formatter={(value) => [number(Number(value), 3), tr("л")]}
          contentStyle={{
            background: "var(--panel)",
            borderColor: "var(--border)",
            borderRadius: 12,
            color: "var(--muted)",
            fontSize: 13,
          }}
          itemStyle={{ color: "var(--text)" }}
        />
        <Line
          dataKey="rate"
          stroke="var(--signal)"
          strokeWidth={3}
          dot={{ r: 3.5, fill: "var(--panel)", strokeWidth: 2 }}
          activeDot={{ r: 6, stroke: "var(--panel)", fill: "var(--signal)" }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
