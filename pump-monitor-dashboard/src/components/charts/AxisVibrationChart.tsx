import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";

export type AxisChartRow = {
  date: string;
  rawDate: string;
  ax: number;
  ay: number;
  az: number;
};

interface AxisVibrationChartProps {
  data: AxisChartRow[];
  title?: string;
  warningThreshold?: number;
  criticalThreshold?: number;
}

export function AxisVibrationChart({
  data,
  title = "Vibration — ax / ay / az",
  warningThreshold = 4.0,
  criticalThreshold = 6.0,
}: AxisVibrationChartProps) {
  const formattedData = data.map((d) => ({
    ...d,
    date: new Date(d.rawDate).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  }));

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-medium">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={formattedData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis
                dataKey="date"
                stroke="hsl(var(--muted-foreground))"
                fontSize={11}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="hsl(var(--muted-foreground))"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                domain={[0, "auto"]}
              />
              <Tooltip
                cursor={{ stroke: "hsl(var(--primary))", strokeWidth: 1, strokeDasharray: "4 4" }}
                contentStyle={{
                  backgroundColor: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "8px",
                  color: "hsl(var(--popover-foreground))",
                }}
                labelFormatter={(_label, payload) => {
                  const p = payload?.[0]?.payload as AxisChartRow | undefined;
                  return p?.rawDate ? new Date(p.rawDate).toLocaleString() : "";
                }}
                formatter={(value, name) => [
                  `${Number(value ?? 0).toFixed(3)} m/s²`,
                  String(name ?? ""),
                ]}
              />
              <Legend />
              <ReferenceLine y={warningThreshold} stroke="hsl(var(--warning))" strokeDasharray="5 5" />
              <ReferenceLine y={criticalThreshold} stroke="hsl(var(--destructive))" strokeDasharray="5 5" />
              <Line type="monotone" dataKey="ax" name="ax" stroke="#22c55e" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="ay" name="ay" stroke="#3b82f6" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="az" name="az" stroke="#a855f7" strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
