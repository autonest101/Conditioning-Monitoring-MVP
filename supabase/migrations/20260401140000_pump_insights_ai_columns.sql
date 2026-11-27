-- Extended pump_insights for AI Insights page (database-driven UI).
-- Apply in Supabase SQL editor or via `supabase db push` when ready.

alter table public.pump_insights
  add column if not exists tenant_id uuid;

alter table public.pump_insights
  add column if not exists degradation_stage integer,
  add column if not exists maintenance_urgency text,
  add column if not exists overall_risk_score numeric,
  add column if not exists cost_if_no_action numeric,
  add column if not exists cost_with_mitigation numeric,
  add column if not exists cost_savings numeric,
  add column if not exists forecast_days_to_failure integer,
  add column if not exists reasoning_payload jsonb,
  add column if not exists mitigation_checklist jsonb,
  add column if not exists failure_predictions jsonb;

comment on column public.pump_insights.reasoning_payload is 'Shape matches AIReasoning: conclusion, confidence, factors[], alternativeHypotheses[]';
comment on column public.pump_insights.mitigation_checklist is 'Array of { item, completed, priority }';
comment on column public.pump_insights.failure_predictions is 'Array of failure prediction objects for UI';
