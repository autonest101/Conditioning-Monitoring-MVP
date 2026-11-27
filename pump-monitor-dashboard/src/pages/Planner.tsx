import { useCallback, useEffect, useMemo, useState } from "react";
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
import { Skeleton } from "../components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter, tenantIdForWrite } from "../lib/tenant";
import {
  fetchFleetsForTenant,
  type FleetOption,
} from "../services/supabase/fleets";
import { AlertTriangle, RefreshCw, Sparkles, Wrench } from "lucide-react";
import { formatDateTime } from "../lib/utils";

const LIFECYCLE_STORAGE_KEY = "planner_lifecycle_v2";

type TaskSource = "ALERT" | "AI" | "TASK";

/** Planner workflow aligned with alerts / work orders */
export type PlannerLifecycle = "OPEN" | "IN_PROGRESS" | "COMPLETED";

type AlertRow = {
  id: string;
  pump_id: string | null;
  severity: string | null;
  message: string | null;
  title?: string | null;
  type?: string | null;
  status: string | null;
  created_at: string;
};

type InsightRow = {
  id: string;
  pump_id: string;
  generated_at: string;
  mitigation_checklist: unknown;
  failure_type?: string | null;
  recommendation?: string | null;
  severity?: string | null;
};

type MaintenanceTaskRow = {
  id: string;
  pump_id: string;
  task: string;
  assigned_to: string | null;
  status: string | null;
  scheduled_date: string | null;
  created_at: string;
};

export type UnifiedTask = {
  key: string;
  source: TaskSource;
  task: string;
  pumpId: string;
  pumpName: string;
  severity: string;
  status: PlannerLifecycle;
  assignedTo: string;
  dueDate: string | null;
  createdAt: string;
  alertId?: string;
  insightId?: string;
  checklistIndex?: number;
  maintenanceTaskId?: string;
};

function normalizePlannerLifecycle(raw: string | null | undefined): PlannerLifecycle {
  const u = String(raw ?? "OPEN").toUpperCase().replace(/\s/g, "_");
  if (u === "COMPLETED" || u === "DONE" || u === "RESOLVED") return "COMPLETED";
  if (u === "IN_PROGRESS" || u === "INPROGRESS") return "IN_PROGRESS";
  if (
    u === "OPEN" ||
    u === "PENDING" ||
    u === "SCHEDULED" ||
    u === "ACKNOWLEDGED"
  )
    return "OPEN";
  return "OPEN";
}

function nextPlannerLifecycle(current: PlannerLifecycle): PlannerLifecycle | null {
  if (current === "OPEN") return "IN_PROGRESS";
  if (current === "IN_PROGRESS") return "COMPLETED";
  return null;
}

function severityLabel(sev: string | null | undefined): string {
  const u = String(sev ?? "").toUpperCase();
  if (u === "CRITICAL") return "Critical";
  if (u === "HIGH") return "High";
  if (u === "MEDIUM") return "Medium";
  if (u === "LOW") return "Low";
  return "Medium";
}

function readStoredLifecycle(): Record<string, PlannerLifecycle> {
  try {
    const raw = localStorage.getItem(LIFECYCLE_STORAGE_KEY);
    if (!raw) return {};
    const j = JSON.parse(raw) as Record<string, string>;
    const out: Record<string, PlannerLifecycle> = {};
    for (const [k, v] of Object.entries(j)) {
      out[k] = normalizePlannerLifecycle(v);
    }
    return out;
  } catch {
    return {};
  }
}

function writeStoredLifecycle(key: string, lifecycle: PlannerLifecycle) {
  const prev = readStoredLifecycle();
  prev[key] = lifecycle;
  localStorage.setItem(LIFECYCLE_STORAGE_KEY, JSON.stringify(prev));
}

function parseChecklistItems(
  raw: unknown
): { item: string; priority: string; dueDate: string | null }[] {
  if (!Array.isArray(raw)) return [];
  const out: { item: string; priority: string; dueDate: string | null }[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const due =
      r.due_date != null
        ? String(r.due_date)
        : r.dueDate != null
          ? String(r.dueDate)
          : null;
    out.push({
      item: String(r.item ?? ""),
      priority: String(r.priority ?? "medium"),
      dueDate: due && due.trim() ? due : null,
    });
  }
  return out.filter((x) => x.item.trim().length > 0);
}

type PumpOption = { id: string; name: string | null; fleet_id: string | null };

export function Planner() {
  const [unified, setUnified] = useState<UnifiedTask[]>([]);
  const [pumpOptions, setPumpOptions] = useState<PumpOption[]>([]);
  const [fleets, setFleets] = useState<FleetOption[]>([]);
  const [filterFleetId, setFilterFleetId] = useState<string>("all");
  const [filterPumpId, setFilterPumpId] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (!supabase) {
      setUnified([]);
      setLoading(false);
      return;
    }

    const client = supabase;
    const stored = readStoredLifecycle();

    const [pumpsRes, alertsRes, insightsRes, tasksRes, fleetList] =
      await Promise.all([
        applyTenantFilter(
          client.from("pumps").select("id,name,fleet_id").order("id")
        ),
        applyTenantFilter(
          client
            .from("alerts")
            .select("id,pump_id,severity,message,title,type,status,created_at")
            .eq("status", "OPEN")
        ).order("created_at", { ascending: false }),
        applyTenantFilter(
          client
            .from("pump_insights")
            .select(
              "id,pump_id,generated_at,mitigation_checklist,failure_type,recommendation,severity"
            )
        ).order("generated_at", { ascending: false }),
        applyTenantFilter(
          client
            .from("maintenance_tasks")
            .select("id,pump_id,task,assigned_to,status,scheduled_date,created_at")
        ).order("created_at", { ascending: false }),
        fetchFleetsForTenant(),
      ]);

    const firstErr =
      pumpsRes.error ?? alertsRes.error ?? insightsRes.error ?? tasksRes.error;
    if (firstErr) {
      setError(firstErr.message);
      setUnified([]);
      setPumpOptions([]);
      setFleets([]);
      setLoading(false);
      return;
    }

    const pumpRows = (pumpsRes.data ?? []) as PumpOption[];
    setPumpOptions(pumpRows);
    setFleets(fleetList);

    const names: Record<string, string> = {};
    for (const p of pumpRows) {
      names[p.id] = p.name?.trim() || "—";
    }

    const tasks: UnifiedTask[] = [];

    for (const a of (alertsRes.data ?? []) as AlertRow[]) {
      const pid = a.pump_id ?? "";
      const msg = a.message ?? a.title ?? "—";
      const key = `alert-${a.id}`;
      tasks.push({
        key,
        source: "ALERT",
        task: msg,
        pumpId: pid,
        pumpName: names[pid] ?? "—",
        severity: severityLabel(a.severity),
        status: stored[key] ?? "OPEN",
        assignedTo: "—",
        dueDate: null,
        createdAt: a.created_at,
        alertId: a.id,
      });
    }

    const insightRows = (insightsRes.data ?? []) as InsightRow[];
    const latestByPump = new Map<string, InsightRow>();
    for (const row of insightRows) {
      if (!latestByPump.has(row.pump_id)) latestByPump.set(row.pump_id, row);
    }

    for (const ins of latestByPump.values()) {
      const items = parseChecklistItems(ins.mitigation_checklist);
      const sev = severityLabel(ins.severity);
      items.forEach((it, idx) => {
        const key = `ai-${ins.id}-${idx}`;
        tasks.push({
          key,
          source: "AI",
          task: it.item || String(ins.recommendation ?? "Mitigation item"),
          pumpId: ins.pump_id,
          pumpName: names[ins.pump_id] ?? "—",
          severity: sev,
          status: stored[key] ?? "OPEN",
          assignedTo: "—",
          dueDate: it.dueDate,
          createdAt: ins.generated_at,
          insightId: ins.id,
          checklistIndex: idx,
        });
      });
    }

    for (const t of (tasksRes.data ?? []) as MaintenanceTaskRow[]) {
      const key = `task-${t.id}`;
      tasks.push({
        key,
        source: "TASK",
        task: t.task,
        pumpId: t.pump_id,
        pumpName: names[t.pump_id] ?? "—",
        severity: "Medium",
        status: normalizePlannerLifecycle(t.status),
        assignedTo: t.assigned_to?.trim() || "—",
        dueDate: t.scheduled_date,
        createdAt: t.created_at,
        maintenanceTaskId: t.id,
      });
    }

    tasks.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    setUnified(tasks);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pumpsForSelect = useMemo(() => {
    if (filterFleetId === "all") return pumpOptions;
    return pumpOptions.filter((p) => (p.fleet_id ?? "") === filterFleetId);
  }, [filterFleetId, pumpOptions]);

  const fleetPumpIds = useMemo(() => {
    if (filterFleetId === "all") return null;
    const ids = new Set<string>();
    for (const p of pumpOptions) {
      if ((p.fleet_id ?? "") === filterFleetId) ids.add(p.id);
    }
    return ids;
  }, [filterFleetId, pumpOptions]);

  const displayTasks = useMemo(() => {
    return unified.filter((t) => {
      if (filterPumpId !== "all" && t.pumpId !== filterPumpId) return false;
      if (filterFleetId === "all" || !fleetPumpIds) return true;
      return fleetPumpIds.has(t.pumpId);
    });
  }, [unified, filterFleetId, filterPumpId, fleetPumpIds]);

  useEffect(() => {
    if (filterPumpId === "all") return;
    const ok = pumpsForSelect.some((p) => p.id === filterPumpId);
    if (!ok) setFilterPumpId("all");
  }, [filterFleetId, filterPumpId, pumpsForSelect]);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    const ch = client
      .channel("planner:all")
      .on("postgres_changes", { event: "*", schema: "public", table: "alerts" }, () => void load())
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "pump_insights" },
        () => void load()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "maintenance_tasks" },
        () => void load()
      )
      .subscribe();
    return () => {
      void client.removeChannel(ch);
    };
  }, [load]);

  const advanceDbTask = async (task: UnifiedTask) => {
    if (!supabase || !task.maintenanceTaskId) return;
    const next = nextPlannerLifecycle(task.status);
    if (!next) return;
    setSavingKey(task.key);
    setError(null);
    const { error: uerr } = await supabase
      .from("maintenance_tasks")
      .update({ status: next })
      .eq("id", task.maintenanceTaskId);
    setSavingKey(null);
    if (uerr) {
      setError(uerr.message);
      return;
    }
    void load();
  };

  const advanceLocalTask = (task: UnifiedTask) => {
    const next = nextPlannerLifecycle(task.status);
    if (!next) return;
    setSavingKey(task.key);
    writeStoredLifecycle(task.key, next);
    setUnified((prev) =>
      prev.map((x) => (x.key === task.key ? { ...x, status: next } : x))
    );
    setSavingKey(null);
  };

  const advanceAny = (task: UnifiedTask) => {
    if (task.source === "TASK" && task.maintenanceTaskId) void advanceDbTask(task);
    else advanceLocalTask(task);
  };

  const createTaskFromAlert = async (task: UnifiedTask) => {
    if (!supabase || !task.alertId || !task.pumpId) return;
    setSavingKey(task.key);
    setError(null);
    const tid = tenantIdForWrite();
    if (!tid) {
      setError("No workspace tenant assigned.");
      setSavingKey(null);
      return;
    }
    const { error: ierr } = await supabase.from("maintenance_tasks").insert({
      tenant_id: tid,
      pump_id: task.pumpId,
      task: task.task,
      assigned_to: "",
      status: "OPEN",
      scheduled_date: null,
    });
    setSavingKey(null);
    if (ierr) {
      setError(ierr.message);
      return;
    }
    void load();
  };

  const sourceBadge = (s: TaskSource) => {
    if (s === "ALERT") return <Badge variant="destructive">Alert</Badge>;
    if (s === "AI") return <Badge className="bg-primary">AI</Badge>;
    return <Badge variant="secondary">Task</Badge>;
  };

  const statusBadge = (s: PlannerLifecycle) => (
    <Badge variant="outline" className="font-mono text-[10px]">
      {s}
    </Badge>
  );

  return (
    <div className="min-h-screen">
      <Header
        title="Maintenance Planner"
        subtitle="Open alerts, AI checklist (latest per pump), and maintenance tasks"
      />

      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground max-w-2xl">
            Merged queue with lifecycle <strong>OPEN → IN_PROGRESS → COMPLETED</strong>. Work orders
            persist in <code className="text-xs">maintenance_tasks</code>; alert and AI rows track
            progress in this browser until promoted to a task.
          </p>
          <Button variant="outline" size="sm" className="gap-2" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-4 items-center">
          <Select value={filterFleetId} onValueChange={setFilterFleetId}>
            <SelectTrigger className="w-[220px]">
              <SelectValue placeholder="Fleet" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All fleets</SelectItem>
              {fleets.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filterPumpId} onValueChange={setFilterPumpId}>
            <SelectTrigger className="w-[220px]">
              <SelectValue placeholder="Pump" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All pumps</SelectItem>
              {pumpsForSelect.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name?.trim() || `${p.id.slice(0, 8)}…`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-40 w-full" />
            ))}
          </div>
        ) : displayTasks.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              <AlertTriangle className="h-10 w-10 mx-auto mb-3 opacity-40" />
              {unified.length === 0
                ? "No open alerts, AI checklist items, or maintenance tasks for this workspace."
                : "No items match the selected fleet or pump filters."}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {displayTasks.map((row) => (
              <Card key={row.key} className="border-border/80">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {sourceBadge(row.source)}
                        {statusBadge(row.status)}
                        <Badge variant="secondary" className="text-[10px]">
                          {row.severity}
                        </Badge>
                      </div>
                      <CardTitle className="text-base flex items-start gap-2">
                        {row.source === "AI" ? (
                          <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        ) : row.source === "ALERT" ? (
                          <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
                        ) : (
                          <Wrench className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                        )}
                        <span className="leading-snug">{row.task}</span>
                      </CardTitle>
                      <CardDescription className="space-y-1">
                        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                          <span>
                            <span className="text-muted-foreground">Pump: </span>
                            <span className="font-medium text-foreground">{row.pumpName}</span>
                          </span>
                          <span>
                            <span className="text-muted-foreground">Assigned: </span>
                            {row.assignedTo}
                          </span>
                          <span>
                            <span className="text-muted-foreground">Due: </span>
                            {row.dueDate ? formatDateTime(row.dueDate) : "—"}
                          </span>
                          <span>
                            <span className="text-muted-foreground">Created: </span>
                            {formatDateTime(row.createdAt)}
                          </span>
                        </div>
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {row.source === "ALERT" && row.alertId && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={savingKey === row.key}
                        onClick={() => void createTaskFromAlert(row)}
                      >
                        {savingKey === row.key ? "Saving…" : "Create maintenance task"}
                      </Button>
                    )}
                    {nextPlannerLifecycle(row.status) && (
                      <Button
                        size="sm"
                        disabled={savingKey === row.key}
                        onClick={() => advanceAny(row)}
                      >
                        {savingKey === row.key
                          ? "Saving…"
                          : `Move to ${nextPlannerLifecycle(row.status)}`}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
