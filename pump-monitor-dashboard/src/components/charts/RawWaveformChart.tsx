import { useMemo, useState } from "react";
import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import type { RawWaveform } from "../../types/telemetry";
import { useAccelUnit } from "../../context/AccelUnitContext";
import { accelUnitLabel, formatAccel, gToDisplay } from "../../lib/units";

type AxisKey = "x" | "y" | "z" | "mag";

type RawWaveformChartProps = {
  waveform: RawWaveform | null;
  loading?: boolean;
  error?: string | null;
  compact?: boolean;
};

export function RawWaveformChart({ waveform, loading, error, compact }: RawWaveformChartProps) {
  const { unit } = useAccelUnit();
  const [show, setShow] = useState<Record<AxisKey, boolean>>({
    x: true,
    y: true,
    z: true,
    mag: false,
  });

  const data = useMemo(
    () =>
      (waveform?.samples ?? []).map((s) => {
        const mag =
          s.x != null && s.y != null && s.z != null
            ? Math.hypot(s.x, s.y, s.z)
            : null;
        return {
          t: s.timeMs,
          x: gToDisplay(s.x, unit),
          y: gToDisplay(s.y, unit),
          z: gToDisplay(s.z, unit),
          mag: mag == null ? null : gToDisplay(mag, unit),
        };
      }),
    [waveform, unit]
  );

  const durationSec =
    waveform && waveform.sampleRateHz > 0 && waveform.samples.length
      ? waveform.samples.length / waveform.sampleRateHz
      : waveform?.nominalSampleCount && waveform.sampleRateHz
        ? waveform.nominalSampleCount / waveform.sampleRateHz
        : null;

  return (
    <Card>
      <CardHeader className="pb-2 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base font-medium">Time waveform</CardTitle>
            <p className="text-[11px] text-muted-foreground mt-1">
              Mean-removed acceleration ({accelUnitLabel(unit)}) · time in ms · gaps are missing samples (not interpolated)
            </p>
          </div>
          <div className="flex gap-1">
            {(["x", "y", "z", "mag"] as AxisKey[]).map((ax) => (
              <Button
                key={ax}
                type="button"
                size="sm"
                variant={show[ax] ? "default" : "outline"}
                className="h-7 px-2 text-xs uppercase"
                onClick={() => setShow((s) => ({ ...s, [ax]: !s[ax] }))}
              >
                {ax === "mag" ? "|a|" : ax}
              </Button>
            ))}
          </div>
        </div>
        {waveform ? (
          <div className="flex flex-wrap gap-2 text-[11px]">
            <Badge variant="secondary">Seq {waveform.sequence ?? "—"}</Badge>
            <Badge variant={waveform.recordQuality === "FULL" ? "success" : "outline"}>
              {waveform.recordQuality}
            </Badge>
            <span className="text-muted-foreground self-center">
              Fs {waveform.sampleRateHz} Hz · samples {waveform.samples.length}
              {waveform.nominalSampleCount != null ? ` / ${waveform.nominalSampleCount}` : ""} · duration{" "}
              {durationSec != null ? `${durationSec.toFixed(3)} s` : "—"} · chunks{" "}
              {waveform.receivedChunks ?? "—"}/{waveform.expectedChunks ?? "—"} · longest contig{" "}
              {waveform.longestContiguousChunks ?? "—"}
            </span>
          </div>
        ) : null}
      </CardHeader>
      <CardContent>
        <div className={compact ? "h-[320px]" : "h-[260px]"}>
          {loading ? (
            <p className="text-sm text-muted-foreground py-16 text-center">Loading RAW object…</p>
          ) : error ? (
            <p className="text-sm text-destructive py-8 text-center" role="alert">
              {error}
            </p>
          ) : !waveform || data.length === 0 ? (
            <p className="text-sm text-muted-foreground py-16 text-center">
              No reconstructed samples. Select a usable capture or check Storage access.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis
                  dataKey="t"
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}`}
                  label={{ value: "ms", position: "insideBottomRight", offset: -4, fontSize: 10 }}
                />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: "8px",
                    color: "hsl(var(--popover-foreground))",
                  }}
                  formatter={(value, name) => [
                    value == null
                      ? "gap"
                      : formatAccel(unit === "mg" ? Number(value) / 1000 : Number(value), unit),
                    String(name).toUpperCase(),
                  ]}
                  labelFormatter={(l) => `${l} ms`}
                />
                <Legend />
                {show.x ? (
                  <Line
                    type="linear"
                    dataKey="x"
                    name="X"
                    stroke="#2563eb"
                    strokeWidth={1.5}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ) : null}
                {show.y ? (
                  <Line
                    type="linear"
                    dataKey="y"
                    name="Y"
                    stroke="#16a34a"
                    strokeWidth={1.5}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ) : null}
                {show.z ? (
                  <Line
                    type="linear"
                    dataKey="z"
                    name="Z"
                    stroke="#a855f7"
                    strokeWidth={1.5}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ) : null}
                {show.mag ? (
                  <Line
                    type="linear"
                    dataKey="mag"
                    name="|a|"
                    stroke="#eab308"
                    strokeWidth={1.5}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ) : null}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
        {waveform?.parseNotes.length ? (
          <p className="text-[11px] text-muted-foreground mt-2">{waveform.parseNotes.join(" · ")}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
