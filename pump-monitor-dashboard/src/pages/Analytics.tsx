import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from "recharts";
import { Header } from "../components/layout/Header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Badge } from "../components/ui/badge";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter } from "../lib/tenant";
import { PUMP_LIST_COLUMNS } from "../lib/supabaseColumns";
import type { Pump } from "../types";
import type { FftAxis, RawWaveform, SignalWindowMeta } from "../types/telemetry";
import {
  downloadAndParseRaw,
  listSignalWindows,
  pickDefaultWindow,
} from "../services/supabase/rawWaveforms";
import {
  computeMultiAxisSpectrum,
  shaftHarmonicsHz,
  type WaveformReconstruction,
} from "../utils/signalProcessing";
import { fftEligibility } from "../lib/telemetryStatus";
import { formatDubaiDateTime } from "../lib/datetime";
import { downloadCsv } from "../lib/csvExport";
import { fmtDecimal2 } from "../lib/formatDisplay";
import { RawWaveformChart } from "../components/charts/RawWaveformChart";
import { SignalQualityCard } from "../components/pump/SignalQualityCard";
import { PAGE_COPY } from "../config/branding";
import { AssetHierarchySelectors } from "../components/shared/AssetHierarchySelectors";
import { formatAccel } from "../lib/units";
import { useAccelUnit } from "../context/AccelUnitContext";

type PumpRow = {
  id: string;
  name: string | null;
  location: string | null;
  model: string | null;
  install_date: string | null;
  last_maintenance: string | null;
  status: string | null;
  fleet_id?: string | null;
};

function mapPump(p: PumpRow): Pump {
  return {
    id: p.id,
    name: p.name ?? p.id,
    location: p.location ?? "Unknown location",
    model: p.model ?? "Unknown model",
    installDate: p.install_date ?? "",
    lastMaintenance: p.last_maintenance ?? "",
    status:
      p.status?.toLowerCase() === "critical"
        ? "Critical"
        : p.status?.toLowerCase() === "warning"
          ? "Warning"
          : "Normal",
  };
}

export function Analytics() {
  const { unit } = useAccelUnit();
  const [searchParams] = useSearchParams();
  const pumpIdFromUrl = searchParams.get("pump_id");

  const [selectedPumpId, setSelectedPumpId] = useState("");
  const [windows, setWindows] = useState<SignalWindowMeta[]>([]);
  const [selectedWindowId, setSelectedWindowId] = useState("");
  const [waveform, setWaveform] = useState<RawWaveform | null>(null);
  const [recon, setRecon] = useState<WaveformReconstruction | null>(null);
  const [loading, setLoading] = useState(true);
  const [rawLoading, setRawLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [axis, setAxis] = useState<FftAxis>("combined");
  const [rpmInput, setRpmInput] = useState("");
  const [rpmEnabled, setRpmEnabled] = useState(false);
  const [expand, setExpand] = useState<"none" | "wave" | "fft">("none");
  const [showOriginal, setShowOriginal] = useState(false);
  const [lockedWindowId, setLockedWindowId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!supabase) {
        setError("Supabase is not configured.");
        setLoading(false);
        return;
      }
      const { data, error: err } = await applyTenantFilter(
        supabase.from("pumps").select(PUMP_LIST_COLUMNS).order("id")
      );
      if (cancelled) return;
      if (err) {
        setError(err.message);
        setLoading(false);
        return;
      }
      const list = ((data ?? []) as unknown as PumpRow[]).map(mapPump);
      const initial =
        (pumpIdFromUrl && list.some((p) => p.id === pumpIdFromUrl) && pumpIdFromUrl) ||
        list[0]?.id ||
        "";
      setSelectedPumpId(initial);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [pumpIdFromUrl]);

  useEffect(() => {
    if (!selectedPumpId) return;
    let cancelled = false;
    setWaveform(null);
    setRecon(null);
    void listSignalWindows({ pumpId: selectedPumpId }).then(({ data, error: listErr }) => {
      if (cancelled) return;
      if (listErr) setError(listErr);
      setWindows(data);
      setSelectedWindowId((current) => {
        if (lockedWindowId && data.some((w) => w.id === lockedWindowId)) return lockedWindowId;
        if (current && data.some((w) => w.id === current)) return current;
        const def = pickDefaultWindow(data);
        return def?.id ?? data[0]?.id ?? "";
      });
    });
    return () => {
      cancelled = true;
    };
  }, [selectedPumpId]);

  const selectedWindow = useMemo(
    () => windows.find((w) => w.id === selectedWindowId) ?? null,
    [windows, selectedWindowId]
  );

  useEffect(() => {
    if (!selectedWindow) {
      setWaveform(null);
      setRecon(null);
      return;
    }
    let cancelled = false;
    setRawLoading(true);
    void downloadAndParseRaw(selectedWindow).then(({ data, error: dlErr, reconstruction }) => {
      if (cancelled) return;
      setRawLoading(false);
      if (dlErr) setError(dlErr);
      setWaveform(data);
      setRecon(reconstruction ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedWindow]);

  const spectrum = useMemo(() => {
    if (!recon?.ok) return null;
    return computeMultiAxisSpectrum(recon.dynamicX, recon.dynamicY, recon.dynamicZ, recon.sampleRateHz);
  }, [recon]);

  const eligibility = useMemo(
    () =>
      fftEligibility({
        quality: selectedWindow?.recordQuality ?? "UNKNOWN",
        contiguousSampleCount: recon?.dynamicX.length ?? 0,
        reconstructionOk: recon?.ok === true,
      }),
    [selectedWindow, recon]
  );

  const activeSpec = spectrum ? spectrum[axis === "combined" ? "combined" : axis] : null;
  const peaks = spectrum ? spectrum.peaks[axis === "combined" ? "combined" : axis] : [];

  const assumedRpm = Number(rpmInput);
  const harmonics = useMemo(() => {
    if (!rpmEnabled || !activeSpec || !Number.isFinite(assumedRpm) || assumedRpm <= 0) return [];
    return shaftHarmonicsHz(assumedRpm, activeSpec.nyquistHz);
  }, [rpmEnabled, assumedRpm, activeSpec]);

  const exportWaveform = useCallback(() => {
    if (!waveform) return;
    downloadCsv(
      `waveform_seq_${waveform.sequence ?? "na"}.csv`,
      ["sample_index", "time_ms", "x_g_dynamic", "y_g_dynamic", "z_g_dynamic"],
      waveform.samples.map((s) => [s.sampleIndex, s.timeMs, s.x, s.y, s.z])
    );
  }, [waveform]);

  const exportSpectrum = useCallback(() => {
    if (!activeSpec) return;
    downloadCsv(
      `fft_seq_${waveform?.sequence ?? "na"}_${axis}.csv`,
      ["hz", "amplitude_g", "representation"],
      activeSpec.hz.map((h, i) => [
        h,
        activeSpec.amplitude[i] ?? 0,
        axis === "combined"
          ? "combined_rss_axis_spectra_not_fft_of_vector_magnitude"
          : axis,
      ])
    );
  }, [activeSpec, axis, waveform]);

  const exportMeta = useCallback(() => {
    downloadCsv(
      `capture_meta_seq_${selectedWindow?.sequenceNo ?? "na"}.csv`,
      ["field", "value"],
      [
        ["sequence_no", selectedWindow?.sequenceNo ?? ""],
        ["timestamp_type", "cloud_receipt_captured_at"],
        ["received_at_utc", selectedWindow?.capturedAt ?? ""],
        ["sample_rate_hz", selectedWindow?.sampleRateHz ?? ""],
        ["sample_count", recon?.dynamicX.length ?? selectedWindow?.sampleCount ?? ""],
        ["record_quality", selectedWindow?.recordQuality ?? ""],
        ["received_chunks", selectedWindow?.receivedChunks ?? ""],
        ["expected_chunks", selectedWindow?.expectedChunks ?? ""],
        ["combined_rms_g", recon?.combinedRms ?? ""],
        ["vector_peak_g", recon?.vectorPeak ?? ""],
        ["crest_factor", recon?.crestFactor ?? ""],
        ["df_hz", recon ? recon.sampleRateHz / recon.nominalCount : ""],
        ["nyquist_hz", recon ? recon.sampleRateHz / 2 : ""],
      ]
    );
  }, [selectedWindow, recon]);

  const displayWaveform = useMemo(() => {
    if (!waveform || !recon || recon.dynamicX.length === 0) return waveform;
    const xs = showOriginal ? recon.gX : recon.dynamicX;
    const ys = showOriginal ? recon.gY : recon.dynamicY;
    const zs = showOriginal ? recon.gZ : recon.dynamicZ;
    return {
      ...waveform,
      samples: xs.map((x, i) => ({
        sampleIndex: i,
        timeMs: recon.timeMs[i] ?? i * (1000 / recon.sampleRateHz),
        x,
        y: ys[i] ?? null,
        z: zs[i] ?? null,
      })),
    };
  }, [waveform, recon, showOriginal]);

  const dominant = peaks[0];

  return (
    <div className="min-h-screen">
      <Header
        title={PAGE_COPY.deepAnalysis.title}
        subtitle={PAGE_COPY.deepAnalysis.subtitle}
      />
      <div className="p-4 space-y-3">
        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <AssetHierarchySelectors requireAsset showSensor />
        <div className="flex flex-wrap gap-3">
          {windows.length === 0 && !loading ? (
            <p className="text-sm text-muted-foreground self-center">No RAW captures.</p>
          ) : (
            <Select
              value={selectedWindowId || undefined}
              onValueChange={(id) => {
                setLockedWindowId(id);
                setSelectedWindowId(id);
              }}
            >
              <SelectTrigger className="min-w-[280px]">
                <SelectValue placeholder="Diagnostic capture" />
              </SelectTrigger>
              <SelectContent>
                {windows.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    seq {w.sequenceNo ?? "—"} · {w.recordQuality} · {w.receivedChunks ?? "—"}/
                    {w.expectedChunks ?? "—"} · {formatDubaiDateTime(w.capturedAt)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="flex flex-wrap gap-3 text-sm">
          <Badge variant="secondary">Seq {selectedWindow?.sequenceNo ?? "—"}</Badge>
          <span className="text-muted-foreground">
            Cloud receipt (Asia/Dubai): {formatDubaiDateTime(selectedWindow?.capturedAt)}
          </span>
          <span className="text-muted-foreground">
            Fs {selectedWindow?.sampleRateHz ?? recon?.sampleRateHz ?? "—"} Hz · N{" "}
            {recon?.dynamicX.length ?? selectedWindow?.sampleCount ?? "—"} ·{" "}
            {selectedWindow?.burstMs ??
              (recon ? Math.round((1000 * recon.nominalCount) / recon.sampleRateHz) : "—")}{" "}
            ms
          </span>
          <span>
            Chunks {selectedWindow?.receivedChunks ?? recon?.receivedChunks ?? "—"}/
            {selectedWindow?.expectedChunks ?? recon?.expectedChunks ?? "—"}
          </span>
          <Badge variant={eligibility.eligible ? "success" : "warning"}>
            {eligibility.eligible ? "Complete — FFT eligible" : "FFT withheld"}
          </Badge>
          <Button type="button" size="sm" variant="outline" onClick={() => setShowOriginal((v) => !v)}>
            {showOriginal ? "Show mean-removed" : "Show original (with gravity)"}
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 text-sm">
          <Kpi label="Combined RMS" value={recon ? formatAccel(recon.combinedRms, unit) : "—"} hint="from capture" />
          <Kpi label="Vector peak" value={recon ? formatAccel(recon.vectorPeak, unit) : "—"} />
          <Kpi label="Crest factor" value={recon ? fmtDecimal2(recon.crestFactor) : "—"} />
          <Kpi
            label="Dominant freq"
            value={dominant ? `${dominant.hz.toFixed(2)} Hz` : "—"}
          />
          <Kpi
            label="Δf"
            value={recon ? `${(recon.sampleRateHz / recon.nominalCount).toFixed(3)} Hz` : "—"}
          />
          <Kpi label="Nyquist" value={recon ? `${(recon.sampleRateHz / 2).toFixed(0)} Hz` : "—"} />
        </div>

        <div className={`grid gap-3 ${expand === "none" ? "xl:grid-cols-2" : "grid-cols-1"}`}>
          {expand !== "fft" ? (
          <div>
          <div className="flex justify-end mb-1">
            <Button type="button" size="sm" variant="ghost" className="h-6 text-xs" onClick={() => setExpand(expand === "wave" ? "none" : "wave")}>
              {expand === "wave" ? "Side by side" : "Expand"}
            </Button>
          </div>
          <RawWaveformChart waveform={displayWaveform} loading={rawLoading} error={null} compact />
          </div>
          ) : null}
          {expand !== "wave" ? (
          <Card>
            <CardHeader className="pb-2">
              <div className="flex justify-between gap-2">
              <CardTitle className="text-base">Frequency spectrum (FFT)</CardTitle>
              <Button type="button" size="sm" variant="ghost" className="h-6 text-xs" onClick={() => setExpand(expand === "fft" ? "none" : "fft")}>
                {expand === "fft" ? "Side by side" : "Expand"}
              </Button>
              </div>
              <CardDescription>
                Hann-windowed exact-length DFT. Δf = Fs/N ≈ 1.667 Hz at 200 Hz / 120 samples. Nyquist
                100 Hz. Experimental — sensor calibration pending. Do not treat peaks as confirmed
                bearing faults.
              </CardDescription>
              <div className="flex flex-wrap gap-1 pt-2">
                {(["x", "y", "z", "combined"] as FftAxis[]).map((ax) => (
                  <Button
                    key={ax}
                    type="button"
                    size="sm"
                    variant={axis === ax ? "default" : "outline"}
                    className="h-7 px-2 text-xs uppercase"
                    onClick={() => setAxis(ax)}
                  >
                    {ax}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-end gap-2 pt-2">
                <div>
                  <Label htmlFor="rpm" className="text-[10px]">Reference RPM</Label>
                  <Input
                    id="rpm"
                    className="h-7 w-28"
                    value={rpmInput}
                    placeholder="optional"
                    onChange={(e) => {
                      setRpmInput(e.target.value);
                      setRpmEnabled(e.target.value.trim().length > 0);
                    }}
                  />
                </div>
                <p className="text-[10px] text-muted-foreground">Assumed reference RPM — not measured.</p>
              </div>
            </CardHeader>
            <CardContent>
              <div className="h-[220px]">
                {!eligibility.eligible ? (
                  <p className="text-sm text-muted-foreground py-16 text-center">{eligibility.reason}</p>
                ) : activeSpec ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={activeSpec.hz.map((hz, i) => ({
                        hz,
                        amp: activeSpec.amplitude[i] ?? 0,
                      }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="hz" tick={{ fontSize: 10 }} tickFormatter={(v) => Number(v).toFixed(0)} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip
                        formatter={(v) => [Number(v ?? 0).toFixed(5), "Amplitude"]}
                        labelFormatter={(l) => `${Number(l).toFixed(2)} Hz`}
                      />
                      <Bar dataKey="amp" fill="hsl(var(--primary))" isAnimationActive={false} />
                      {harmonics.map((h) => (
                        <ReferenceLine
                          key={h.order}
                          x={h.hz}
                          stroke="hsl(var(--warning))"
                          strokeDasharray="4 4"
                          label={{ value: `${h.order}×`, fontSize: 10, fill: "hsl(var(--warning))" }}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-sm text-muted-foreground py-16 text-center">No spectrum.</p>
                )}
              </div>
            </CardContent>
          </Card>
          ) : null}
        </div>

        <SignalQualityCard
          window={selectedWindow}
          waveform={waveform}
          eligibility={eligibility}
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dominant peaks</CardTitle>
            <CardDescription>Non-DC local maxima on the selected spectrum. Not a fault diagnosis.</CardDescription>
          </CardHeader>
          <CardContent>
            {peaks.length === 0 ? (
              <p className="text-sm text-muted-foreground">No peaks (or FFT withheld).</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1">Hz</th>
                      <th className="py-1">Amplitude (g)</th>
                      <th className="py-1">Spectrum</th>
                      <th className="py-1">Equiv. RPM (not measured)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {peaks.map((p) => (
                      <tr key={p.bin} className="border-t">
                        <td className="py-1 font-mono">{p.hz.toFixed(2)}</td>
                        <td className="py-1 font-mono">{p.amplitude.toFixed(5)}</td>
                        <td className="py-1">{axis}</td>
                        <td className="py-1 font-mono">{(p.hz * 60).toFixed(0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Engineering RPM overlay</CardTitle>
            <CardDescription>
              Optional, unverified. Default 3000 RPM is an engineering assumption, not a measured
              motor speed.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="rpm">Assumed RPM</Label>
              <Input
                id="rpm"
                className="w-32"
                value={rpmInput}
                onChange={(e) => setRpmInput(e.target.value)}
              />
            </div>
            <Button type="button" variant={rpmEnabled ? "default" : "outline"} onClick={() => setRpmEnabled((v) => !v)}>
              {rpmEnabled ? "Hide harmonics" : "Show 1× / 2× / 3× (unverified)"}
            </Button>
            {rpmEnabled ? (
              <p className="text-xs text-warning">
                Assumed reference — not verified ({assumedRpm} RPM, 1× = {(assumedRpm / 60).toFixed(2)} Hz).
                Harmonics at or beyond Nyquist are limited. This is not rated equipment speed.
              </p>
            ) : null}
          </CardContent>
        </Card>

        {recon ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Signal quality metrics</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <p className="text-[11px] text-muted-foreground">Combined RMS</p>
                <p className="font-medium">{fmtDecimal2(recon.combinedRms)} g</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Vector peak</p>
                <p className="font-medium">{fmtDecimal2(recon.vectorPeak)} g</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Crest factor</p>
                <p className="font-medium">{fmtDecimal2(recon.crestFactor)}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Static |g|</p>
                <p className="font-medium">{fmtDecimal2(recon.staticGravityMagnitude)} g</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Δf</p>
                <p className="font-medium">
                  {recon.nominalCount ? (recon.sampleRateHz / recon.nominalCount).toFixed(3) : "—"} Hz
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Nyquist</p>
                <p className="font-medium">{(recon.sampleRateHz / 2).toFixed(0)} Hz</p>
              </div>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Engineering interpretation</CardTitle>
            <CardDescription>
              Evidence-based notes for the selected capture. Combined spectrum is RSS of axis
              amplitudes, not the FFT of instantaneous vector magnitude.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {dominant ? (
              <p>
                Dominant combined/selected component near {dominant.hz.toFixed(2)} Hz (amplitude{" "}
                {dominant.amplitude.toFixed(5)} g). A ~43.3 Hz component, if present, is not
                established as rotational, hydraulic, or fault-related.
              </p>
            ) : (
              <p>No dominant non-DC peak for this capture (or FFT withheld).</p>
            )}
            <p>
              Do not diagnose imbalance, misalignment, cavitation, looseness or bearing damage from a
              single spectrum.
            </p>
            <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">
              <li>Short ~600 ms capture; Δf ≈ Fs/N (~1.67 Hz at 200 Hz / 120 samples).</li>
              <li>Nyquist 100 Hz is not guaranteed diagnostic bandwidth.</li>
              <li>Actual shaft speed and operating conditions are unknown.</li>
              <li>Sensor calibration is not fully established.</li>
              <li>Insufficient bandwidth for comprehensive high-frequency bearing analysis.</li>
            </ul>
          </CardContent>
        </Card>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={!waveform} onClick={exportWaveform}>
            Export XYZ CSV
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!activeSpec} onClick={exportSpectrum}>
            Export FFT CSV
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={exportMeta}>
            Export capture metadata
          </Button>
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-medium">{value}</p>
      {hint ? <p className="text-[10px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
