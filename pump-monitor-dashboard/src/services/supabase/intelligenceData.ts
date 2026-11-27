/**
 * Intelligence UI data from Supabase (no mock fallbacks when the client is configured).
 * Column names match live schema: fleet_risk_snapshots, asset_risk_timelines, failure_mode_library.
 */
import { supabase } from "../../lib/supabaseClient";
import { applyTenantFilter } from "../../lib/tenant";
import type {
  AssetRiskTimeline,
  DegradationStage,
  FailureStageInfo,
  FailureTypeLibrary,
  FleetRiskMetrics,
  MaintenanceUrgency,
  RiskTimelineStage,
} from "../../types";

/** Empty fleet metrics when no snapshot row exists */
function emptyFleetMetrics(lastUpdated: string): FleetRiskMetrics {
  return {
    fleetRiskScore: 0,
    riskTrend: "stable",
    riskTrendPercent: 0,
    predictedFailures30Days: 0,
    assetsTrendingWorse: 0,
    estimatedDowntimeCost: 0,
    maintenanceLoadForecast: { week1: 0, week2: 0, week3: 0, week4: 0 },
    criticalAssets: [],
    lastUpdated,
  };
}

function finiteWeek(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function parseMaintenanceLoadJsonb(
  raw: unknown
): FleetRiskMetrics["maintenanceLoadForecast"] {
  if (!raw || typeof raw !== "object") {
    return { week1: 0, week2: 0, week3: 0, week4: 0 };
  }
  const j = raw as Record<string, unknown>;
  return {
    week1: finiteWeek(j.week1 ?? j.W1),
    week2: finiteWeek(j.week2 ?? j.W2),
    week3: finiteWeek(j.week3 ?? j.W3),
    week4: finiteWeek(j.week4 ?? j.W4),
  };
}

/** Read `maintenance_load.week1`…`week4` with safe defaults (no NaN). */
function maintenanceLoadFromSnapshotRow(
  row: Record<string, unknown>
): FleetRiskMetrics["maintenanceLoadForecast"] {
  let raw: unknown =
    row.maintenance_load ?? (row as { maintenanceLoad?: unknown }).maintenanceLoad;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      raw = null;
    }
  }
  return parseMaintenanceLoadJsonb(raw);
}

/**
 * When fleet_risk_snapshots is empty or unreadable, derive KPIs from latest pump_insights per pump in scope.
 */
async function deriveFleetMetricsFromInsights(
  fleetId?: string | null
): Promise<FleetRiskMetrics | null> {
  if (!supabase) return null;

  let pumpsQ = applyTenantFilter(supabase.from("pumps").select("id"));
  if (fleetId) pumpsQ = pumpsQ.eq("fleet_id", fleetId);

  const { data: pumpRows, error: pumpErr } = await pumpsQ;
  if (pumpErr || !pumpRows?.length) return null;

  const pumpIds = (pumpRows as { id: string }[]).map((p) => p.id);
  let insQ = applyTenantFilter(
    supabase
      .from("pump_insights")
      .select("pump_id,health_score,severity,overall_risk_score,generated_at")
      .in("pump_id", pumpIds)
      .order("generated_at", { ascending: false })
      .limit(800)
  );

  const { data: insightRows, error: insErr } = await insQ;
  if (insErr || !insightRows?.length) return null;

  const latestByPump = new Map<string, Record<string, unknown>>();
  for (const row of insightRows as Record<string, unknown>[]) {
    const pid = String(row.pump_id ?? "");
    if (!pid || latestByPump.has(pid)) continue;
    latestByPump.set(pid, row);
  }

  let riskAcc = 0;
  let riskN = 0;
  /** Count of pumps with latest severity CRITICAL (predicted / critical KPIs). */
  let criticalCount = 0;
  /** Assets at risk: WARNING or CRITICAL per SaaS rule. */
  let atRiskCount = 0;
  const criticalAssets: string[] = [];

  for (const row of latestByPump.values()) {
    const ors = row.overall_risk_score != null ? Number(row.overall_risk_score) : null;
    const sev = String(row.severity ?? "").toUpperCase();

    if (ors != null && Number.isFinite(ors)) {
      riskAcc += Math.min(100, Math.max(0, Number(ors)));
      riskN += 1;
    }

    const isCritical = sev === "CRITICAL";
    const isWarning = sev === "WARNING";
    if (isCritical) {
      criticalCount += 1;
      criticalAssets.push(String(row.pump_id ?? ""));
    }
    if (isWarning || isCritical) {
      atRiskCount += 1;
    }
  }

  if (latestByPump.size === 0) return null;

  const fleetRiskScore = riskN > 0 ? Math.round(riskAcc / riskN) : 0;
  const w = Math.max(1, atRiskCount);
  return {
    fleetRiskScore,
    riskTrend: criticalCount > 0 ? "worsening" : atRiskCount > 0 ? "stable" : "stable",
    riskTrendPercent: Math.min(100, atRiskCount * 8),
    predictedFailures30Days: criticalCount,
    assetsTrendingWorse: atRiskCount,
    estimatedDowntimeCost: 0,
    maintenanceLoadForecast: {
      week1: w,
      week2: w,
      week3: w,
      week4: w,
    },
    criticalAssets: criticalAssets.slice(0, 12),
    lastUpdated: new Date().toISOString(),
  };
}

function parseMaintenanceWindow(
  raw: string | null | undefined
): FleetRiskMetrics["maintenanceLoadForecast"] {
  if (!raw?.trim()) {
    return { week1: 0, week2: 0, week3: 0, week4: 0 };
  }
  try {
    const j = JSON.parse(raw) as Record<string, unknown>;
    if (typeof j.week1 === "number")
      return {
        week1: finiteWeek(j.week1),
        week2: finiteWeek(j.week2),
        week3: finiteWeek(j.week3),
        week4: finiteWeek(j.week4),
      };
    if (j.maintenanceLoadForecast && typeof j.maintenanceLoadForecast === "object") {
      const m = j.maintenanceLoadForecast as Record<string, unknown>;
      return {
        week1: finiteWeek(m.week1),
        week2: finiteWeek(m.week2),
        week3: finiteWeek(m.week3),
        week4: finiteWeek(m.week4),
      };
    }
  } catch {
    /* plain text maintenance_window — no week breakdown */
  }
  return { week1: 0, week2: 0, week3: 0, week4: 0 };
}

function normalizeTrend(t: string | null | undefined): FleetRiskMetrics["riskTrend"] {
  const v = (t ?? "stable").toLowerCase();
  if (v === "improving" || v === "stable" || v === "worsening") return v;
  if (v === "up" || v === "rising") return "worsening";
  if (v === "down" || v === "falling") return "improving";
  return "stable";
}

function normalizeDegradationStage(raw: unknown): DegradationStage {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4) return n as DegradationStage;
  return 1;
}

function normalizeMaintenanceUrgency(raw: unknown): MaintenanceUrgency {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "normal") return "Normal";
  if (s === "soon") return "Soon";
  if (s === "urgent") return "Urgent";
  if (s === "immediate") return "Immediate";
  return "Normal";
}

function defaultFailureStage(stage: DegradationStage): FailureStageInfo {
  const urgency: MaintenanceUrgency =
    stage === 1 ? "Normal" : stage === 2 ? "Soon" : stage === 3 ? "Urgent" : "Immediate";
  return {
    stage,
    name: `Stage ${stage}`,
    description: "",
    typicalDuration: "—",
    symptoms: [],
    diagnosticIndicators: [],
    preventiveMeasures: [],
    urgency,
  };
}

/** Normalize snapshot row: canonical columns plus legacy keys from older DBs (dynamic keys only). */
function fleetSnapshotScore(row: Record<string, unknown>): number {
  return Number(
    row.risk_score ?? row["fleet_risk_score"] ?? 0
  );
}

function fleetSnapshotTrendRaw(row: Record<string, unknown>): string | null {
  const v = row.trend ?? row["risk_trend"];
  if (v == null) return null;
  return String(v);
}

function mapSnapshotRowToMetrics(
  row: Record<string, unknown>,
  now: string
): FleetRiskMetrics {
  const ml =
    row.maintenance_load != null ||
    (row as { maintenanceLoad?: unknown }).maintenanceLoad != null
      ? maintenanceLoadFromSnapshotRow(row)
      : parseMaintenanceWindow(
          (row.maintenance_window as string | null | undefined) ?? null
        );

  const score = fleetSnapshotScore(row);
  const trendRaw = fleetSnapshotTrendRaw(row);

  const crit = row.critical_assets;
  const criticalList = Array.isArray(crit)
    ? (crit as unknown[]).map(String)
    : [];

  const trendPctRaw = row.risk_trend_percent;
  const trendPctFallback = row.risk_trend;
  const riskTrendPercent =
    trendPctRaw != null && Number.isFinite(Number(trendPctRaw))
      ? Number(trendPctRaw)
      : typeof trendPctFallback === "number" && Number.isFinite(trendPctFallback)
        ? trendPctFallback
        : Number(trendPctFallback ?? 0);

  return {
    fleetRiskScore: Math.round(score),
    riskTrend: normalizeTrend(trendRaw),
    riskTrendPercent: Number.isFinite(riskTrendPercent) ? riskTrendPercent : 0,
    predictedFailures30Days: Number(
      row.predicted_failures_30d ?? row.predicted_failures ?? 0
    ),
    assetsTrendingWorse: Number(row.assets_trending_worse ?? 0),
    estimatedDowntimeCost: Number(row.estimated_downtime_cost ?? 0),
    maintenanceLoadForecast: ml,
    criticalAssets: criticalList,
    lastUpdated: String(row.created_at ?? now),
  };
}

/**
 * Pick the best snapshot for the selected fleet without chaining multiple `.or()` filters
 * (PostgREST can return no rows when tenant + fleet OR groups interact badly).
 */
function pickBestFleetSnapshotRow(
  rows: Record<string, unknown>[],
  fleetId?: string | null
): Record<string, unknown> | null {
  if (!rows.length) return null;
  const fid = fleetId != null && String(fleetId).trim() !== "" ? String(fleetId) : "";
  if (fid) {
    const exact = rows.find((r) => String(r.fleet_id ?? "") === fid);
    if (exact) return exact;
    const unscoped = rows.find(
      (r) => r.fleet_id == null || String(r.fleet_id).trim() === ""
    );
    if (unscoped) return unscoped;
  }
  return rows[0];
}

export async function fetchFleetRiskMetrics(
  fleetId?: string | null
): Promise<FleetRiskMetrics> {
  const now = new Date().toISOString();
  if (!supabase) {
    return emptyFleetMetrics(now);
  }

  let q = applyTenantFilter(
    supabase
      .from("fleet_risk_snapshots")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(40)
  );

  const { data: rows, error } = await q;

  if (!error && rows?.length) {
    const picked = pickBestFleetSnapshotRow(rows as Record<string, unknown>[], fleetId);
    if (picked) {
      return mapSnapshotRowToMetrics(picked, now);
    }
  }

  const derived = await deriveFleetMetricsFromInsights(fleetId);
  if (derived) {
    return derived;
  }

  return emptyFleetMetrics(now);
}

function finiteNum(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

const TIMELINE_STAGE_ORDER: RiskTimelineStage["stage"][] = [
  "normal",
  "warning",
  "critical",
  "failure",
];

function coerceTimelineStageKind(raw: unknown): RiskTimelineStage["stage"] {
  if (raw == null) return "normal";
  if (typeof raw === "number" && raw >= 1 && raw <= 4) {
    return TIMELINE_STAGE_ORDER[raw - 1]!;
  }
  const s = String(raw).trim().toLowerCase();
  if (TIMELINE_STAGE_ORDER.includes(s as RiskTimelineStage["stage"])) {
    return s as RiskTimelineStage["stage"];
  }
  const map: Record<string, RiskTimelineStage["stage"]> = {
    "1": "normal",
    "2": "warning",
    "3": "critical",
    "4": "failure",
    ok: "normal",
    initial: "normal",
    degrade: "warning",
    degraded: "warning",
    developing: "warning",
    alert: "warning",
    high: "critical",
    crit: "critical",
    advanced: "critical",
    fail: "failure",
    failed: "failure",
    critical: "failure",
  };
  return map[s] ?? "normal";
}

function normalizeRiskTimelineStage(raw: unknown): RiskTimelineStage | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const stage = coerceTimelineStageKind(o.stage ?? o.phase ?? o.state);
  return {
    stage,
    label: String(o.label ?? o.name ?? stage),
    description: String(o.description ?? o.detail ?? ""),
    enteredAt:
      o.enteredAt != null
        ? String(o.enteredAt)
        : o.entered_at != null
          ? String(o.entered_at)
          : undefined,
    predictedAt:
      o.predictedAt != null
        ? String(o.predictedAt)
        : o.predicted_at != null
          ? String(o.predicted_at)
          : undefined,
    isCurrentStage: Boolean(o.isCurrentStage ?? o.current ?? o.is_current),
    riskLevel: finiteNum(o.riskLevel ?? o.risk_level, 0),
  };
}

/**
 * Build UI model from `asset_risk_timelines.payload` (top-level or nested `payload.stages`).
 */
function normalizeAssetRiskTimelineFromRow(
  pumpId: string,
  rawPayload: unknown,
  rowAssetName?: string | null
): AssetRiskTimeline | null {
  let p: Record<string, unknown>;
  if (rawPayload == null) return null;
  if (typeof rawPayload === "string") {
    try {
      p = JSON.parse(rawPayload) as Record<string, unknown>;
    } catch {
      return null;
    }
  } else if (typeof rawPayload === "object") {
    p = rawPayload as Record<string, unknown>;
  } else {
    return null;
  }

  const nested =
    p.payload && typeof p.payload === "object"
      ? (p.payload as Record<string, unknown>)
      : null;
  const dataObj =
    p.data && typeof p.data === "object" ? (p.data as Record<string, unknown>) : null;
  const stagesRaw = Array.isArray(p.stages)
    ? p.stages
    : nested && Array.isArray(nested.stages)
      ? nested.stages
      : dataObj && Array.isArray(dataObj.stages)
        ? dataObj.stages
        : Array.isArray(p.risk_stages)
          ? p.risk_stages
          : Array.isArray(p.timeline_stages)
            ? p.timeline_stages
            : Array.isArray(p.progression)
              ? p.progression
              : Array.isArray(p.history)
                ? p.history
                : Array.isArray(p.timeline)
                  ? p.timeline
                  : [];

  const stages: RiskTimelineStage[] = [];
  for (const s of stagesRaw) {
    const st = normalizeRiskTimelineStage(s);
    if (st) stages.push(st);
  }

  if (stages.length === 0) return null;

  const base = nested ?? p;
  const pred = (base.predictedFailureWindow ??
    p.predictedFailureWindow) as Record<string, unknown> | undefined;
  const safeStr = (v: unknown) =>
    v != null && String(v).trim() !== "" ? String(v) : "";

  const curRaw = base.currentStage ?? p.currentStage;
  let currentStage: RiskTimelineStage["stage"];
  if (curRaw != null && String(curRaw).trim() !== "") {
    currentStage = coerceTimelineStageKind(curRaw);
  } else {
    const marked = stages.find((x) => x.isCurrentStage);
    currentStage = marked?.stage ?? stages[stages.length - 1]!.stage;
  }

  return {
    assetId: String(base.assetId ?? p.assetId ?? pumpId),
    assetName: String(base.assetName ?? p.assetName ?? rowAssetName ?? "Asset"),
    currentStage,
    stages,
    predictedFailureWindow: {
      start: safeStr(pred?.start),
      end: safeStr(pred?.end),
    },
    riskAcceleration: finiteNum(base.riskAcceleration ?? p.riskAcceleration, 0),
    daysToFailure: finiteNum(base.daysToFailure ?? p.daysToFailure, 0),
  };
}

const SYNTH_DEG_LABELS = ["Initial", "Developing", "Advanced", "Critical"] as const;
const SYNTH_DEG_DESC = [
  "Baseline operation",
  "Elevated wear or anomaly signals",
  "Significant degradation; plan intervention",
  "Imminent failure risk without action",
] as const;

function timelineStageKindForDegradation(n: 1 | 2 | 3 | 4): RiskTimelineStage["stage"] {
  return TIMELINE_STAGE_ORDER[n - 1]!;
}

function effectiveDegradationStageFromInsight(row: Record<string, unknown>): 1 | 2 | 3 | 4 {
  const ds = row.degradation_stage;
  if (ds != null && Number.isFinite(Number(ds))) {
    const v = Math.round(Number(ds));
    if (v >= 1 && v <= 4) return v as 1 | 2 | 3 | 4;
  }
  const sev = String(row.severity ?? "").toUpperCase();
  if (sev === "CRITICAL") return 4;
  if (sev === "HIGH") return 3;
  if (sev === "MEDIUM") return 2;
  if (sev === "LOW") return 1;
  const ors = Number(row.overall_risk_score);
  if (Number.isFinite(ors)) {
    if (ors >= 80) return 4;
    if (ors >= 60) return 3;
    if (ors >= 40) return 2;
    return 1;
  }
  const hs = Number(row.health_score);
  if (Number.isFinite(hs)) {
    if (hs < 35) return 4;
    if (hs < 50) return 3;
    if (hs < 65) return 2;
    return 1;
  }
  return 1;
}

function synthesizeAssetRiskTimelineFromInsight(
  pumpId: string,
  displayName: string,
  row: Record<string, unknown>
): AssetRiskTimeline {
  const current = effectiveDegradationStageFromInsight(row);
  const stages: RiskTimelineStage[] = ([1, 2, 3, 4] as const).map((n) => {
    const kind = timelineStageKindForDegradation(n);
    const riskLevel = n === 1 ? 18 : n === 2 ? 42 : n === 3 ? 68 : 90;
    return {
      stage: kind,
      label: SYNTH_DEG_LABELS[n - 1],
      description: SYNTH_DEG_DESC[n - 1],
      isCurrentStage: n === current,
      riskLevel,
      enteredAt:
        n === current && row.generated_at
          ? String(row.generated_at)
          : undefined,
    };
  });
  const ors = finiteNum(row.overall_risk_score, 0);
  const dfRaw = finiteNum(row.forecast_days_to_failure, 0);
  const daysToFailure =
    dfRaw > 0
      ? Math.round(dfRaw)
      : Math.max(14, Math.round(90 - Math.min(ors, 75)));
  return {
    assetId: pumpId,
    assetName: displayName.trim() || pumpId,
    currentStage: timelineStageKindForDegradation(current),
    stages,
    predictedFailureWindow: { start: "", end: "" },
    riskAcceleration: Math.min(55, Math.max(0, Math.round(ors * 0.35))),
    daysToFailure,
    isSynthesized: true,
  };
}

async function fetchLatestPumpInsightForTimeline(
  pumpId: string
): Promise<Record<string, unknown> | null> {
  if (!supabase) return null;
  const { data, error } = await applyTenantFilter(
    supabase
      .from("pump_insights")
      .select(
        "pump_id,degradation_stage,forecast_days_to_failure,overall_risk_score,health_score,severity,generated_at"
      )
      .eq("pump_id", pumpId)
  )
    .order("generated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return data as Record<string, unknown>;
}

export type FetchAssetRiskTimelineOptions = {
  /** Pump display name for synthesized timelines from `pump_insights`. */
  displayName?: string | null;
};

export async function fetchAssetRiskTimeline(
  assetId: string,
  options?: FetchAssetRiskTimelineOptions
): Promise<AssetRiskTimeline | null> {
  if (!supabase) {
    return null;
  }

  const { data, error } = await applyTenantFilter(
    supabase
      .from("asset_risk_timelines")
      .select("pump_id,payload,asset_name,updated_at")
      .eq("pump_id", assetId)
      .order("updated_at", { ascending: false })
      .limit(1)
  ).maybeSingle();

  if (!error && data) {
    const row = data as {
      pump_id?: string;
      payload?: unknown;
      asset_name?: string | null;
    };
    const fromDb = normalizeAssetRiskTimelineFromRow(
      String(row.pump_id ?? assetId),
      row.payload,
      row.asset_name
    );
    if (fromDb?.stages?.length) {
      return fromDb;
    }
  }

  const insightRow = await fetchLatestPumpInsightForTimeline(assetId);
  if (!insightRow) return null;

  const name =
    (options?.displayName && String(options.displayName).trim()) ||
    String(insightRow.pump_id ?? assetId);

  return synthesizeAssetRiskTimelineFromInsight(assetId, name, insightRow);
}

type FailureModeDb = {
  failure_type?: string | null;
  document: unknown;
  sort_order: number | null;
};

export async function fetchFailureTypeLibrary(): Promise<FailureTypeLibrary[]> {
  if (!supabase) {
    return [];
  }

  const CACHE_KEY = "failure_mode_library_cache_v1";
  const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

  try {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { fetchedAt: number; data: FailureTypeLibrary[] };
        if (
          parsed?.data &&
          Array.isArray(parsed.data) &&
          Number.isFinite(parsed.fetchedAt) &&
          Date.now() - parsed.fetchedAt < CACHE_TTL_MS
        ) {
          return parsed.data;
        }
      }
    }
  } catch {
    // ignore cache parse/storage errors
  }

  const { data, error } = await supabase
    .from("failure_mode_library")
    .select("failure_type, document, sort_order")
    .order("sort_order", { ascending: true })
    .limit(200);

  if (error || !data?.length) {
    return [];
  }

  const out: FailureTypeLibrary[] = [];
  for (const raw of data as FailureModeDb[]) {
    const doc = raw.document;
    if (!doc || typeof doc !== "object") continue;

    const d = doc as Record<string, unknown>;

    const label = String(raw.failure_type ?? d.type ?? "").trim();
    const allowed: FailureTypeLibrary["type"][] = [
      "Bearing Failure",
      "Imbalance",
      "Cavitation",
      "Misalignment",
      "Overheating",
    ];
    if (!label || !allowed.includes(label as FailureTypeLibrary["type"])) continue;
    const type = label as FailureTypeLibrary["type"];

    const stageListRaw = Array.isArray(d.stages) ? (d.stages as unknown[]) : [];
    const stageByNumber = new Map<DegradationStage, FailureStageInfo>();
    for (const s of stageListRaw) {
      if (!s || typeof s !== "object") continue;
      const so = s as Record<string, unknown>;
      const stageNum = normalizeDegradationStage(so.stage ?? so.Stage ?? so.stage_num);
      stageByNumber.set(stageNum, {
        stage: stageNum,
        name: String(so.name ?? `Stage ${stageNum}`),
        description: String(so.description ?? ""),
        typicalDuration: String(so.typicalDuration ?? "—"),
        symptoms: Array.isArray(so.symptoms) ? (so.symptoms as unknown[]).map(String) : [],
        diagnosticIndicators: Array.isArray(so.diagnosticIndicators)
          ? (so.diagnosticIndicators as unknown[]).map(String)
          : [],
        preventiveMeasures: Array.isArray(so.preventiveMeasures)
          ? (so.preventiveMeasures as unknown[]).map(String)
          : [],
        urgency: normalizeMaintenanceUrgency(so.urgency),
      });
    }

    // Ensure at least stages 1-4 exist; the UI currently assumes stage `1` exists.
    const stages: FailureStageInfo[] = [1, 2, 3, 4].map((n) => {
      const stage = n as DegradationStage;
      return stageByNumber.get(stage) ?? defaultFailureStage(stage);
    });

    const commonCauses = Array.isArray(d.commonCauses) ? (d.commonCauses as unknown[]).map(String) : [];
    const detectionMethods = Array.isArray(d.detectionMethods)
      ? (d.detectionMethods as unknown[]).map(String)
      : [];
    const preventionStrategies = Array.isArray(d.preventionStrategies)
      ? (d.preventionStrategies as unknown[]).map(String)
      : [];

    const outItem: FailureTypeLibrary = {
      type,
      description: String(d.description ?? ""),
      commonCauses,
      stages,
      typicalProgressionTime: String(d.typicalProgressionTime ?? "—"),
      detectionMethods,
      preventionStrategies,
    };

    out.push(outItem);
  }

  // Cache to avoid repeated heavy JSON mapping on navigation.
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ fetchedAt: Date.now(), data: out })
      );
    }
  } catch {
    // ignore cache storage errors
  }

  return out;
}

