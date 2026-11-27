import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Button } from "../ui/button";
import { binIndexToHz, computeFFT, fftLength, getPeakFrequency, removeMean } from "../../utils/fft";
import { longestContiguousNumericRun } from "../../lib/telemetryStatus";
import type { RawSample } from "../../types/telemetry";
import { cn } from "../../lib/utils";

type SpectrumModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** @deprecated RMS history is a trend, not a vibration spectrum. Ignored when `rawSamples` is set. */
  rmsSeries?: number[];
  pumpName?: string;
  rawSamples?: RawSample[];
  sampleRateHz?: number;
  fftEligible?: boolean;
  ineligibleReason?: string;
};

export function SpectrumModal({
  open,
  onOpenChange,
  rmsSeries,
  pumpName,
  rawSamples,
  sampleRateHz = 200,
  fftEligible = true,
  ineligibleReason,
}: SpectrumModalProps) {
  const [axis, setAxis] = useState<"x" | "y" | "z">("x");
  const useRaw = Boolean(rawSamples && rawSamples.length > 0);

  const spectrum = useMemo(() => {
    if (!useRaw) {
      return {
        rows: [] as { hz: number; mag: number }[],
        peakHz: null as number | null,
        nfft: 0,
        n: 0,
        nyquist: sampleRateHz / 2,
        blocked: true,
        blockReason:
          "FFT requires RAW X/Y/Z samples from one acquisition window — not RMS telemetry history.",
      };
    }
    if (!fftEligible) {
      return {
        rows: [] as { hz: number; mag: number }[],
        peakHz: null as number | null,
        nfft: 0,
        n: 0,
        nyquist: sampleRateHz / 2,
        blocked: true,
        blockReason: ineligibleReason ?? "FFT not eligible for this capture.",
      };
    }
    const series = rawSamples!.map((s) => s[axis]);
    const { segment } = longestContiguousNumericRun(series);
    if (segment.length === 0) {
      return {
        rows: [] as { hz: number; mag: number }[],
        peakHz: null as number | null,
        nfft: 0,
        n: 0,
        nyquist: sampleRateHz / 2,
        blocked: true,
        blockReason: "No contiguous samples on this axis.",
      };
    }
    const detrended = removeMean(segment);
    const mags = computeFFT(detrended);
    const nfft = fftLength(detrended.length);
    const nyquist = sampleRateHz / 2;
    const half = Math.floor(nfft / 2);
    const rows: { hz: number; mag: number }[] = [];
    for (let bin = 0; bin <= half; bin++) {
      const hz = binIndexToHz(bin, sampleRateHz, nfft);
      if (hz > nyquist + 1e-9) break;
      rows.push({ hz, mag: mags[bin] ?? 0 });
    }
    const peakBin = getPeakFrequency(mags.slice(0, half + 1));
    const peakHz = binIndexToHz(peakBin, sampleRateHz, nfft);
    return {
      rows,
      peakHz,
      nfft,
      n: detrended.length,
      nyquist,
      blocked: false,
      blockReason: "",
    };
  }, [useRaw, fftEligible, ineligibleReason, rawSamples, axis, sampleRateHz]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Experimental spectrum</DialogTitle>
          <DialogDescription>
            {pumpName ? `${pumpName} — ` : ""}
            FFT of one RAW window on axis {axis.toUpperCase()} after DC removal. Fs={sampleRateHz} Hz,
            Nyquist={spectrum.nyquist} Hz. Sensor calibration pending — not a fault diagnosis.
          </DialogDescription>
        </DialogHeader>

        <p className="text-xs rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-warning-foreground">
          Experimental spectrum — sensor calibration pending. Peaks are not confirmed fault frequencies.
        </p>

        <div className="flex gap-1">
          {(["x", "y", "z"] as const).map((ax) => (
            <Button
              key={ax}
              type="button"
              size="sm"
              variant={axis === ax ? "default" : "outline"}
              className={cn("h-7 px-3 text-xs uppercase")}
              onClick={() => setAxis(ax)}
            >
              {ax}
            </Button>
          ))}
        </div>

        <div className="h-[240px] w-full">
          {spectrum.blocked ? (
            <p className="text-sm text-muted-foreground py-8 text-center">{spectrum.blockReason}</p>
          ) : spectrum.rows.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={spectrum.rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis
                  dataKey="hz"
                  tick={{ fontSize: 10 }}
                  tickFormatter={(v) => `${Number(v).toFixed(0)}`}
                  label={{ value: "Hz", position: "insideBottom", offset: -4 }}
                />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip
                  cursor={{ fill: "hsl(var(--muted) / 0.2)" }}
                  formatter={(v) => [Number(v ?? 0).toFixed(4), "Magnitude"]}
                  labelFormatter={(l) => `${Number(l).toFixed(2)} Hz`}
                />
                <Bar dataKey="mag" fill="hsl(var(--primary))" radius={[2, 2, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-muted-foreground py-8 text-center">No spectrum to display.</p>
          )}
        </div>

        {!spectrum.blocked && (
          <p className="text-xs text-muted-foreground">
            N={spectrum.n} · NFFT={spectrum.nfft} · f = k · Fs / NFFT
            {spectrum.peakHz != null ? ` · peak ~ ${spectrum.peakHz.toFixed(1)} Hz` : ""}
            {rmsSeries && rmsSeries.length > 0 ? " · RMS history is not used for this FFT." : ""}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
