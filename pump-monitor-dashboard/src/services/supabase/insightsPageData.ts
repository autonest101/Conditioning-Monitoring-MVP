/**
 * AI Insights page — data from `pump_insights` only (latest row per pump, tenant-scoped).
 */
import { supabase } from "../../lib/supabaseClient";
import { applyTenantFilter } from "../../lib/tenant";
import type {
  AIReasoning,
  AssetRiskTimeline,
  DegradationStage,
  EnhancedInsight,
  FailurePrediction,
} from "../../types";
import { fetchAssetRiskTimeline } from "./intelligenceData";
import { PUMP_INSIGHTS_COLUMNS } from "../../lib/supabaseColumns";

/** Row shape for extended pump_insights (matches Supabase columns). */
export type PumpInsightRow = {
  id: string;
  pump_id: string;
  tenant_id?: string | null;
  health_score?: number | null;
  failure_type?: string | null;
  severity?: string | null;
  recommendation?: string | null;
  tat_hours?: number | null;
  generated_at: string;
  degradation_stage?: number | null;
  maintenance_urgency?: string | null;
  overall_risk_score?: number | null;
  cost_if_no_action?: number | null;
  cost_with_mitigation?: number | null;
  cost_savings?: number | null;
  forecast_days_to_failure?: number | null;
  reasoning_payload?: unknown;
  mitigation_checklist?: unknown;
  failure_predictions?: unknown;
};

export type RiskSummaryView = {
  overallRiskScore: number | null;
  maintenanceUrgency: string;
  summary: string;
  analyzedAt: string;
};

export type CostImpactView = {
  ifNoAction: number | null;
  withMitigation: number | null;
  savings: number | null;
};

function clampStage(n: number): DegradationStage {
  if (!Number.isFinite(n)) return 1;
  const v = Math.round(n);
  if (v < 1) return 1;
  if (v > 4) return 4;
  return v as DegradationStage;
}

function normalizeUrgency(raw: string | null | undefined): string {
  const u = (raw ?? "").trim();
  if (!u) return "";
  const lower = u.toLowerCase();
  if (["normal", "soon", "urgent", "immediate"].includes(lower)) {
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }
  return u;
}

function parseReasoningPayload(raw: unknown): AIReasoning | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const o = raw as Record<string, unknown>;
  const conclusion = String(o.conclusion ?? "");
  const confidence = Number(o.confidence ?? 0);
  const factors: AIReasoning["factors"] = [];
  if (Array.isArray(o.factors)) {
    for (const f of o.factors) {
      if (!f || typeof f !== "object") continue;
      const fr = f as Record<string, unknown>;
      const contribution = fr.contribution;
      if (
        contribution !== "positive" &&
        contribution !== "negative" &&
        contribution !== "neutral"
      ) {
        continue;
      }
      factors.push({
        factor: String(fr.factor ?? ""),
        weight: Number(fr.weight ?? 0),
        contribution,
        evidence: String(fr.evidence ?? ""),
      });
    }
  }
  const alternativeHypotheses: AIReasoning["alternativeHypotheses"] = [];
  if (Array.isArray(o.alternativeHypotheses)) {
    for (const h of o.alternativeHypotheses) {
      if (!h || typeof h !== "object") continue;
      const hr = h as Record<string, unknown>;
      alternativeHypotheses.push({
        hypothesis: String(hr.hypothesis ?? ""),
        probability: Number(hr.probability ?? 0),
        reason: String(hr.reason ?? ""),
      });
    }
  }
  return {
    conclusion,
    confidence: Number.isFinite(confidence) ? confidence : 0,
    factors,
    alternativeHypotheses,
  };
}

function parseMitigationChecklist(
  raw: unknown
): EnhancedInsight["mitigationChecklist"] {
  if (!Array.isArray(raw)) return [];
  const out: EnhancedInsight["mitigationChecklist"] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const priority = r.priority;
    if (priority !== "high" && priority !== "medium" && priority !== "low") continue;
    out.push({
      item: String(r.item ?? ""),
      completed: Boolean(r.completed),
      priority,
    });
  }
  return out;
}

function parseFailurePredictions(
  raw: unknown,
  row: PumpInsightRow
): FailurePrediction[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];

  const out: FailurePrediction[] = [];
  for (const p of raw) {
    if (!p || typeof p !== "object") continue;
    const r = p as Record<string, unknown>;
    const failureType = String(r.failureType ?? r.failure_type ?? "");
    const severityRaw = String(r.severity ?? "");
    const sevUpper = severityRaw.toUpperCase();
    const severity: FailurePrediction["severity"] =
      sevUpper === "CRITICAL"
        ? "Critical"
        : sevUpper === "HIGH"
          ? "High"
          : sevUpper === "MEDIUM"
            ? "Medium"
            : "Low";

    const fd =
      r.forecastDaysToFailure != null
        ? Number(r.forecastDaysToFailure)
        : r.forecast_days_to_failure != null
          ? Number(r.forecast_days_to_failure)
          : Number(row.forecast_days_to_failure ?? 0);

    out.push({
      failureType: failureType as FailurePrediction["failureType"],
      probability: Number(r.probability ?? 0),
      severity,
      rootCause: String(r.rootCause ?? r.root_cause ?? ""),
      recommendedAction: String(r.recommendedAction ?? r.recommended_action ?? ""),
      estimatedTAT: String(r.estimatedTAT ?? r.estimated_tat ?? "N/A"),
      riskScore: Number(r.riskScore ?? r.risk_score ?? 0),
      forecastDaysToFailure: Number.isFinite(fd) ? fd : 0,
    });
  }
  return out;
}

function numOrNull(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function mapRowToSections(row: PumpInsightRow): InsightsPageSectionData {
  const overallRisk = numOrNull(row.overall_risk_score);
  const urgency = normalizeUrgency(row.maintenance_urgency);

  const riskSummary: RiskSummaryView = {
    overallRiskScore: overallRisk,
    maintenanceUrgency: urgency,
    summary: String(row.recommendation ?? ""),
    analyzedAt: String(row.generated_at),
  };

  const ds = row.degradation_stage;
  const degradationStage: DegradationStage | null =
    ds == null || !Number.isFinite(Number(ds)) ? null : clampStage(Number(ds));

  const costImpact: CostImpactView = {
    ifNoAction: numOrNull(row.cost_if_no_action),
    withMitigation: numOrNull(row.cost_with_mitigation),
    savings: numOrNull(row.cost_savings),
  };

  let predictions = parseFailurePredictions(row.failure_predictions, row);
  if (predictions.length === 0 && row.failure_type?.trim()) {
    const sevRaw = String(row.severity ?? "MEDIUM").toUpperCase();
    const severity: FailurePrediction["severity"] =
      sevRaw === "CRITICAL"
        ? "Critical"
        : sevRaw === "HIGH"
          ? "High"
          : sevRaw === "LOW"
            ? "Low"
            : "Medium";
    predictions = [
      {
        failureType: row.failure_type as FailurePrediction["failureType"],
        probability: 0.5,
        severity,
        rootCause: "",
        recommendedAction: String(row.recommendation ?? ""),
        estimatedTAT: row.tat_hours != null ? `${row.tat_hours}h` : "N/A",
        riskScore: Number(row.overall_risk_score ?? row.health_score ?? 0),
        forecastDaysToFailure: Number(row.forecast_days_to_failure ?? 0),
      },
    ];
  }

  let reasoning = parseReasoningPayload(row.reasoning_payload);
  if (!reasoning && row.recommendation?.trim()) {
    reasoning = {
      conclusion: row.recommendation.trim(),
      confidence: 0.55,
      factors: [
        {
          factor: "Latest insight summary",
          weight: 1,
          contribution: "neutral",
          evidence: "Derived from recommendation when structured reasoning is not yet published.",
        },
      ],
      alternativeHypotheses: [],
    };
  }

  let mitigationChecklist = parseMitigationChecklist(row.mitigation_checklist);
  if (mitigationChecklist.length === 0 && row.recommendation?.trim()) {
    mitigationChecklist = [
      {
        item: row.recommendation.trim(),
        completed: false,
        priority: "medium",
      },
    ];
  }

  return {
    riskSummary,
    degradationStage,
    costImpact,
    predictions,
    reasoning,
    mitigationChecklist,
  };
}

export type InsightsPageSectionData = {
  riskSummary: RiskSummaryView;
  degradationStage: DegradationStage | null;
  costImpact: CostImpactView;
  predictions: FailurePrediction[];
  reasoning: AIReasoning | null;
  mitigationChecklist: EnhancedInsight["mitigationChecklist"];
};

/** Graceful defaults when no insight row exists yet. */
export function emptyInsightsSectionData(): InsightsPageSectionData {
  const now = new Date().toISOString();
  return {
    riskSummary: {
      overallRiskScore: null,
      maintenanceUrgency: "",
      summary: "",
      analyzedAt: now,
    },
    degradationStage: null,
    costImpact: { ifNoAction: null, withMitigation: null, savings: null },
    predictions: [],
    reasoning: null,
    mitigationChecklist: [],
  };
}

export type PumpFeaturesLatest = {
  rms: number | null;
  temp: number | null;
  anomaly_score: number | null;
  peak_freq: number | null;
  created_at: string | null;
} | null;

export async function fetchLatestPumpFeaturesRow(
  pumpId: string
): Promise<PumpFeaturesLatest> {
  if (!supabase) return null;
  const { data, error } = await applyTenantFilter(
    supabase
      .from("pump_features")
      .select("rms,temp,anomaly_score,peak_freq,created_at")
      .eq("pump_id", pumpId)
  )
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  const r = data as Record<string, unknown>;
  return {
    rms: numOrNull(r.rms),
    temp: numOrNull(r.temp),
    anomaly_score: numOrNull(r.anomaly_score),
    peak_freq: numOrNull(r.peak_freq),
    created_at: r.created_at != null ? String(r.created_at) : null,
  };
}

/**
 * Latest `pump_insights` row for this pump (generated_at desc), tenant-scoped via `applyTenantFilter`.
 */
export async function fetchLatestPumpInsight(
  pumpId: string
): Promise<PumpInsightRow | null> {
  if (!supabase) return null;

  const { data, error } = await applyTenantFilter(
    supabase
      .from("pump_insights")
      .select(PUMP_INSIGHTS_COLUMNS)
      .eq("pump_id", pumpId)
  )
    .order("generated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data as unknown as PumpInsightRow;
}

export async function fetchInsightsRiskTimelineEndpoint(
  pumpId: string
): Promise<AssetRiskTimeline | null> {
  return fetchAssetRiskTimeline(pumpId);
}

/**
 * Latest `pump_insights` row mapped for the page. When no row exists, returns empty placeholder data (not an error).
 */
export async function fetchInsightsPageSectionData(
  pumpId: string
): Promise<InsightsPageSectionData> {
  const row = await fetchLatestPumpInsight(pumpId);
  if (!row) return emptyInsightsSectionData();
  return mapRowToSections(row);
}

export type InsightsDataBundle = {
  sectionData: InsightsPageSectionData;
  features: PumpFeaturesLatest;
  hasInsightRow: boolean;
};

/** Parallel fetch: insights (latest), features (latest) — timeline loaded by RiskTimeline. */
export async function fetchInsightsDataBundle(
  pumpId: string
): Promise<InsightsDataBundle> {
  const [row, features] = await Promise.all([
    fetchLatestPumpInsight(pumpId),
    fetchLatestPumpFeaturesRow(pumpId),
  ]);
  const sectionData = row ? mapRowToSections(row) : emptyInsightsSectionData();
  return {
    sectionData,
    features,
    hasInsightRow: Boolean(row),
  };
}
