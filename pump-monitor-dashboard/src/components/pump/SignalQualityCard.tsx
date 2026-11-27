import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Badge } from "../ui/badge";
import type { FftEligibility, RawWaveform, SignalWindowMeta } from "../../types/telemetry";

type SignalQualityCardProps = {
  window: SignalWindowMeta | null;
  waveform: RawWaveform | null;
  eligibility: FftEligibility;
};

export function SignalQualityCard({ window, waveform, eligibility }: SignalQualityCardProps) {
  const q = waveform?.recordQuality ?? window?.recordQuality ?? "UNKNOWN";
  const recv = waveform?.receivedChunks ?? window?.receivedChunks;
  const exp = waveform?.expectedChunks ?? window?.expectedChunks;
  const fs = waveform?.sampleRateHz ?? window?.sampleRateHz;
  const n = waveform?.samples.length ?? window?.sampleCount;
  const duration =
    fs && n ? `${(n / fs).toFixed(3)} s` : window?.burstMs != null ? `${window.burstMs} ms` : "—";

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-medium">Signal quality</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-[11px] text-muted-foreground">Quality</p>
          <Badge variant={q === "FULL" ? "success" : q === "PARTIAL" ? "warning" : "outline"}>{q}</Badge>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Chunks</p>
          <p className="font-medium">
            {recv ?? "—"}/{exp ?? "—"}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Longest contiguous chunks</p>
          <p className="font-medium">
            {waveform?.longestContiguousChunks ?? window?.longestContiguousChunks ?? "—"}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Sample rate</p>
          <p className="font-medium">{fs != null ? `${fs} Hz` : "—"}</p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Sample count</p>
          <p className="font-medium">{n ?? "—"}</p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Duration</p>
          <p className="font-medium">{duration}</p>
        </div>
        <div className="col-span-2 text-xs text-muted-foreground border-t pt-2">
          FFT: {eligibility.eligible ? "Available (experimental)" : "Unavailable"} — {eligibility.reason}
        </div>
      </CardContent>
    </Card>
  );
}
