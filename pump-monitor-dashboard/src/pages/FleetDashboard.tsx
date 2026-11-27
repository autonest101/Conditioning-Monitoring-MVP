import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "../components/layout/Header";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Badge } from "../components/ui/badge";
import { Skeleton } from "../components/ui/skeleton";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter } from "../lib/tenant";
import { Gauge, Activity, Thermometer, Clock, Bell, Cpu, Router } from "lucide-react";

type PumpDbRow = {
  id: string;
  name: string | null;
  module_id?: string | null;
  hub_id?: string | null;
};

type PumpReadingRow = {
  pump_id: string;
  rms: number | null;
  temperature: number | null;
  created_at: string;
};

type PumpFeatureRow = {
  pump_id: string;
  anomaly_score: number | null;
  created_at: string;
};

type PumpInsightRow = {
  pump_id: string;
  severity: string | null;
  generated_at: string;
};

type AlertRow = {
  id: string;
  pump_id: string | null;
  status: string | null;
};

type ModuleRow = {
  id: string;
  name: string | null;
  status?: string | null;
  battery_level: number | null;
  last_seen: string | null;
  pump_id?: string | null;
  hub_id?: string | null;
};

type HubRow = {
  id: string;
  name: string | null;
  status: string | null;
  last_seen?: string | null;
};

type FleetPump = {
  pumpId: string;
  pumpName: string;
  anomalyScore: number;
  status: "Healthy" | "Warning" | "Critical";
  rms: number;
  temperature: number;
  lastUpdated: string;
  moduleName: string;
  moduleStatus: string;
  moduleBattery: number | null;
  moduleLastSeen: string | null;
  hubName: string;
  hubStatus: string;
};

// We keep a cap to bound reads; selections are already narrow to keep payload small.
const MAX_ROWS = 600;

export function FleetDashboard() {
  const [fleetRows, setFleetRows] = useState<FleetPump[]>([]);
  const [openAlertsCount, setOpenAlertsCount] = useState(0);
  const [latestRiskScore, setLatestRiskScore] = useState<number | null>(null);
  const [latestRiskTrend, setLatestRiskTrend] = useState<string>("stable");
  const [deviceHealth, setDeviceHealth] = useState({
    modulesOnline: 0,
    modulesTotal: 0,
    hubsOnline: 0,
    hubsTotal: 0,
  });
  const [severityCounts, setSeverityCounts] = useState({
    healthy: 0,
    warning: 0,
    critical: 0,
  });
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const statusFromInsightSeverity = (
    severity: string | null | undefined
  ): FleetPump["status"] => {
    const u = (severity ?? "NORMAL").toUpperCase();
    if (u === "CRITICAL") return "Critical";
    if (u === "WARNING") return "Warning";
    return "Healthy";
  };

  const isOnline = (lastSeen: string | null | undefined): boolean => {
    if (!lastSeen) return false;
    return Date.now() - new Date(lastSeen).getTime() < 5 * 60 * 1000;
  };

  const buildFleetRows = (
    pumps: PumpDbRow[],
    readings: PumpReadingRow[],
    features: PumpFeatureRow[],
    modules: ModuleRow[],
    hubs: HubRow[],
    insightSeverityByPump: Map<string, string | null>
  ): FleetPump[] => {
    const latestReadingByPump = new Map<string, PumpReadingRow>();
    readings.forEach((row) => {
      if (!latestReadingByPump.has(row.pump_id)) {
        latestReadingByPump.set(row.pump_id, row);
      }
    });

    const latestFeatureByPump = new Map<string, PumpFeatureRow>();
    features.forEach((row) => {
      if (!latestFeatureByPump.has(row.pump_id)) {
        latestFeatureByPump.set(row.pump_id, row);
      }
    });

    const moduleById = new Map(modules.map((m) => [m.id, m] as const));
    const hubById = new Map(hubs.map((h) => [h.id, h] as const));

    return pumps.map((p) => {
      const reading = latestReadingByPump.get(p.id);
      const feature = latestFeatureByPump.get(p.id);

      let module: ModuleRow | undefined;
      if (p.module_id) module = moduleById.get(p.module_id);
      if (!module)
        module = modules.find(
          (m) =>
            m.pump_id != null && String(m.pump_id) === String(p.id)
        );

      let hub: HubRow | undefined;
      if (p.hub_id) hub = hubById.get(p.hub_id);
      if (!hub && module?.hub_id) hub = hubById.get(module.hub_id);

      const anomalyScore = Number(feature?.anomaly_score ?? 0);
      const insightSev = insightSeverityByPump.get(p.id) ?? null;

      return {
        pumpId: p.id,
        pumpName: p.name ?? p.id,
        anomalyScore,
        status: statusFromInsightSeverity(insightSev),
        rms: Number(reading?.rms ?? 0),
        temperature: Number(reading?.temperature ?? 0),
        lastUpdated: reading?.created_at ?? "",
        moduleName: module?.name ?? module?.id ?? "—",
        moduleStatus: (module?.status ?? "offline").toLowerCase(),
        moduleBattery: module?.battery_level ?? null,
        moduleLastSeen: module?.last_seen ?? null,
        hubName: hub?.name ?? hub?.id ?? "—",
        hubStatus: (hub?.status ?? "offline").toLowerCase(),
      };
    });
  };

  useEffect(() => {
    let isMounted = true;
    if (!supabase) {
      setError("Supabase not configured. Fleet dashboard unavailable.");
      setLoading(false);
      return () => {
        isMounted = false;
      };
    }

    const client = supabase;

    const fetchAll = async () => {
      setLoading(true);
      setError(null);

      const openAlertsQuery = () =>
        applyTenantFilter(
          client
            .from("alerts")
            .select("id,pump_id,status")
            .eq("status", "OPEN")
        );

      const latestFeaturesQuery = (pumpIds: string[]) => {
        let q = applyTenantFilter(
          client
            .from("pump_features")
            .select("pump_id,anomaly_score,created_at")
            .order("created_at", { ascending: false })
            .limit(MAX_ROWS)
        );
        if (pumpIds.length > 0) q = q.in("pump_id", pumpIds);
        return q;
      };
      const latestInsightsQuery = (pumpIds: string[]) => {
        let q = applyTenantFilter(
          client
            .from("pump_insights")
            .select("pump_id,severity,generated_at")
            .order("generated_at", { ascending: false })
            .limit(MAX_ROWS)
        );
        if (pumpIds.length > 0) q = q.in("pump_id", pumpIds);
        return q;
      };
      const latestRiskQuery = () =>
        applyTenantFilter(
          client
            .from("fleet_risk_snapshots")
            .select("risk_score,trend,created_at")
            .order("created_at", { ascending: false })
            .limit(1)
        ).maybeSingle();

      const pumpsQuery = applyTenantFilter(
        client.from("pumps").select("id,name,module_id,hub_id")
      );
      const pumpsRes = await pumpsQuery;

      if (!isMounted) return;

      if (pumpsRes.error) {
        setError(pumpsRes.error.message);
        setFleetRows([]);
        setOpenAlertsCount(0);
        setLoading(false);
        return;
      }

      const pumps = (pumpsRes.data ?? []) as PumpDbRow[];
      const pumpIds = pumps.map((p) => p.id);

      const readingsQuery =
        pumpIds.length === 0
          ? Promise.resolve({ data: [], error: null as null })
          : applyTenantFilter(
              client
                .from("pump_readings")
                .select("pump_id,rms,temperature,created_at")
                .in("pump_id", pumpIds)
                .order("created_at", { ascending: false })
                .limit(MAX_ROWS)
            );

      const [readingsRes, featuresRes, insightsRes, alertsRes, modulesRes, hubsRes, riskRes] =
        await Promise.all([
          readingsQuery,
          pumpIds.length === 0
            ? Promise.resolve({ data: [] as unknown[], error: null as null })
            : latestFeaturesQuery(pumpIds),
          pumpIds.length === 0
            ? Promise.resolve({ data: [] as unknown[], error: null as null })
            : latestInsightsQuery(pumpIds),
          openAlertsQuery(),
          applyTenantFilter(
            client
              .from("modules")
              .select("id,name,status,battery_level,last_seen,pump_id,hub_id")
          ),
          applyTenantFilter(
            client.from("hubs").select("id,name,status,last_seen")
          ),
          latestRiskQuery(),
        ]);

      if (!isMounted) return;

      const firstError =
        readingsRes.error ??
        featuresRes.error ??
        insightsRes.error ??
        alertsRes.error ??
        modulesRes.error ??
        hubsRes.error ??
        riskRes.error;

      if (firstError) {
        setError(firstError.message);
        setFleetRows([]);
        setOpenAlertsCount(0);
        setLoading(false);
        return;
      }

      const readings = (readingsRes.data ?? []) as PumpReadingRow[];
      const features = (featuresRes.data ?? []) as PumpFeatureRow[];
      const alerts = (alertsRes.data ?? []) as AlertRow[];
      const modules = (modulesRes.data ?? []) as ModuleRow[];
      const hubs = (hubsRes.data ?? []) as HubRow[];
      const insights = (insightsRes.data ?? []) as PumpInsightRow[];

      const insightSeverityByPump = new Map<string, string | null>();
      insights.forEach((row) => {
        if (!insightSeverityByPump.has(row.pump_id)) {
          insightSeverityByPump.set(row.pump_id, row.severity);
        }
      });
      setFleetRows(
        buildFleetRows(
          pumps,
          readings,
          features,
          modules,
          hubs,
          insightSeverityByPump
        )
      );
      setOpenAlertsCount(alerts.length);
      setDeviceHealth({
        modulesOnline: modules.filter((m) => isOnline(m.last_seen)).length,
        modulesTotal: modules.length,
        hubsOnline: hubs.filter((h) => isOnline(h.last_seen)).length,
        hubsTotal: hubs.length,
      });
      let healthy = 0;
      let warning = 0;
      let critical = 0;
      for (const p of pumps) {
        const sev = (insightSeverityByPump.get(p.id) ?? "NORMAL").toUpperCase();
        if (sev === "CRITICAL") critical += 1;
        else if (sev === "WARNING") warning += 1;
        else healthy += 1;
      }
      setSeverityCounts({ healthy, warning, critical });
      {
        const rr = riskRes.data as Record<string, unknown> | null;
        setLatestRiskScore(
          Number(rr?.risk_score ?? rr?.["fleet_risk_score"] ?? 0)
        );
        const rawTrend = rr?.trend ?? rr?.["risk_trend"];
        const v = String(rawTrend ?? "stable").toLowerCase();
        const normalized =
          v === "improving" || v === "stable" || v === "worsening"
            ? v
            : v === "up" || v === "rising"
              ? "worsening"
              : v === "down" || v === "falling"
                ? "improving"
                : "stable";
        setLatestRiskTrend(normalized);
      }
      setLoading(false);
    };

    fetchAll();

    const channel = client
      .channel("fleet:pump_readings")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "pump_readings" },
        (payload) => {
          if (!isMounted) return;
          const row = payload.new as PumpReadingRow;
          if (!row.pump_id) return;
          setFleetRows((prev) => {
            if (!prev.some((p) => p.pumpId === row.pump_id)) return prev;
            return prev.map((pump) =>
              pump.pumpId === row.pump_id
                ? {
                    ...pump,
                    rms: Number(row.rms ?? 0),
                    temperature: Number(row.temperature ?? 0),
                    lastUpdated: row.created_at,
                  }
                : pump
            );
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "pump_features",
        },
        () => setRefreshTick((v) => v + 1)
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "pump_insights",
        },
        () => setRefreshTick((v) => v + 1)
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "alerts",
        },
        () => setRefreshTick((v) => v + 1)
      )
      .subscribe((status) => {
        if (!isMounted) return;
        if (status === "CHANNEL_ERROR") {
          setError("Realtime subscription error on pump_readings.");
        }
      });

    return () => {
      isMounted = false;
      client.removeChannel(channel);
    };
  }, [refreshTick]);

  const totals = useMemo(() => {
    const total = fleetRows.length;
    const healthy = severityCounts.healthy;
    const warning = severityCounts.warning;
    const critical = severityCounts.critical;
    return { total, healthy, warning, critical };
  }, [fleetRows, severityCounts]);

  const statusBadgeVariant = (status: FleetPump["status"]) => {
    if (status === "Healthy") return "success" as const;
    if (status === "Warning") return "warning" as const;
    return "destructive" as const;
  };

  const handleRowClick = (pumpId: string) => {
    const params = new URLSearchParams({ id: pumpId });
    navigate(`/pumps?${params.toString()}`);
  };

  return (
    <div className="min-h-screen">
      <Header title="Fleet Dashboard" subtitle="Live fleet status and hardware health" />

      <div className="p-6 space-y-6">
        <div className="grid gap-4 md:grid-cols-5">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Total Pumps</p>
                  <p className="text-3xl font-bold">{totals.total}</p>
                </div>
                <div className="rounded-lg bg-primary/10 p-3">
                  <Gauge className="h-5 w-5 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Healthy</p>
                  <p className="text-3xl font-bold text-emerald-400">{totals.healthy}</p>
                </div>
                <div className="rounded-lg bg-emerald-500/10 p-3">
                  <Activity className="h-5 w-5 text-emerald-400" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Warning</p>
                  <p className="text-3xl font-bold text-amber-400">{totals.warning}</p>
                </div>
                <div className="rounded-lg bg-amber-500/10 p-3">
                  <Activity className="h-5 w-5 text-amber-400" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Critical</p>
                  <p className="text-3xl font-bold text-red-400">{totals.critical}</p>
                </div>
                <div className="rounded-lg bg-red-500/10 p-3">
                  <Thermometer className="h-5 w-5 text-red-400" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Open Alerts</p>
                  <p className="text-3xl font-bold text-warning">{openAlertsCount}</p>
                </div>
                <div className="rounded-lg bg-warning/10 p-3">
                  <Bell className="h-5 w-5 text-warning" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Fleet Risk Radar</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <p className="text-2xl font-bold">{Math.round(latestRiskScore ?? 0)}</p>
              <p className="text-xs text-muted-foreground uppercase">Trend: {latestRiskTrend}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Modules Health</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <p className="text-2xl font-bold">
                {deviceHealth.modulesOnline}/{deviceHealth.modulesTotal}
              </p>
              <p className="text-xs text-muted-foreground">online (last seen &lt; 5 min)</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Hubs Health</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <p className="text-2xl font-bold">
                {deviceHealth.hubsOnline}/{deviceHealth.hubsTotal}
              </p>
              <p className="text-xs text-muted-foreground">online (last seen &lt; 5 min)</p>
            </CardContent>
          </Card>
        </div>

        <Card className="glass">
          <CardHeader>
            <CardTitle className="text-lg">Fleet Pumps</CardTitle>
          </CardHeader>
          <CardContent>
            {error && (
              <p className="text-sm text-destructive mb-4" role="alert">
                {error}
              </p>
            )}

            {loading ? (
              <div className="space-y-3">
                {[...Array(8)].map((_, i) => (
                  <Skeleton key={i} className="h-12" />
                ))}
              </div>
            ) : fleetRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No fleet data found.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-4 py-2 text-left">Pump Name</th>
                      <th className="px-4 py-2 text-left">Status</th>
                      <th className="px-4 py-2 text-left">RMS</th>
                      <th className="px-4 py-2 text-left">Temperature</th>
                      <th className="px-4 py-2 text-left">Last Updated</th>
                      <th className="px-4 py-2 text-left">Module (status + battery + last_seen)</th>
                      <th className="px-4 py-2 text-left">Hub (online/offline)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fleetRows
                      .slice()
                      .sort((a, b) => a.pumpName.localeCompare(b.pumpName))
                      .map((pump) => (
                        <tr
                          key={pump.pumpId}
                          className="border-t cursor-pointer hover:bg-accent/40 transition-colors"
                          onClick={() => handleRowClick(pump.pumpId)}
                        >
                          <td className="px-4 py-2">
                            <span className="font-medium">{pump.pumpName}</span>
                          </td>
                          <td className="px-4 py-2">
                            <Badge variant={statusBadgeVariant(pump.status)}>{pump.status}</Badge>
                          </td>
                          <td className="px-4 py-2">{pump.rms.toFixed(2)} mm/s</td>
                          <td className="px-4 py-2">{pump.temperature.toFixed(1)}°C</td>
                          <td className="px-4 py-2 whitespace-nowrap text-xs text-muted-foreground">
                            <div className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {pump.lastUpdated
                                ? new Date(pump.lastUpdated).toLocaleString()
                                : "—"}
                            </div>
                          </td>
                          <td className="px-4 py-2">
                            <div className="flex items-center gap-2 text-xs">
                              <Cpu className="h-3 w-3 text-primary" />
                              <span>{pump.moduleName}</span>
                              <Badge
                                variant={pump.moduleStatus === "online" ? "success" : "secondary"}
                                className="uppercase"
                              >
                                {pump.moduleStatus === "online" ? "online" : "offline"}
                              </Badge>
                              <span className="text-muted-foreground">
                                {pump.moduleBattery != null
                                  ? `${pump.moduleBattery}%`
                                  : "battery N/A"}
                              </span>
                              <span className="text-muted-foreground">
                                {pump.moduleLastSeen
                                  ? `• ${new Date(pump.moduleLastSeen).toLocaleString()}`
                                  : "• last_seen N/A"}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-2">
                            <div className="flex items-center gap-2 text-xs">
                              <Router className="h-3 w-3 text-primary" />
                              <span>{pump.hubName}</span>
                              <Badge
                                variant={
                                  pump.hubStatus === "online" ? "success" : "secondary"
                                }
                                className="uppercase"
                              >
                                {pump.hubStatus === "online" ? "online" : "offline"}
                              </Badge>
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

