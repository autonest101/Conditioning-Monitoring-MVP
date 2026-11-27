import type { AIInsights, FailureType, MaintenanceUrgency } from "../types";

type PumpInsightRow = {
  pump_id: string;
  health_score: number | null;
  failure_type: string | null;
  severity: string | null;
  recommendation: string | null;
  tat_hours: number | null;
  generated_at: string;
};

function severityToUrgency(sev: string | null): MaintenanceUrgency {
  const s = (sev ?? "").toUpperCase();
  if (s === "CRITICAL" || s === "HIGH") return "Immediate";
  if (s === "MEDIUM" || s === "WARNING") return "Urgent";
  if (s === "LOW") return "Soon";
  return "Normal";
}

function mapFailureType(ft: string | null): FailureType {
  const t = ft ?? "Bearing Failure";
  const allowed: FailureType[] = [
    "Bearing Failure",
    "Imbalance",
    "Cavitation",
    "Misalignment",
    "Overheating",
  ];
  return (allowed.find((a) => a === t) ?? "Bearing Failure") as FailureType;
}

/** Build UI insights from `pump_insights` row (Supabase). */
export function mapPumpInsightRowToAIInsights(row: PumpInsightRow): AIInsights {
  const health = Number(row.health_score ?? 0);
  const risk = Math.max(0, Math.min(100, 100 - health));
  const urgency = severityToUrgency(row.severity);
  const ft = mapFailureType(row.failure_type);

  return {
    pumpId: row.pump_id,
    overallRiskScore: Math.round(risk),
    maintenanceUrgency: urgency,
    summary:
      row.recommendation ??
      `Insight from pump_insights (severity ${row.severity ?? "—"}).`,
    analyzedAt: row.generated_at,
    predictions: [
      {
        failureType: ft,
        probability: Math.min(99, Math.max(5, Math.round(risk))),
        severity:
          risk >= 80 ? "Critical" : risk >= 60 ? "High" : risk >= 40 ? "Medium" : "Low",
        rootCause: row.failure_type ?? "See pump_insights.failure_type",
        recommendedAction: row.recommendation ?? "Review recommendation in pump_insights.",
        estimatedTAT: row.tat_hours != null ? `${row.tat_hours} hours` : "—",
        riskScore: Math.round(risk),
        forecastDaysToFailure:
          urgency === "Immediate" ? 3 : urgency === "Urgent" ? 7 : 21,
      },
    ],
  };
}
