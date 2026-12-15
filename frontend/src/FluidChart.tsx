import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
export default function FluidChart({
  points,
}: {
  points: { date: string; rate: number }[];
}) {
  return (
    <ResponsiveContainer width="100%" height={160}>
      <LineChart data={points}>
        <XAxis dataKey="date" fontSize={10} />
        <YAxis width={45} fontSize={11} />
        <Tooltip />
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
