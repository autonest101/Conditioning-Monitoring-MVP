import { useEffect, useMemo, useState } from "react";
import { Header } from "../components/layout/Header";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Badge } from "../components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter, tenantIdForWrite } from "../lib/tenant";
import { ALERT_LIST_COLUMNS } from "../lib/supabaseColumns";
import { AlertTriangle, AlertCircle, Clock } from "lucide-react";
import { formatDateTime } from "../lib/utils";
import {
  fetchFleetsForTenant,
  type FleetOption,
} from "../services/supabase/fleets";
import { useAuth } from "../context/AuthContext";
import { LABELS } from "../lib/domainLabels";

type FilterSeverity = "all" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
type AlertStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
type FilterStatus = "all" | AlertStatus;
type FilterDatePreset = "all" | "today" | "7d" | "30d";

type PumpListRow = { id: string; name: string | null; fleet_id: string | null };

function alertMatchesDatePreset(createdAt: string, preset: FilterDatePreset): boolean {
  if (preset === "all") return true;
  const t = new Date(createdAt).getTime();
  if (Number.isNaN(t)) return true;
  const now = Date.now();
  if (preset === "today") {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return t >= start.getTime();
  }
  if (preset === "7d") return t >= now - 7 * 86_400_000;
  if (preset === "30d") return t >= now - 30 * 86_400_000;
  return true;
}

type SupabaseAlertRow = {
  id: string;
  pump_id: string | null;
  severity: string | null;
  message: string | null;
  status: string | null;
  created_at: string;
};

export function Alerts() {
  const { role } = useAuth();
  const canMutateAlerts = role === "admin";
  const [alerts, setAlerts] = useState<SupabaseAlertRow[]>([]);
  const [pumpRows, setPumpRows] = useState<PumpListRow[]>([]);
  const [fleets, setFleets] = useState<FleetOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterFleetId, setFilterFleetId] = useState<string>("all");
  const [filterPumpId, setFilterPumpId] = useState<string>("all");
  const [filterSeverity, setFilterSeverity] = useState<FilterSeverity>("all");
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("all");
  const [filterDate, setFilterDate] = useState<FilterDatePreset>("all");
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      setError(null);

      if (!supabase) {
        setError("Supabase is not configured. Alerts view is unavailable.");
        setAlerts([]);
        setLoading(false);
        return;
      }

      const alertsQ = applyTenantFilter(
        supabase
          .from("alerts")
          .select(ALERT_LIST_COLUMNS)
          .order("created_at", { ascending: false })
          .limit(200)
      );

      const pumpsQ = applyTenantFilter(
        supabase
          .from("pumps")
          .select("id,name,fleet_id")
          .order("id", { ascending: true })
      );

      const [{ data, error }, pumpsRes, fleetList] = await Promise.all([
        alertsQ,
        pumpsQ,
        fetchFleetsForTenant(),
      ]);

      if (error) {
        setError(error.message);
        setAlerts([]);
      } else {
        setAlerts((data ?? []) as SupabaseAlertRow[]);
      }

      setPumpRows((pumpsRes.data ?? []) as PumpListRow[]);
      setFleets(fleetList);

      setLoading(false);
    };
    loadData();
  }, []);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;

    const channel = client
      .channel("alerts-realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "alerts",
        },
        (payload) => {
          const row = payload.new as SupabaseAlertRow | undefined;
          const oldRow = payload.old as { id?: string } | undefined;

          if (payload.eventType === "INSERT" && row?.id) {
            setAlerts((prev) => {
              if (prev.some((a) => a.id === row.id)) return prev;
              return [row, ...prev];
            });
            const pid = row.pump_id;
            if (pid && client) {
              void client
                .from("pumps")
                .select("id,name,fleet_id")
                .eq("id", pid)
                .maybeSingle()
                .then(({ data: prow }) => {
                  if (prow && typeof prow === "object" && "id" in prow) {
                    const pr = prow as PumpListRow;
                    setPumpRows((prev) => {
                      if (prev.some((p) => p.id === pr.id)) {
                        return prev.map((p) => (p.id === pr.id ? { ...p, ...pr } : p));
                      }
                      return [...prev, pr];
                    });
                  }
                });
            }
          } else if (payload.eventType === "UPDATE" && row?.id) {
            setAlerts((prev) =>
              prev.map((a) => (a.id === row.id ? row : a))
            );
          } else if (payload.eventType === "DELETE" && oldRow?.id) {
            setAlerts((prev) => prev.filter((a) => a.id !== oldRow.id));
          }
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, []);

  const updateStatus = async (alertId: string, newStatus: AlertStatus) => {
    if (!canMutateAlerts) return;
    if (!supabase) return;
    setUpdatingId(alertId);
    try {
      const current = alerts.find((a) => a.id === alertId);
      const oldStatus = ((current?.status ?? "OPEN").toUpperCase() ||
        "OPEN") as AlertStatus;

      const now = new Date().toISOString();
      const alertPatch: Record<string, unknown> = { status: newStatus };
      if (newStatus === "ACKNOWLEDGED") {
        alertPatch.acknowledged_at = now;
      }
      if (newStatus === "RESOLVED") {
        alertPatch.resolved_at = now;
      }

      const { error } = await supabase
        .from("alerts")
        .update(alertPatch)
        .eq("id", alertId);

      if (error) {
        setError(error.message);
        return;
      }

      const tid = tenantIdForWrite();
      const historyInsert = tid
        ? {
            tenant_id: tid,
            alert_id: alertId,
            old_status: oldStatus,
            new_status: newStatus,
          }
        : {
            alert_id: alertId,
            old_status: oldStatus,
            new_status: newStatus,
          };
      const { error: historyError } = await supabase
        .from("alert_history")
        .insert(historyInsert);
      if (historyError) {
        setError(historyError.message);
      }

      setAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, status: newStatus } : a))
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const pumpNames = useMemo(() => {
    const nm: Record<string, string> = {};
    for (const p of pumpRows) {
      nm[p.id] = p.name?.trim() || "—";
    }
    return nm;
  }, [pumpRows]);

  const pumpsInSelectedFleet = useMemo(() => {
    if (filterFleetId === "all") return pumpRows;
    return pumpRows.filter((p) => (p.fleet_id ?? null) === filterFleetId);
  }, [pumpRows, filterFleetId]);

  const filteredAlerts = alerts.filter((alert) => {
    const sev = (alert.severity ?? "").toUpperCase() as FilterSeverity;
    const status = (alert.status ?? "").toUpperCase() as FilterStatus;
    const pid = alert.pump_id;

    if (filterFleetId !== "all") {
      if (!pid) return false;
      const fleet = pumpRows.find((p) => p.id === pid)?.fleet_id ?? null;
      if (fleet !== filterFleetId) return false;
    }
    if (filterPumpId !== "all" && pid !== filterPumpId) return false;
    if (filterSeverity !== "all" && sev !== filterSeverity) return false;
    if (filterStatus !== "all" && status !== filterStatus) return false;
    if (!alertMatchesDatePreset(alert.created_at, filterDate)) return false;
    return true;
  });

  const getSeverityBadge = (severity: string | null) => {
    const sev = (severity ?? "").toUpperCase();
    if (sev === "CRITICAL" || sev === "HIGH") {
      return (
        <Badge variant="destructive" className="uppercase">
          {sev}
        </Badge>
      );
    }
    if (sev === "MEDIUM") {
      return (
        <Badge variant="warning" className="uppercase">
          {sev}
        </Badge>
      );
    }
    if (sev === "LOW") {
      return (
        <Badge variant="secondary" className="uppercase">
          {sev}
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="uppercase">
        {sev || "—"}
      </Badge>
    );
  };

  const getStatusBadge = (status: string | null) => {
    const st = (status ?? "").toUpperCase();
    if (st === "OPEN") {
      return (
        <Badge className="uppercase bg-destructive text-destructive-foreground hover:bg-destructive/90">
          OPEN
        </Badge>
      );
    }
    if (st === "ACKNOWLEDGED") {
      return (
        <Badge className="uppercase bg-warning text-warning-foreground hover:bg-warning/90">
          ACKNOWLEDGED
        </Badge>
      );
    }
    if (st === "RESOLVED") {
      return (
        <Badge className="uppercase bg-success text-success-foreground hover:bg-success/90">
          RESOLVED
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="uppercase">
        {st || "—"}
      </Badge>
    );
  };

  const getSeverityIcon = (severity: string | null) => {
    const sev = (severity ?? "").toLowerCase();
    switch (sev) {
      case "critical":
        return <AlertCircle className="h-5 w-5 text-destructive" />;
      case "high":
        return <AlertTriangle className="h-5 w-5 text-destructive" />;
      case "medium":
        return <AlertTriangle className="h-5 w-5 text-warning" />;
      case "low":
      default:
        return <AlertTriangle className="h-5 w-5 text-muted-foreground" />;
    }
  };

  const alertStats = {
    total: filteredAlerts.length,
    critical: filteredAlerts.filter((a) => (a.severity ?? "").toUpperCase() === "CRITICAL").length,
    open: filteredAlerts.filter((a) => (a.status ?? "").toUpperCase() === "OPEN").length,
  };

  return (
    <div className="min-h-screen">
      <Header
        title="Alerts"
        subtitle="Monitor asset condition alerts and operational exceptions"
      />

      <div className="p-4 space-y-3">
        <p className="text-xs text-muted-foreground">
          Automated condition alerting is not yet active for this pilot.
        </p>
        <div className="grid gap-2 md:grid-cols-3">
          <Card>
            <CardContent className="p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Recorded alerts</p>
                  <p className="text-3xl font-bold">{alertStats.total}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">Matching current filters</p>
                </div>
                <div className="rounded-lg bg-primary/10 p-3">
                  <AlertTriangle className="h-5 w-5 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Critical alerts</p>
                  <p className="text-3xl font-bold text-destructive">
                    {alertStats.critical}
                  </p>
                </div>
                <div className="rounded-lg bg-destructive/10 p-3">
                  <AlertCircle className="h-5 w-5 text-destructive" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Open alerts</p>
                  <p className="text-3xl font-bold text-warning">
                    {alertStats.open}
                  </p>
                </div>
                <div className="rounded-lg bg-warning/10 p-3">
                  <Clock className="h-5 w-5 text-warning" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="text-lg">Alert List</CardTitle>
              <CardDescription>
                {filteredAlerts.length} alerts matching filters
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-end gap-3 mb-6">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">{LABELS.assetGroup}</span>
                <Select
                  value={filterFleetId}
                  onValueChange={(v) => {
                    setFilterFleetId(v);
                    setFilterPumpId("all");
                  }}
                >
                  <SelectTrigger className="w-[min(100vw-3rem,220px)] sm:w-[200px]">
                    <SelectValue placeholder={LABELS.assetGroup} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{LABELS.allAssetGroups}</SelectItem>
                    {fleets.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">{LABELS.asset}</span>
                <Select value={filterPumpId} onValueChange={(v) => setFilterPumpId(v)}>
                  <SelectTrigger className="w-[min(100vw-3rem,220px)] sm:w-[200px]">
                    <SelectValue placeholder={LABELS.asset} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{LABELS.allAssets}</SelectItem>
                    {pumpsInSelectedFleet.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name?.trim() || p.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">Severity</span>
                <Select
                  value={filterSeverity}
                  onValueChange={(v) => setFilterSeverity(v as FilterSeverity)}
                >
                  <SelectTrigger className="w-[150px]">
                    <SelectValue placeholder="Severity" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All severities</SelectItem>
                    <SelectItem value="CRITICAL">Critical</SelectItem>
                    <SelectItem value="HIGH">High</SelectItem>
                    <SelectItem value="MEDIUM">Medium</SelectItem>
                    <SelectItem value="LOW">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">Status</span>
                <Select
                  value={filterStatus}
                  onValueChange={(v) => setFilterStatus(v as FilterStatus)}
                >
                  <SelectTrigger className="w-[160px]">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All status</SelectItem>
                    <SelectItem value="OPEN">Open</SelectItem>
                    <SelectItem value="ACKNOWLEDGED">Acknowledged</SelectItem>
                    <SelectItem value="RESOLVED">Resolved</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">Date</span>
                <Select
                  value={filterDate}
                  onValueChange={(v) => setFilterDate(v as FilterDatePreset)}
                >
                  <SelectTrigger className="w-[160px]">
                    <SelectValue placeholder="Date" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All dates</SelectItem>
                    <SelectItem value="today">Today</SelectItem>
                    <SelectItem value="7d">Last 7 days</SelectItem>
                    <SelectItem value="30d">Last 30 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mb-0.5"
                onClick={() => {
                  setFilterFleetId("all");
                  setFilterPumpId("all");
                  setFilterSeverity("all");
                  setFilterStatus("all");
                  setFilterDate("all");
                }}
              >
                Reset filters
              </Button>
            </div>

            {error && (
              <p className="text-sm text-destructive mb-4">{error}</p>
            )}

            {loading ? (
              <div className="space-y-4">
                {[...Array(5)].map((_, i) => (
                  <Skeleton key={i} className="h-24" />
                ))}
              </div>
            ) : filteredAlerts.length === 0 ? (
              <div className="text-center py-12">
                <AlertTriangle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-lg font-medium">No recorded alerts for the selected filters.</p>
                <p className="text-sm text-muted-foreground">
                  Automated condition alerting is not commissioned for this pilot.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-4 py-2 text-left">Asset</th>
                      <th className="px-4 py-2 text-left">Severity</th>
                      <th className="px-4 py-2 text-left">Message</th>
                      <th className="px-4 py-2 text-left">Status</th>
                      <th className="px-4 py-2 text-left">Time</th>
                      {canMutateAlerts ? (
                        <th className="px-4 py-2 text-right">Actions</th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAlerts
                      .slice()
                      .sort(
                        (a, b) =>
                          new Date(b.created_at).getTime() -
                          new Date(a.created_at).getTime()
                      )
                      .map((alert) => {
                        const status = (alert.status ?? "").toUpperCase() as AlertStatus;
                        const isOpen = status === "OPEN";
                        const isAcknowledged = status === "ACKNOWLEDGED";
                        const isResolved = status === "RESOLVED";
                        return (
                          <tr
                            key={alert.id}
                            className={`border-t ${
                              isResolved ? "opacity-70 bg-muted/30" : ""
                            }`}
                          >
                            <td className="px-4 py-2">
                              {alert.pump_id
                                ? pumpNames[alert.pump_id] ?? "—"
                                : "—"}
                            </td>
                            <td className="px-4 py-2">
                              <div className="flex items-center gap-2">
                                {getSeverityIcon(alert.severity)}
                                {getSeverityBadge(alert.severity)}
                              </div>
                            </td>
                            <td className="px-4 py-2 max-w-md">
                              <p className="truncate">
                                {alert.message ?? "—"}
                              </p>
                            </td>
                            <td className="px-4 py-2">
                              {getStatusBadge(alert.status)}
                            </td>
                            <td className="px-4 py-2 whitespace-nowrap">
                              {formatDateTime(alert.created_at)}
                            </td>
                            {canMutateAlerts ? (
                            <td className="px-4 py-2 text-right">
                              <div className="flex justify-end gap-2 flex-wrap">
                                {isOpen && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={updatingId === alert.id}
                                    onClick={() => updateStatus(alert.id, "ACKNOWLEDGED")}
                                  >
                                    {updatingId === alert.id ? "Updating..." : "Acknowledge"}
                                  </Button>
                                )}
                                {(isOpen || isAcknowledged) && (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    disabled={updatingId === alert.id}
                                    onClick={() => updateStatus(alert.id, "RESOLVED")}
                                  >
                                    {updatingId === alert.id ? "Updating..." : "Resolve"}
                                  </Button>
                                )}
                                {isResolved && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={updatingId === alert.id}
                                    onClick={() => updateStatus(alert.id, "OPEN")}
                                  >
                                    {updatingId === alert.id ? "Updating..." : "Reopen"}
                                  </Button>
                                )}
                              </div>
                            </td>
                            ) : null}
                          </tr>
                        );
                      })}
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
