/** Narrow selects reduce payload size and speed up reads on large tables. */

export const PUMP_LIST_COLUMNS =
  "id,name,location,model,install_date,last_maintenance,status,fleet_id,tenant_id,pump_code";

/** Asset Details — includes V1.1.1 commissioning columns. Extra fields may be null. */
export const PUMP_DETAIL_COLUMNS =
  "id,name,location,model,install_date,last_maintenance,status,fleet_id,module_id,hub_id," +
  "pump_code,type,rated_power_kw,rated_rpm,asset_category,asset_subcategory,machine_type," +
  "criticality_band,manufacturer,serial_number,application,mounting_orientation," +
  "asset_photo_path,nameplate_photo_path,technical_specs,specification_verification_status";

export const PUMP_INSIGHTS_COLUMNS =
  "id,pump_id,tenant_id,health_score,failure_type,severity,recommendation,tat_hours,generated_at," +
  "degradation_stage,maintenance_urgency,overall_risk_score," +
  "cost_if_no_action,cost_with_mitigation,cost_savings,forecast_days_to_failure," +
  "reasoning_payload,mitigation_checklist,failure_predictions";

/** Alerts with fields used in UI + tenant scope */
export const ALERT_LIST_COLUMNS =
  "id,pump_id,tenant_id,severity,type,title,message,status,created_at";
