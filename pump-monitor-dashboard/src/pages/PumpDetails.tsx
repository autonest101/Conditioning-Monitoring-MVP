import { useEffect, useMemo, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Header } from "../components/layout/Header";
import { Badge } from "../components/ui/badge";
import { useAuth } from "../context/AuthContext";
import { PumpForm } from "../components/dashboard/PumpForm";
import { isValidVibrationSummary } from "../utils/signalProcessing";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter } from "../lib/tenant";
import { FleetSelector } from "../components/dashboard/FleetSelector";
import { fetchFleetsForTenant, type FleetOption } from "../services/supabase/fleets";
import type { Pump, PumpDetails as PumpDetailsType, Alert } from "../types";
import { ArrowLeft } from "lucide-react";
import { formatDate, formatDateTime } from "../lib/utils";
import { fmtDecimal2, fmtWhole } from "../lib/formatDisplay";
import {
  getLatestModuleTelemetry,
  getModuleTelemetryHistory,
  mapModuleTelemetryRow,
} from "../services/supabase/moduleTelemetry";
import { listSignalWindows, pickDefaultWindow } from "../services/supabase/rawWaveforms";
import type {
  ModuleTelemetry,
  SignalWindowMeta,
  TelemetryRangeKey,
  TelemetryTrendPoint,
} from "../types/telemetry";
import {
  freshnessFromReceivedAt,
  telemetryRangeMs,
} from "../lib/telemetryStatus";
import { engineeringObservations } from "../lib/engineeringObservations";
import { LiveConditionKpis } from "../components/pump/LiveConditionKpis";
import { HardwareStatus } from "../components/dashboard/HardwareStatus";
import { TelemetryTrendChart } from "../components/charts/TelemetryTrendChart";
import { CollapsibleSection } from "../components/ui/collapsible-section";
import { LABELS, displayAssetCategory, displayOrNA } from "../lib/domainLabels";
import {
  completenessFromCapture,
  completenessLabel,
  mechanicalConditionForPilot,
  mechanicalConditionLabel,
} from "../lib/mechanicalCondition";
import { formatDubaiDateTime } from "../lib/datetime";

type PumpRow = {
  id: string;
  name: string | null;
  location: string | null;
  model: string | null;
  install_date: string | null;
  last_maintenance: string | null;
  status: string | null;
  module_id?: string | null;
  fleet_id?: string | null;
  hub_id?: string | null;
  pump_code?: string | null;
  type?: string | null;
  rated_power_kw?: number | null;
  rated_rpm?: number | null;
  asset_category?: string | null;
  asset_subcategory?: string | null;
  machine_type?: string | null;
  criticality_band?: string | null;
  manufacturer?: string | null;
  orientation?: string | null;
};

type ModuleRow = {
  id: string;
  name: string | null;
  hub_id: string | null;
  pump_id: string | null;
  status?: string | null;
  battery_level?: number | null;
  last_seen?: string | null;
  module_code?: string | null;
};

type AlertRow = {
  id: string;
  pump_id: string | null;
  severity: string | null;
  type: string | null;
  message: string | null;
  status: string | null;
  created_at: string;
};

function mapPumpRow(p: PumpRow): Pump {
  return {
    id: p.id,
    name: p.name ?? p.id,
    location: p.location ?? "Not available",
    model: p.model ?? "Not available",
    installDate: p.install_date ?? "",
    lastMaintenance: p.last_maintenance ?? "",
    status: "Normal",
    fleetId: p.fleet_id ?? null,
    pumpCode: p.pump_code ?? null,
    type: p.type ?? null,
    ratedPowerKw: p.rated_power_kw ?? null,
    ratedRpm: p.rated_rpm ?? null,
    assetCategory: p.asset_category ?? null,
    assetSubcategory: p.asset_subcategory ?? null,
    machineType: p.machine_type ?? null,
    criticalityBand: p.criticality_band ?? null,
  };
}

function mapAlert(a: AlertRow, pumpId: string, pumpName: string): Alert {
  const rawType = String(a.type ?? "").toLowerCase();
  const t =
    rawType === "vibration" ||
    rawType === "temperature" ||
    rawType === "health" ||
    rawType === "maintenance"
      ? rawType
      : "health";
  const rawSev = String(a.severity ?? "").toLowerCase();
  const sev =
    rawSev === "critical" || rawSev === "high" || rawSev === "medium" || rawSev === "low"
      ? rawSev
      : "low";
  return {
    id: a.id,
    pumpId: a.pump_id ?? pumpId,
    pumpName,
    type: t as Alert["type"],
    severity: sev as Alert["severity"],
    message: a.message ?? "No message",
    timestamp: a.created_at,
    acknowledged: (a.status ?? "").toUpperCase() === "RESOLVED",
  };
}

const PUMP_COLUMNS =
  "id,name,location,model,install_date,last_maintenance,status,fleet_id,module_id,hub_id," +
  "pump_code,type,rated_power_kw,rated_rpm,asset_category,asset_subcategory,machine_type," +
  "criticality_band";

export function PumpDetails() {
  const { tenantName, role } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const pumpId = searchParams.get("id") || "";
  const fleetParam = searchParams.get("fleet") || "";

  const [pumps, setPumps] = useState<Pump[]>([]);
  const [fleets, setFleets] = useState<FleetOption[]>([]);
  const [details, setDetails] = useState<PumpDetailsType | null>(null);
  const [pumpRow, setPumpRow] = useState<PumpRow | null>(null);
  const [pumpAlerts, setPumpAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [linkedModules, setLinkedModules] = useState<ModuleRow[]>([]);
  const [hubName, setHubName] = useState<string | null>(null);

  const [telemetry, setTelemetry] = useState<ModuleTelemetry | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [trend, setTrend] = useState<TelemetryTrendPoint[]>([]);
  const [trendRange, setTrendRange] = useState<TelemetryRangeKey>("24H");
  const [windows, setWindows] = useState<SignalWindowMeta[]>([]);

  const selectedFleetId = useMemo(() => {
    if (fleets.length === 0) return "";
    if (fleetParam && fleets.some((f) => f.id === fleetParam)) return fleetParam;
    const fromPump = pumps.find((p) => p.id === pumpId)?.fleetId;
    if (fromPump && fleets.some((f) => f.id === fromPump)) return fromPump;
    return fleets[0].id;
  }, [fleets, fleetParam, pumps, pumpId]);

  const fleetPumps = useMemo(() => {
    if (fleets.length <= 1) return pumps;
    if (!selectedFleetId) return pumps;
    return pumps.filter((p) => (p.fleetId ?? null) === selectedFleetId);
  }, [pumps, fleets.length, selectedFleetId]);

  const pumpSelectValue = useMemo(() => {
    if (fleetPumps.length === 0) return undefined;
    return fleetPumps.some((p) => p.id === pumpId) ? pumpId : fleetPumps[0].id;
  }, [fleetPumps, pumpId]);

  const moduleId = linkedModules[0]?.id ?? pumpRow?.module_id ?? telemetry?.moduleId ?? null;
  const latestCapture = windows[0] ?? pickDefaultWindow(windows);

  useEffect(() => {
    if (fleetPumps.length === 0 || !pumpId) return;
    if (!fleetPumps.some((p) => p.id === pumpId)) {
      setSearchParams({
        id: fleetPumps[0].id,
        ...(selectedFleetId ? { fleet: selectedFleetId } : {}),
      });
    }
  }, [fleetPumps, pumpId, setSearchParams, selectedFleetId]);

  useEffect(() => {
    const loadPumps = async () => {
      if (!supabase) {
        setError("Supabase is not configured.");
        return;
      }
      let pumpsRes = await applyTenantFilter(
        supabase.from("pumps").select(PUMP_COLUMNS).order("id", { ascending: true })
      );
      if (pumpsRes.error) {
        pumpsRes = await applyTenantFilter(
          supabase.from("pumps").select("*").order("id", { ascending: true })
        );
      }
      const fleetList = await fetchFleetsForTenant();
      if (pumpsRes.error) {
        setError(pumpsRes.error.message);
        return;
      }
      const pumpList = ((pumpsRes.data ?? []) as unknown as PumpRow[]).map(mapPumpRow);
      setPumps(pumpList);
      setFleets(fleetList);
      if (!pumpId && pumpList.length > 0) {
        const fid = pumpList[0].fleetId ?? fleetList[0]?.id ?? "";
        setSearchParams({ id: pumpList[0].id, ...(fid ? { fleet: fid } : {}) });
      }
    };
    void loadPumps();
  }, [pumpId, setSearchParams]);

  useEffect(() => {
    if (!pumpId) return;
    const loadPumpDetails = async () => {
      setLoading(true);
      setDetails(null);
      setError(null);
      setLinkedModules([]);
      setHubName(null);
      if (!supabase) {
        setError("Supabase is not configured.");
        setLoading(false);
        return;
      }
      const client = supabase;
      try {
        let pumpRes = await applyTenantFilter(
          client.from("pumps").select(PUMP_COLUMNS).eq("id", pumpId)
        ).maybeSingle();
        if (pumpRes.error) {
          pumpRes = await applyTenantFilter(
            client.from("pumps").select("*").eq("id", pumpId)
          ).maybeSingle();
        }
        const alertsRes = await applyTenantFilter(
          client.from("alerts").select("id,pump_id,severity,type,message,status,created_at").eq("pump_id", pumpId)
        )
          .order("created_at", { ascending: false })
          .limit(20);

        if (pumpRes.error) {
          setError(pumpRes.error.message);
          return;
        }
        const row = pumpRes.data as PumpRow | null;
        setPumpRow(row);
        const mapped = row ? mapPumpRow(row) : null;
        if (mapped) {
          setDetails({
            ...mapped,
            summary: {
              pumpId,
              healthScore: 0,
              rmsVibration: 0,
              temperature: 0,
              status: mapped.status,
              lastUpdated: new Date().toISOString(),
            },
          });
        }

        const { data: modulesByPump } = await applyTenantFilter(
          client
            .from("modules")
            .select("id,name,hub_id,pump_id,status,battery_level,last_seen,module_code")
            .eq("pump_id", pumpId)
        );
        const modulesList = (modulesByPump ?? []) as ModuleRow[];
        setLinkedModules(modulesList);

        const hubId = row?.hub_id ?? modulesList[0]?.hub_id;
        if (hubId) {
          const h = await applyTenantFilter(
            client.from("hubs").select("id,name,hub_code").eq("id", hubId)
          ).maybeSingle();
          const hd = h.data as { name?: string; hub_code?: string } | null;
          setHubName(hd?.name ?? hd?.hub_code ?? null);
        }

        if (alertsRes.error) setError(alertsRes.error.message);
        setPumpAlerts(
          ((alertsRes.data ?? []) as AlertRow[]).map((a) =>
            mapAlert(a, pumpId, mapped?.name ?? pumpId)
          )
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load asset details.");
        setDetails(null);
      } finally {
        setLoading(false);
      }
    };
    void loadPumpDetails();
  }, [pumpId]);

  useEffect(() => {
    if (!pumpId) return;
    let cancelled = false;
    const scope = { pumpId, moduleId: moduleId ?? undefined };
    void (async () => {
      const [latest, hist] = await Promise.all([
        getLatestModuleTelemetry(scope),
        getModuleTelemetryHistory(scope, trendRange),
      ]);
      if (cancelled) return;
      setTelemetryError(latest.error ?? hist.error);
      setTelemetry(latest.data);
      setTrend(hist.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [pumpId, moduleId, trendRange]);

  useEffect(() => {
    if (!pumpId) return;
    let cancelled = false;
    void listSignalWindows({ pumpId, moduleId: moduleId ?? undefined }).then(({ data, error: listErr }) => {
      if (cancelled) return;
      if (listErr) setError(listErr);
      setWindows(data);
    });
    return () => {
      cancelled = true;
    };
  }, [pumpId, moduleId]);

  useEffect(() => {
    if (!pumpId || !supabase) return;
    const client = supabase;
    const channel = client
      .channel(`pump-details-live:${pumpId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "module_telemetry", filter: `pump_id=eq.${pumpId}` },
        (payload) => {
          const row = mapModuleTelemetryRow(payload.new as Record<string, unknown>);
          setTelemetry(row);
          const windowMs = telemetryRangeMs(trendRange);
          const cutoff = windowMs == null ? 0 : Date.now() - windowMs;
          const t = new Date(row.capturedAt).getTime();
          if (Number.isFinite(t) && t >= cutoff) {
            setTrend((prev) =>
              [
                ...prev,
                {
                  capturedAt: row.capturedAt,
                  rmsG: row.vibrationRmsG,
                  peakG: row.peakG,
                  sequenceNo: row.sequenceNo,
                  sensorStatus: row.sensorStatus,
                  valid: isValidVibrationSummary(row.vibrationRmsG, row.peakG, row.sensorStatus),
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

  const handleFleetChange = (fid: string) => {
    const inFleet = pumps.filter((p) => (p.fleetId ?? null) === fid);
    const nextId = inFleet.some((p) => p.id === pumpId) ? pumpId : inFleet[0]?.id ?? pumpId;
    setSearchParams({ id: nextId, fleet: fid });
  };

  const handlePumpChange = (newPumpId: string) => {
    setSearchParams({
      id: newPumpId,
      ...(selectedFleetId ? { fleet: selectedFleetId } : {}),
    });
  };

  const groupName = fleets.find((f) => f.id === (details?.fleetId ?? selectedFleetId))?.name;
  const specKnown = Boolean(
    details &&
      (details.ratedPowerKw != null ||
        details.ratedRpm != null ||
        details.assetCategory ||
        details.machineType)
  );

  if (loading) {
    return (
      <div className="min-h-screen">
        <Header title="Asset Details" subtitle="Loading..." />
        <div className="p-6 space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-48" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Header title="Asset Details" subtitle="What is happening to this equipment" />

      <div className="p-6 space-y-5">
        {error && (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
        {telemetryError && (
          <p className="text-xs text-muted-foreground" role="status">
            Live telemetry: {telemetryError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/overview")} className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            Overview
          </Button>
          {fleets.length > 1 && selectedFleetId ? (
            <FleetSelector
              fleets={fleets}
              selectedFleetId={selectedFleetId}
              onFleetChange={handleFleetChange}
            />
          ) : null}
          {fleetPumps.length > 1 && pumpSelectValue ? (
            <Select value={pumpSelectValue} onValueChange={handlePumpChange}>
              <SelectTrigger className="w-[280px]">
                <SelectValue placeholder="Select an asset" />
              </SelectTrigger>
              <SelectContent>
                {fleetPumps.map((pump) => (
                  <SelectItem key={pump.id} value={pump.id}>
                    {pump.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>

        {!details ? (
          <Card>
            <CardContent className="py-8 text-sm text-muted-foreground">
              {error ? error : "Could not load this asset."}
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-lg">{details.name}</CardTitle>
                <CardDescription>
                  {tenantName} · {groupName ?? LABELS.assetGroup} ·{" "}
                  {displayAssetCategory(details.assetCategory ?? details.machineType)}
                  {details.pumpCode ? ` · ${details.pumpCode}` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2 text-sm">
                <Badge variant="secondary">
                  {mechanicalConditionLabel(mechanicalConditionForPilot(trend.filter((t) => t.valid).length))}
                </Badge>
                <Badge variant="outline">Operating state: Unknown</Badge>
              </CardContent>
            </Card>

            <LiveConditionKpis
              telemetry={telemetry}
              rawQuality={latestCapture?.recordQuality ?? null}
              location={details.location}
              model={details.model}
              pumpName={details.name}
              pumpCode={details.pumpCode}
              tenantName={tenantName}
            />

            <TelemetryTrendChart
              data={trend}
              range={trendRange}
              onRangeChange={setTrendRange}
              emptyMessage={
                telemetryError
                  ? telemetryError
                  : "No valid module_telemetry in this range for this asset."
              }
            />

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Condition observations</CardTitle>
                <CardDescription>
                  Deterministic rules from authorized measurements. Not validated AI fault detection.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {engineeringObservations({
                  telemetry,
                  freshness: freshnessFromReceivedAt(telemetry?.capturedAt),
                  history: trend,
                  lastRaw: latestCapture ?? null,
                  validCount: trend.filter((t) => t.valid).length,
                }).map((o) => (
                  <p key={o.id} className="text-sm rounded-md border px-3 py-2">
                    {o.text}
                  </p>
                ))}
                <p className="text-xs text-muted-foreground">
                  Confirm rated speed, actual RPM, VFD settings and reported operating noise before
                  interpreting vibration changes. Equipment operating state is not verified.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Latest diagnostic capture</CardTitle>
                <CardDescription>
                  Metadata only — time waveform and FFT are on Deep Analysis. RAW JSON is not
                  downloaded here.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-4 text-sm">
                {latestCapture ? (
                  <>
                    <span>Seq {latestCapture.sequenceNo ?? "Not available"}</span>
                    <span>
                      Received {formatDubaiDateTime(latestCapture.capturedAt)} (cloud receipt)
                    </span>
                    <span>Fs {latestCapture.sampleRateHz ?? "—"} Hz</span>
                    <span>N {latestCapture.sampleCount ?? "—"}</span>
                    <span>
                      {latestCapture.burstMs != null
                        ? `${latestCapture.burstMs} ms`
                        : "Duration not available"}
                    </span>
                    <span>
                      {completenessLabel(
                        completenessFromCapture({
                          quality: latestCapture.recordQuality,
                          received: latestCapture.receivedChunks,
                          expected: latestCapture.expectedChunks,
                        })
                      )}{" "}
                      ({latestCapture.receivedChunks ?? "—"}/{latestCapture.expectedChunks ?? "—"})
                    </span>
                    <Button
                      size="sm"
                      onClick={() =>
                        navigate(`/analytics?pump_id=${encodeURIComponent(pumpId)}`)
                      }
                    >
                      Open Deep Analysis
                    </Button>
                  </>
                ) : (
                  <p className="text-muted-foreground">No diagnostic captures for this asset.</p>
                )}
              </CardContent>
            </Card>

            <CollapsibleSection
              title={LABELS.assetSpecifications}
              description="Commissioning fields from pumps — unknown values are not assumed"
            >
              {specKnown ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
                  <Spec label="Manufacturer" value={displayOrNA((pumpRow as PumpRow | null)?.manufacturer)} />
                  <Spec label="Model" value={displayOrNA(details.model)} />
                  <Spec label="Category" value={displayAssetCategory(details.assetCategory)} />
                  <Spec label="Equipment type" value={displayOrNA(details.machineType ?? details.type)} />
                  <Spec
                    label="Rated power"
                    value={details.ratedPowerKw != null ? `${fmtDecimal2(details.ratedPowerKw)} kW` : "Not available"}
                  />
                  <Spec
                    label="Rated RPM"
                    value={details.ratedRpm != null ? fmtWhole(details.ratedRpm) : "Not available"}
                  />
                  <Spec label="Location" value={displayOrNA(details.location)} />
                  <Spec
                    label="Install date"
                    value={details.installDate ? formatDate(details.installDate) : "Not available"}
                  />
                  <Spec
                    label="Last maintenance"
                    value={details.lastMaintenance ? formatDate(details.lastMaintenance) : "Not available"}
                  />
                  <Spec label="Criticality" value={displayOrNA(details.criticalityBand)} />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Commissioning information pending.</p>
              )}
            </CollapsibleSection>

            <CollapsibleSection
              title="Sensor and gateway"
              description="Authorized identifiers only — MAC addresses are not shown"
            >
              <HardwareStatus
                telemetry={telemetry}
                module={linkedModules[0] ?? null}
                lastRaw={latestCapture ?? null}
              />
              <p className="text-xs text-muted-foreground mt-2">
                {LABELS.gateway}: {displayOrNA(hubName ?? telemetry?.hubRef)}
              </p>
            </CollapsibleSection>

            <CollapsibleSection title="Events" description="Stored alert records for this asset">
              {pumpAlerts.length === 0 ? (
                <p className="text-sm text-muted-foreground">No recorded alerts for this asset.</p>
              ) : (
                <div className="space-y-2">
                  {pumpAlerts.map((alert) => (
                    <div key={alert.id} className="flex justify-between gap-3 rounded-md border p-3 text-sm">
                      <div>
                        <p className="font-medium">{alert.message}</p>
                        <p className="text-xs text-muted-foreground">{formatDateTime(alert.timestamp)}</p>
                      </div>
                      <span className="text-xs uppercase">{alert.severity}</span>
                    </div>
                  ))}
                </div>
              )}
            </CollapsibleSection>

            <CollapsibleSection
              title="Maintenance history"
              description="Shown only when authorized records exist"
            >
              <p className="text-sm text-muted-foreground">
                Maintenance task history is not loaded on this page. Client access may be restricted
                by RLS. No additional grants are requested.
              </p>
            </CollapsibleSection>

            {role === "admin" ? <PumpForm key={pumpId} defaultPumpId={pumpId} /> : null}
          </>
        )}
      </div>
    </div>
  );
}

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}
