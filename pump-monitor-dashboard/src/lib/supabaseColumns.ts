/** Narrow selects reduce payload size and speed up reads on large tables. */

export const PUMP_LIST_COLUMNS =
  "id,name,location,model,install_date,last_maintenance,status,fleet_id,tenant_id,pump_code";

export const PUMP_INSIGHTS_COLUMNS =
  "id,pump_id,tenant_id,health_score,failure_type,severity,recommendation,tat_hours,generated_at," +
  "degradation_stage,maintenance_urgency,overall_risk_score," +
  "cost_if_no_action,cost_with_mitigation,cost_savings,forecast_days_to_failure," +
  "reasoning_payload,mitigation_checklist,failure_predictions";

/** Alerts with fields used in UI + tenant scope */
export const ALERT_LIST_COLUMNS =
  "id,pump_id,tenant_id,severity,type,title,message,status,created_at";
