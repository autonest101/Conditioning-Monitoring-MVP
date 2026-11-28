import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "../components/layout/Header";
import { Badge } from "../components/ui/badge";
import { useAuth } from "../context/AuthContext";
import { PumpForm } from "../components/dashboard/PumpForm";
import { isValidVibrationSummary } from "../utils/signalProcessing";
import { Card, CardContent } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter } from "../lib/tenant";
import { PAGE_COPY } from "../config/branding";
import { formatDate } from "../lib/utils";
import { fmtDecimal2, fmtWhole } from "../lib/formatDisplay";
import {
  countValidSummariesForPump,
  getLatestModuleTelemetry,
  getModuleTelemetryHistory,
  mapModuleTelemetryRow,
} from "../services/supabase/moduleTelemetry";
import type { ModuleTelemetry, TelemetryRangeKey, TelemetryTrendPoint } from "../types/telemetry";
import { freshnessFromReceivedAt, freshnessLabel, formatRelativeAge, telemetryRangeMs } from "../lib/telemetryStatus";
import { TelemetryTrendChart } from "../components/charts/TelemetryTrendChart";
import { CollapsibleSection } from "../components/ui/collapsible-section";
import { displayAssetCategory, displayOrNA, formatMachineType } from "../lib/domainLabels";
import { isProvisionalVerification, parseTechnicalSpecs } from "../lib/technicalSpecs";
import { PUMP_DETAIL_COLUMNS } from "../lib/supabaseColumns";
import { AssetPrivateImage, ViewNameplateButton } from "../components/pump/AssetPrivateImage";
import { completenessFromCapture, completenessLabel } from "../lib/mechanicalCondition";
import { pickDefaultWindow } from "../services/supabase/rawWaveforms";
import { formatDubaiDateTime } from "../lib/datetime";
import { AssetHierarchySelectors } from "../components/shared/AssetHierarchySelectors";
import { useAssetSelection } from "../context/AssetSelectionContext";
import { useAccelUnit } from "../context/AccelUnitContext";
import { formatAccel, formatTemperatureC, maskHardwareId } from "../lib/units";
import { assessmentLabel, evaluateBaseline } from "../lib/baselineReadiness";
import { BRAND } from "../config/branding";

type PumpRow = Record<string, unknown>;
type ModuleRow = {
  id: string;
  name: string | null;
  hub_id: string | null;
  pump_id: string | null;
  status?: string | null;
  battery_level?: number | null;
  last_seen?: string | null;
  module_code?: string | null;
  hardware_mac?: string | null;
};
type HubRow = {
  id: string;
  name: string | null;
  hub_code?: string | null;
  hardware_mac?: string | null;
};

const PUMP_COLUMNS = PUMP_DETAIL_COLUMNS;

export function PumpDetails() {
  const { role } = useAuth();
  const navigate = useNavigate();
  const { unit } = useAccelUnit();
  const { fleets, selection, windows, sensorsOnAsset, setWindowId } = useAssetSelection();
  const pumpId = selection.assetId;
  const revealHw = role === "admin";

  const [row, setRow] = useState<PumpRow | null>(null);
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [hubs, setHubs] = useState<HubRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<ModuleTelemetry | null>(null);
  const [trend, setTrend] = useState<TelemetryTrendPoint[]>([]);
  const [trendRange, setTrendRange] = useState<TelemetryRangeKey>("24H");
  const [validCount, setValidCount] = useState(0);
  const [firstValid, setFirstValid] = useState<string | null>(null);
  const [maintNote, setMaintNote] = useState<string>("No maintenance records available for this asset.");

  const latestReceived = windows[0] ?? null;
  const latestFftEligible = pickDefaultWindow(windows);
  const groupName =
    fleets.find((f) => f.id === (row?.fleet_id as string))?.name ??
    fleets.find((f) => f.id === selection.fleetId)?.name;

  useEffect(() => {
    if (!pumpId || !supabase) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      setLoading(true);
      let pumpRes = await applyTenantFilter(
        supabase.from("pumps").select(PUMP_COLUMNS).eq("id", pumpId)
      ).maybeSingle();
      if (pumpRes.error) {
        pumpRes = await applyTenantFilter(supabase.from("pumps").select("*").eq("id", pumpId)).maybeSingle();
      }
      if (cancelled) return;
      if (pumpRes.error) {
        setError(pumpRes.error.message);
        setLoading(false);
        return;
      }
      setRow((pumpRes.data as unknown as PumpRow) ?? null);
      const mod = await applyTenantFilter(
        supabase
          .from("modules")
          .select("id,name,hub_id,pump_id,status,battery_level,last_seen,module_code")
          .eq("pump_id", pumpId)
      );
      setModules((mod.data ?? []) as ModuleRow[]);
      const hubIds = [
        ...new Set(
          [
            (pumpRes.data as unknown as PumpRow | null)?.hub_id as string | undefined,
            ...((mod.data ?? []) as ModuleRow[]).map((m) => m.hub_id ?? ""),
          ].filter(Boolean)
        ),
      ];
      if (hubIds.length) {
        const h = await applyTenantFilter(supabase.from("hubs").select("id,name,hub_code").in("id", hubIds));
        setHubs((h.data ?? []) as HubRow[]);
      } else setHubs([]);
      const tasks = await applyTenantFilter(
        supabase.from("maintenance_tasks").select("id,status,title,due_date").eq("pump_id", pumpId).limit(5)
      );
      if (!tasks.error && tasks.data && (tasks.data as unknown[]).length > 0) {
        setMaintNote("Open or scheduled tasks exist. Completed maintenance history is not confirmed in this view.");
      } else {
        setMaintNote("No maintenance records available for this asset.");
      }
      setError(null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [pumpId]);

  useEffect(() => {
    if (!pumpId) return;
    let cancelled = false;
    const scope = { pumpId, moduleId: selection.sensorId || undefined };
    void (async () => {
      const [latest, hist, counts] = await Promise.all([
        getLatestModuleTelemetry(scope),
        getModuleTelemetryHistory(scope, trendRange),
        countValidSummariesForPump(pumpId),
      ]);
      if (cancelled) return;
      setTelemetry(latest.data);
      setTrend(hist.data);
      setValidCount(counts.valid);
      setFirstValid(counts.firstAt);
    })();
    return () => {
      cancelled = true;
    };
  }, [pumpId, selection.sensorId, trendRange]);

  useEffect(() => {
    if (!pumpId || !supabase) return;
    const client = supabase;
    const channel = client
      .channel(`asset-details:${pumpId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "module_telemetry", filter: `pump_id=eq.${pumpId}` },
        (payload) => {
          const mapped = mapModuleTelemetryRow(payload.new as Record<string, unknown>);
          setTelemetry(mapped);
          const windowMs = telemetryRangeMs(trendRange);
          const cutoff = windowMs == null ? 0 : Date.now() - windowMs;
          const t = new Date(mapped.capturedAt).getTime();
          if (Number.isFinite(t) && t >= cutoff) {
            setTrend((prev) =>
              [
                ...prev,
                {
                  capturedAt: mapped.capturedAt,
                  rmsG: mapped.vibrationRmsG,
                  peakG: mapped.peakG,
                  sequenceNo: mapped.sequenceNo,
                  sensorStatus: mapped.sensorStatus,
                  valid: isValidVibrationSummary(mapped.vibrationRmsG, mapped.peakG, mapped.sensorStatus),
                },
              ].slice(-400)
            );
          }
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [pumpId, trendRange]);

  const tech = parseTechnicalSpecs(row?.technical_specs);
  const provisionalSpecs = isProvisionalVerification(row?.technical_specs);
  const specsComplete = Boolean(row?.model && row?.rated_power_kw != null && row?.rated_rpm != null);
  const baseline = evaluateBaseline({
    validCount,
    firstValidAt: firstValid,
    specsComplete,
  });
  const vibOk = isValidVibrationSummary(telemetry?.vibrationRmsG, telemetry?.peakG, telemetry?.sensorStatus);
  const freshness = freshnessFromReceivedAt(telemetry?.capturedAt);

  const validHist = trend.filter((t) => t.valid && t.rmsG != null);
  const regimeNote = useMemo(() => {
    if (validHist.length < 8) return null;
    const mid = Math.floor(validHist.length / 2);
    const a = avg(validHist.slice(0, mid).map((p) => p.rmsG as number));
    const b = avg(validHist.slice(mid).map((p) => p.rmsG as number));
    if (a > 0 && Math.abs(b - a) / a > 0.2) {
      return b > a
        ? "Later valid measurements show a higher vibration regime than earlier in this range."
        : "Later valid measurements show a lower vibration regime than earlier in this range.";
    }
    return "Valid measurements in this range do not show a large RMS regime change.";
  }, [validHist]);

  if (loading) {
    return (
      <div>
        <Header title={PAGE_COPY.assetDetails.title} subtitle={PAGE_COPY.assetDetails.subtitle} />
        <div className="p-4">
          <Skeleton className="h-40" />
        </div>
      </div>
    );
  }

  const name = String(row?.name ?? "Asset");

  return (
    <div>
      <Header title={PAGE_COPY.assetDetails.title} subtitle={PAGE_COPY.assetDetails.subtitle} />
      <div className="p-4 space-y-3">
        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <AssetHierarchySelectors requireAsset showSensor={sensorsOnAsset.length > 1} />

        <div className="grid gap-3 lg:grid-cols-[180px_1fr]">
          <AssetPrivateImage
            path={row?.asset_photo_path as string | null}
            alt={`${name} photograph`}
            placeholder="Asset photo not available."
            previewTitle="Asset photograph"
          />
          <Card>
            <CardContent className="p-3">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <p className="font-semibold">{name}</p>
                <Badge variant="secondary">{assessmentLabel(baseline.state)}</Badge>
                <span className="text-xs text-muted-foreground">{groupName}</span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-1 text-xs">
                <Spec k="Asset code" v={displayOrNA(row?.pump_code as string)} />
                <Spec k="Category" v={displayAssetCategory(row?.asset_category as string)} />
                <Spec
                  k="Type"
                  v={formatMachineType((row?.machine_type as string) ?? (row?.type as string))}
                />
                <Spec k="Manufacturer" v={displayOrNA(row?.manufacturer as string)} />
                <Spec k="Model" v={displayOrNA(row?.model as string)} />
                <Spec k="Serial number" v={displayOrNA(row?.serial_number as string)} />
                <Spec
                  k="Application"
                  v={
                    (row?.application as string)?.trim()
                      ? displayOrNA(row?.application as string)
                      : formatMachineType(tech.pumpService)
                  }
                />
                <Spec
                  k="Mounting orientation"
                  v={formatMachineType(
                    (row?.mounting_orientation as string) || tech.pumpConfiguration
                  )}
                />
                <Spec
                  k="Rated power"
                  v={row?.rated_power_kw != null ? `${fmtDecimal2(Number(row.rated_power_kw))} kW` : "Not recorded"}
                />
                <Spec k="Rated RPM" v={row?.rated_rpm != null ? fmtWhole(Number(row.rated_rpm)) : "Not recorded"} />
                <Spec k="Actual RPM" v="Not verified" />
                <Spec k="Location" v={displayOrNA(row?.location as string)} />
                {tech.ratedFlowLps != null && tech.ratedFlowM3h != null ? (
                  <Spec
                    k="Rated flow"
                    v={`${fmtDecimal2(tech.ratedFlowLps)} L/s (${fmtDecimal2(tech.ratedFlowM3h)} m³/h)`}
                  />
                ) : null}
                {tech.ratedHeadM != null ? (
                  <Spec k="Rated head" v={`${fmtDecimal2(tech.ratedHeadM)} m`} />
                ) : null}
                <Spec
                  k="Installed"
                  v={row?.install_date ? formatDate(String(row.install_date)) : "Not recorded"}
                />
                <Spec k="Criticality" v={displayOrNA(row?.criticality_band as string)} />
              </div>
              {provisionalSpecs ? (
                <p className="text-[11px] text-muted-foreground mt-2">
                  Specifications pending verification
                </p>
              ) : null}
              {!specsComplete ? (
                <p className="text-[11px] text-muted-foreground mt-2">
                  Commissioning incomplete: model, rated power or rated speed not recorded.
                </p>
              ) : null}
              <ViewNameplateButton path={row?.nameplate_photo_path as string | null} />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardContent className="p-3 space-y-3">
            <p className="text-sm font-semibold">Condition monitoring</p>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
              <Metric
                k="RMS accel."
                v={vibOk ? formatAccel(telemetry?.vibrationRmsG, unit) : "Not available"}
              />
              <Metric k="Peak accel." v={vibOk ? formatAccel(telemetry?.peakG, unit) : "Not available"} />
              <Metric k="Temperature" v={formatTemperatureC(null)} />
              <Metric
                k="Battery"
                v={
                  telemetry?.batteryValid === false || telemetry?.batteryPct == null
                    ? "Not available"
                    : `${Math.round(telemetry.batteryPct)}%`
                }
              />
              <Metric
                k="RF"
                v={telemetry?.rfRssiDbm != null ? `${Math.round(telemetry.rfRssiDbm)} dBm` : "Not available"}
              />
              <Metric k="Freshness" v={freshnessLabel(freshness)} />
              <Metric
                k="Last received"
                v={telemetry?.capturedAt ? formatRelativeAge(telemetry.capturedAt) : "Awaiting"}
              />
            </div>
            <TelemetryTrendChart
              data={trend}
              range={trendRange}
              onRangeChange={setTrendRange}
              title="RMS / peak acceleration (received time)"
            />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 space-y-2 text-sm">
            <p className="font-semibold">Condition assessment</p>
            <p className="text-xs">
              Status: {assessmentLabel(baseline.state)} · {baseline.progressLabel}. The 288-sample
              figure is a collection target, not a validated baseline.
            </p>
            <p className="text-xs">{regimeNote ?? "Insufficient valid points to compare vibration regimes."}</p>
            <p className="text-xs text-muted-foreground">
              Confirm operating conditions before interpreting regime changes. Operating state is not verified.
              This is a deterministic assessment, not AI fault detection.
            </p>
            {latestReceived || latestFftEligible ? (
              <div className="flex flex-wrap items-center gap-3 text-xs border-t pt-2">
                <span>
                  Latest received seq {latestReceived?.sequenceNo ?? "—"} ·{" "}
                  {latestReceived
                    ? completenessLabel(
                        completenessFromCapture({
                          quality: latestReceived.recordQuality,
                          received: latestReceived.receivedChunks,
                          expected: latestReceived.expectedChunks,
                        })
                      )
                    : "—"}
                </span>
                <span>
                  Latest FFT-eligible seq {latestFftEligible?.sequenceNo ?? "none"}
                </span>
                <span>{formatDubaiDateTime(latestReceived?.capturedAt)}</span>
                <Button
                  size="sm"
                  className="h-7"
                  onClick={() => {
                    const open = latestFftEligible ?? latestReceived;
                    if (open?.id) setWindowId(open.id);
                    navigate(`/analytics?pump_id=${encodeURIComponent(pumpId)}`);
                  }}
                >
                  View Deep Analysis
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 space-y-3">
            <p className="text-sm font-semibold">Monitoring devices</p>
            <p className="text-[10px] text-muted-foreground">
              {BRAND.components.sense} and {BRAND.components.gateway}. Heartbeat, queue and Wi‑Fi fields are not
              monitored in this release.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-1">Sensor</th>
                    <th className="py-1">Code</th>
                    <th className="py-1">MAC</th>
                    <th className="py-1">Battery</th>
                    <th className="py-1">RF</th>
                    <th className="py-1">Last summary</th>
                    <th className="py-1">Last capture</th>
                    <th className="py-1">Heartbeat</th>
                  </tr>
                </thead>
                <tbody>
                  {(modules.length ? modules : sensorsOnAsset.map((s) => ({
                    id: s.id,
                    name: s.name,
                    hub_id: s.hubId,
                    pump_id: s.pumpId,
                    module_code: s.moduleCode,
                    hardware_mac: null,
                  }))).map((m) => (
                    <tr key={m.id} className="border-t">
                      <td className="py-1.5">{m.name ?? "Sensor"}</td>
                      <td className="py-1.5 font-mono">{m.module_code ?? "—"}</td>
                      <td className="py-1.5 font-mono">{maskHardwareId(m.hardware_mac ?? telemetry?.moduleMac, revealHw)}</td>
                      <td className="py-1.5">
                        {telemetry?.batteryPct != null && telemetry.batteryValid !== false
                          ? `${Math.round(telemetry.batteryPct)}% / ${telemetry.batteryV != null ? telemetry.batteryV.toFixed(3) + " V" : "—"}`
                          : "Not available"}
                      </td>
                      <td className="py-1.5">
                        {telemetry?.rfRssiDbm != null ? `${Math.round(telemetry.rfRssiDbm)} dBm` : "Not available"}
                      </td>
                      <td className="py-1.5">{telemetry?.capturedAt ? formatRelativeAge(telemetry.capturedAt) : "—"}</td>
                      <td className="py-1.5">{latestReceived?.capturedAt ? formatRelativeAge(latestReceived.capturedAt) : "—"}</td>
                      <td className="py-1.5">Not monitored</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-1">Gateway</th>
                    <th className="py-1">Code</th>
                    <th className="py-1">Sensors</th>
                    <th className="py-1">Connectivity</th>
                    <th className="py-1">Heartbeat</th>
                    <th className="py-1">Last forwarded summary</th>
                    <th className="py-1">Wi‑Fi / queue / uptime</th>
                  </tr>
                </thead>
                <tbody>
                  {(hubs.length ? hubs : [{ id: telemetry?.hubId ?? "gw", name: "Gateway", hub_code: telemetry?.hubRef }]).map(
                    (h) => (
                      <tr key={h.id} className="border-t">
                        <td className="py-1.5">{h.name ?? "SENTINEL Gateway"}</td>
                        <td className="py-1.5 font-mono">{h.hub_code ?? telemetry?.hubRef ?? "—"}</td>
                        <td className="py-1.5">{modules.length || sensorsOnAsset.length || 1}</td>
                        <td className="py-1.5">Not monitored</td>
                        <td className="py-1.5">Not monitored</td>
                        <td className="py-1.5">{telemetry?.capturedAt ? formatRelativeAge(telemetry.capturedAt) : "—"}</td>
                        <td className="py-1.5">Not available</td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <CollapsibleSection title="Maintenance history" defaultOpen={false}>
          <p className="text-sm text-muted-foreground">{maintNote}</p>
        </CollapsibleSection>

        {role === "admin" && pumpId ? <PumpForm key={pumpId} defaultPumpId={pumpId} /> : null}
      </div>
    </div>
  );
}

function Spec({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <span className="text-muted-foreground">{k}: </span>
      <span className="font-medium">{v}</span>
    </div>
  );
}

function Metric({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-md border px-2 py-1.5">
      <p className="text-[10px] text-muted-foreground">{k}</p>
      <p className="font-medium">{v}</p>
    </div>
  );
}

function avg(xs: number[]): number {
  if (!xs.length) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
