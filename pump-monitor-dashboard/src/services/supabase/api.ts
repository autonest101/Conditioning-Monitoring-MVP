import { supabase } from "../../lib/supabaseClient";
import { applyTenantFilter } from "../../lib/tenant";

export type UUID = string;

function requireClient() {
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }
  return supabase;
}

export function getFleetSummary() {
  const client = requireClient();
  return applyTenantFilter(client.from("pumps").select("*"));
}

export function getLatestReadings(limit = 100) {
  const client = requireClient();
  return applyTenantFilter(client.from("pump_readings").select("*"))
    .order("created_at", { ascending: false })
    .limit(limit);
}

export function getPumpFeatures(pumpId: UUID) {
  const client = requireClient();
  return applyTenantFilter(
    client
      .from("pump_features")
      .select("*")
      .eq("pump_id", pumpId)
      .order("created_at", { ascending: false })
  );
}

export function getAlerts() {
  const client = requireClient();
  return applyTenantFilter(
    client.from("alerts").select("*").order("created_at", { ascending: false })
  );
}

export function getPumpInsights(pumpId: UUID) {
  const client = requireClient();
  return applyTenantFilter(
    client
      .from("pump_insights")
      .select("*")
      .eq("pump_id", pumpId)
      .order("generated_at", { ascending: false })
  );
}

export function getLatestFleetRiskSnapshot() {
  const client = requireClient();
  return applyTenantFilter(
    client
      .from("fleet_risk_snapshots")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1)
  ).maybeSingle();
}
