import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import type { TelemetryRangeKey, TelemetryTrendPoint } from "../../types/telemetry";
import { cn } from "../../lib/utils";
import { formatDubaiDateTime } from "../../lib/datetime";
import { useAccelUnit } from "../../context/AccelUnitContext";
import { accelUnitLabel, formatAccel, gToDisplay } from "../../lib/units";

const RANGES: TelemetryRangeKey[] = ["1H", "24H", "7D", "30D", "ALL"];

type TelemetryTrendChartProps = {
  data: TelemetryTrendPoint[];
  range: TelemetryRangeKey;
  onRangeChange: (r: TelemetryRangeKey) => void;
  title?: string;
  emptyMessage?: string;
};

export function TelemetryTrendChart({
  data,
  range,
  onRangeChange,
  title = "Historical vibration trend",
  emptyMessage = "No valid summaries in this range.",
}: TelemetryTrendChartProps) {
  const { unit } = useAccelUnit();
  const useSequence = data.some((d) => !d.capturedAt) && data.every((d) => d.sequenceNo != null);
  const formatted = data.map((d) => ({
    t: d.capturedAt,
    seq: d.sequenceNo,
    label: useSequence
      ? String(d.sequenceNo ?? "")
      : d.capturedAt
        ? formatDubaiDateTime(d.capturedAt)
        : String(d.sequenceNo ?? ""),
    rms: d.valid ? gToDisplay(d.rmsG, unit) : null,
    peak: d.valid ? gToDisplay(d.peakG, unit) : null,
  }));

  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base font-medium">{title}</CardTitle>
          <p className="text-[11px] text-muted-foreground mt-1">
            Acceleration RMS/peak ({accelUnitLabel(unit)}). Invalid zeros omitted.
            {useSequence ? " Axis: sequence." : " Received time."}
          </p>
        </div>
        <div className="flex gap-1">
          {RANGES.map((r) => (
            <Button
              key={r}
              type="button"
              size="sm"
              variant={range === r ? "default" : "outline"}
              className={cn("h-7 px-2 text-xs", range === r && "shadow-none")}
              onClick={() => onRangeChange(r)}
            >
              {r}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-[200px]">
          {formatted.filter((d) => d.rms != null || d.peak != null).length === 0 ? (
            <p className="text-sm text-muted-foreground py-16 text-center">{emptyMessage}</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={formatted} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="label" stroke="hsl(var(--muted-foreground))" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: "8px",
                    color: "hsl(var(--popover-foreground))",
                  }}
                  labelFormatter={(_, payload) => {
                    const p = payload?.[0]?.payload as { t?: string; seq?: number | null } | undefined;
                    const rec = p?.t ? `Received ${formatDubaiDateTime(p.t)}` : "";
                    const seq = p?.seq != null ? `seq ${p.seq}` : "";
                    return [rec, seq].filter(Boolean).join(" · ");
                  }}
                  formatter={(value, name) => {
                    const key = String(name ?? "").toLowerCase();
                    const series = key === "rms" ? "RMS" : key === "peak" ? "Peak" : String(name);
                    const g =
                      value == null
                        ? null
                        : unit === "mg"
                          ? Number(value) / 1000
                          : Number(value);
                    return [g == null ? "—" : formatAccel(g, unit), series];
                  }}
                />
                <Legend />
                <Line type="linear" dataKey="rms" name="RMS" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
                <Line type="linear" dataKey="peak" name="Peak" stroke="#f97316" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
