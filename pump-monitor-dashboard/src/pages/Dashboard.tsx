import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "../components/layout/Header";
import { RecentAlerts } from "../components/dashboard/RecentAlerts";
import { FleetSelector } from "../components/dashboard/FleetSelector";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Badge } from "../components/ui/badge";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter } from "../lib/tenant";
import { ALERT_LIST_COLUMNS, PUMP_LIST_COLUMNS } from "../lib/supabaseColumns";
import { fetchFleetsForTenant, type FleetOption } from "../services/supabase/fleets";
import { getLatestTelemetryForPumps } from "../services/supabase/moduleTelemetry";
import type { ModuleTelemetry } from "../types/telemetry";
import {
  freshnessBadgeVariant,
  freshnessFromReceivedAt,
  freshnessLabel,
  formatRelativeAge,
} from "../lib/telemetryStatus";
import { fmtDecimal2, fmtWhole } from "../lib/formatDisplay";
import type { Pump, Alert } from "../types";
import { useAuth } from "../context/AuthContext";
import { engineeringObservations } from "../lib/engineeringObservations";
import { isValidVibrationSummary } from "../utils/signalProcessing";
import { LABELS, displayAssetCategory } from "../lib/domainLabels";
import {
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
  fleet_id?: string | null;
  pump_code?: string | null;
  asset_category?: string | null;
  machine_type?: string | null;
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
    assetCategory: p.asset_category ?? p.machine_type ?? null,
  };
}

function mapAlerts(rows: AlertRow[], pumps: Pump[]): Alert[] {
  const pumpName = (pid: string) => pumps.find((p) => p.id === pid)?.name ?? "—";
  return rows.map((a) => {
    const pid = a.pump_id ?? "";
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
      pumpId: pid,
      pumpName: pumpName(pid),
      type: t as Alert["type"],
      severity: sev as Alert["severity"],
      message: a.message ?? "—",
      timestamp: a.created_at,
      acknowledged: (a.status ?? "").toUpperCase() === "RESOLVED",
    };
  });
}

export function Dashboard() {
  const navigate = useNavigate();
  const { tenantName } = useAuth();
  const [pumps, setPumps] = useState<Pump[]>([]);
  const [fleets, setFleets] = useState<FleetOption[]>([]);
  const [selectedFleetId, setSelectedFleetId] = useState("");
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [openAlertCount, setOpenAlertCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [refreshAt, setRefreshAt] = useState<string | null>(null);
  const [liveByPump, setLiveByPump] = useState<Map<string, ModuleTelemetry>>(new Map());

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      if (!supabase) {
        if (isMounted) {
          setDataError("Supabase is not configured.");
          setLoading(false);
        }
        return;
      }
      let pumpsRes = await applyTenantFilter(
        supabase.from("pumps").select(PUMP_LIST_COLUMNS).order("id", { ascending: true })
      );
      if (pumpsRes.error) {
        pumpsRes = await applyTenantFilter(
          supabase.from("pumps").select("*").order("id", { ascending: true })
        );
      }
      const [fleetList] = await Promise.all([fetchFleetsForTenant()]);
      if (!isMounted) return;
      if (pumpsRes.error) {
        setDataError(pumpsRes.error.message);
        setPumps([]);
        setLoading(false);
        return;
      }
      setPumps(((pumpsRes.data ?? []) as unknown as PumpRow[]).map(mapPumpRow));
      setFleets(fleetList);
      if (fleetList.length === 1) setSelectedFleetId(fleetList[0].id);
      else if (fleetList.length > 0 && selectedFleetId === "") setSelectedFleetId(fleetList[0].id);
      setDataError(null);
      setLoading(false);
      setRefreshAt(new Date().toISOString());
    };
    void load();
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fleetPumps = useMemo(() => {
    if (fleets.length <= 1) return pumps;
    if (!selectedFleetId) return pumps;
    return pumps.filter((p) => (p.fleetId ?? null) === selectedFleetId);
  }, [pumps, fleets.length, selectedFleetId]);

  const singleAsset = fleetPumps.length === 1 ? fleetPumps[0] : null;

  useEffect(() => {
    const ids = fleetPumps.map((p) => p.id);
    if (ids.length === 0) {
      setLiveByPump(new Map());
      return;
    }
    let cancelled = false;
    void getLatestTelemetryForPumps(ids).then(({ data }) => {
      if (!cancelled) setLiveByPump(data);
    });
    return () => {
      cancelled = true;
    };
  }, [fleetPumps]);

  useEffect(() => {
    const loadAlerts = async () => {
      if (!supabase) {
        setAlerts([]);
        return;
      }
      const pumpIds = fleetPumps.map((p) => p.id);
      if (pumpIds.length === 0) {
        setAlerts([]);
        setOpenAlertCount(0);
        return;
      }
      const { data, error } = await applyTenantFilter(
        supabase
          .from("alerts")
          .select(ALERT_LIST_COLUMNS)
          .in("pump_id", pumpIds)
          .order("created_at", { ascending: false })
          .limit(8)
      );
      if (error) {
        setDataError(error.message);
        setAlerts([]);
        return;
      }
      const mapped = mapAlerts((data ?? []) as AlertRow[], pumps);
      setAlerts([...new Map(mapped.map((a) => [a.id, a])).values()].slice(0, 5));
      setOpenAlertCount(mapped.filter((a) => !a.acknowledged).length);
    };
    void loadAlerts();
  }, [fleetPumps, pumps]);

  const live = singleAsset ? liveByPump.get(singleAsset.id) ?? null : null;
  const freshness = freshnessFromReceivedAt(live?.capturedAt);
  const recentCount = [...liveByPump.values()].filter(
    (t) => freshnessFromReceivedAt(t.capturedAt) === "RECENTLY_REPORTING"
  ).length;
  const observations = singleAsset
    ? engineeringObservations({
        telemetry: live,
        freshness,
        history: [],
        lastRaw: null,
        validCount: 0,
      })
    : [];

  const fleetName =
    fleets.find((f) => f.id === selectedFleetId)?.name ??
    (fleets.length === 1 ? fleets[0].name : null);

  return (
    <div className="min-h-screen">
      <Header
        title="Overview"
        subtitle="What needs attention — authorized measurements only"
      />

      <div className="p-6 space-y-5">
        {dataError && (
          <p className="text-xs text-destructive" role="alert">
            {dataError}
          </p>
        )}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
              {LABELS.organization}
            </p>
            <h2 className="text-lg font-semibold break-words">
              {tenantName?.trim() || "Authorized organization"}
            </h2>
            {fleetName ? (
              <p className="text-sm text-muted-foreground">
                {LABELS.assetGroup}: {fleetName}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {fleets.length > 1 ? (
              <FleetSelector
                fleets={fleets}
                selectedFleetId={selectedFleetId || fleets[0].id}
                onFleetChange={setSelectedFleetId}
                disabled={loading}
              />
            ) : null}
            <p className="text-[11px] text-muted-foreground">
              Dashboard refresh (Asia/Dubai): {formatDubaiDateTime(refreshAt)}
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi title="Monitored assets" value={String(fleetPumps.length)} />
          <Kpi title="Recent measurements" value={String(recentCount)} hint="≤10 min received" />
          <Kpi title="Open recorded alerts" value={String(openAlertCount)} />
          <Kpi
            title="Baseline / not assessed"
            value={String(fleetPumps.length)}
            hint="Mechanical condition not validated"
          />
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Asset condition summary</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading assets…</p>
            ) : fleetPumps.length === 0 ? (
              <p className="text-sm text-muted-foreground">No authorized assets in this group.</p>
            ) : (
              <div className="space-y-2">
                {fleetPumps.map((pump) => {
                  const row = liveByPump.get(pump.id);
                  const f = freshnessFromReceivedAt(row?.capturedAt);
                  const vibOk = isValidVibrationSummary(
                    row?.vibrationRmsG,
                    row?.peakG,
                    row?.sensorStatus
                  );
                  const cond = mechanicalConditionForPilot(0);
                  return (
                    <div
                      key={pump.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate">{pump.name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {displayAssetCategory(pump.assetCategory)} ·{" "}
                          {fleets.find((fl) => fl.id === pump.fleetId)?.name ?? LABELS.assetGroup}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <span>{mechanicalConditionLabel(cond)}</span>
                        <Badge variant={freshnessBadgeVariant(f)}>{freshnessLabel(f)}</Badge>
                        <span>
                          RMS{" "}
                          {vibOk && row?.vibrationRmsG != null
                            ? `${fmtDecimal2(row.vibrationRmsG)} g`
                            : "Not available"}
                        </span>
                        <span>
                          Peak{" "}
                          {vibOk && row?.peakG != null
                            ? `${fmtDecimal2(row.peakG)} g`
                            : "Not available"}
                        </span>
                        <span>
                          Battery{" "}
                          {row?.batteryPct != null && row.batteryValid !== false
                            ? `${fmtWhole(row.batteryPct)}%`
                            : "Not available"}
                        </span>
                        <span>
                          RF{" "}
                          {row?.rfRssiDbm != null ? `${fmtWhole(row.rfRssiDbm)} dBm` : "Not available"}
                        </span>
                        <span className="text-muted-foreground">
                          {row?.capturedAt
                            ? `${formatDubaiDateTime(row.capturedAt)} (${formatRelativeAge(row.capturedAt)})`
                            : "No measurements"}
                        </span>
                        <Button size="sm" onClick={() => navigate(`/pumps?id=${pump.id}`)}>
                          View Asset Details
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Operational attention</CardTitle>
              <p className="text-[11px] text-muted-foreground">
                Rule-based observations from authorized data — distinct from stored alerts. Not a
                confirmed mechanical fault.
              </p>
            </CardHeader>
            <CardContent className="space-y-2">
              {singleAsset ? (
                observations.map((o) => (
                  <p key={o.id} className="text-sm rounded-md border px-3 py-2">
                    {o.text}
                  </p>
                ))
              ) : recentCount < fleetPumps.length ? (
                <p className="text-sm rounded-md border px-3 py-2">
                  One or more assets have no recent measurements. Historical last-valid values are
                  retained.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No additional operational observations. Mechanical condition remains baseline
                  learning.
                </p>
              )}
              {singleAsset ? (
                <div className="flex gap-2 pt-1">
                  <Button size="sm" onClick={() => navigate(`/pumps?id=${singleAsset.id}`)}>
                    Asset Details
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      navigate(`/analytics?pump_id=${encodeURIComponent(singleAsset.id)}`)
                    }
                  >
                    Deep Analysis
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
          <div className="space-y-2">
            <RecentAlerts alerts={alerts} />
            {alerts.length === 0 ? (
              <p className="text-xs text-muted-foreground px-1">
                No recorded alerts. Automated fault alerting is not commissioned for this pilot.
              </p>
            ) : null}
            <Button variant="link" className="px-1 h-auto" onClick={() => navigate("/alerts")}>
              Open Alerts & Events
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Kpi({ title, value, hint }: { title: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{title}</p>
        <p className="text-2xl font-semibold mt-1">{value}</p>
        {hint ? <p className="text-[10px] text-muted-foreground mt-1">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}
