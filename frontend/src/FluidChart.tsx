import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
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
      <LineChart data={points}>
        <XAxis
          dataKey="date"
          fontSize={11}
          stroke="var(--muted)"
          tickFormatter={short}
        />
        <YAxis
          width={48}
          fontSize={11}
          stroke="var(--muted)"
          tickFormatter={(v) => number(v, 3)}
        />
        <Tooltip
          labelFormatter={(value) => short(String(value))}
          formatter={(value) => [number(Number(value), 3), tr("л")]}
          contentStyle={{
            background: "var(--panel)",
            borderColor: "var(--border)",
            borderRadius: 12,
          }}
          itemStyle={{ color: "var(--text)" }}
        />
        <Line
          dataKey="rate"
          stroke="var(--accent)"
          strokeWidth={3}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
