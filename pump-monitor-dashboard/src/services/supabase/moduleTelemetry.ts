import { supabase } from "../../lib/supabaseClient";
import { applyTenantFilter } from "../../lib/tenant";
import {
  telemetryRangeMs,
} from "../../lib/telemetryStatus";
import { isValidVibrationSummary } from "../../utils/signalProcessing";
import type {
  ModuleTelemetry,
  TelemetryRangeKey,
  TelemetryTrendPoint,
} from "../../types/telemetry";

const TELEMETRY_COLUMNS =
  "id,tenant_id,hub_id,pump_id,module_id,hub_ref,module_ref,pump_ref,sequence_no," +
  "module_mac,hub1_mac,hub2_mac,rf_rssi_dbm,rf_channel,captured_at,sample_rate_hz," +
  "sample_count,burst_ms,sensor_status,ax_mean_g,ay_mean_g,az_mean_g,vibration_rms_g," +
  "peak_g,temperature_c,battery_v,battery_pct,battery_valid,ingest_source,created_at";

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length ? s : null;
}

function bool(v: unknown): boolean | null {
  if (v == null) return null;
  if (typeof v === "boolean") return v;
  if (v === "true" || v === 1 || v === "1") return true;
  if (v === "false" || v === 0 || v === "0") return false;
  return null;
}

export function mapModuleTelemetryRow(row: Record<string, unknown>): ModuleTelemetry {
  return {
    id: String(row.id ?? ""),
    tenantId: str(row.tenant_id),
    hubId: str(row.hub_id),
    pumpId: str(row.pump_id),
    moduleId: str(row.module_id),
    hubRef: str(row.hub_ref),
    moduleRef: str(row.module_ref),
    pumpRef: str(row.pump_ref),
    sequenceNo: num(row.sequence_no),
    moduleMac: str(row.module_mac),
    hub1Mac: str(row.hub1_mac),
    hub2Mac: str(row.hub2_mac),
    rfRssiDbm: num(row.rf_rssi_dbm),
    rfChannel: num(row.rf_channel),
    capturedAt: str(row.captured_at) ?? str(row.created_at) ?? new Date().toISOString(),
    sampleRateHz: num(row.sample_rate_hz),
    sampleCount: num(row.sample_count),
    burstMs: num(row.burst_ms),
    sensorStatus: num(row.sensor_status),
    axMeanG: num(row.ax_mean_g),
    ayMeanG: num(row.ay_mean_g),
    azMeanG: num(row.az_mean_g),
    vibrationRmsG: num(row.vibration_rms_g),
    peakG: num(row.peak_g),
    temperatureC: num(row.temperature_c),
    batteryV: num(row.battery_v),
    batteryPct: num(row.battery_pct),
    batteryValid: bool(row.battery_valid),
    ingestSource: str(row.ingest_source),
    createdAt: str(row.created_at),
  };
}

function requireClient() {
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
}

export type TelemetryScope = {
  pumpId?: string | null;
  moduleId?: string | null;
};

type FilterResult = { data: unknown; error: { message: string } | null };

type TelemetryQuery = {
  eq: (column: string, value: string) => TelemetryQuery;
  in: (column: string, values: string[]) => TelemetryQuery;
  gte: (column: string, value: string) => TelemetryQuery;
  order: (column: string, opts: { ascending: boolean }) => TelemetryQuery;
  limit: (n: number) => TelemetryQuery;
  maybeSingle: () => Promise<FilterResult>;
} & Promise<FilterResult>;

function asTelemetryQuery(q: unknown): TelemetryQuery {
  return q as TelemetryQuery;
}

function scopedTelemetrySelect(columns: string, scope: TelemetryScope): TelemetryQuery {
  const client = requireClient();
  let q = asTelemetryQuery(client.from("module_telemetry").select(columns));
  if (scope.pumpId) q = q.eq("pump_id", scope.pumpId);
  else if (scope.moduleId) q = q.eq("module_id", scope.moduleId);
  return asTelemetryQuery(applyTenantFilter(q));
}

export async function getLatestModuleTelemetry(
  scope: TelemetryScope
): Promise<{ data: ModuleTelemetry | null; error: string | null }> {
  if (!scope.pumpId && !scope.moduleId) {
    return { data: null, error: null };
  }
  try {
    const { data, error } = await scopedTelemetrySelect(TELEMETRY_COLUMNS, scope)
      .order("captured_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return { data: null, error: error.message };
    if (!data) return { data: null, error: null };
    return { data: mapModuleTelemetryRow(data as Record<string, unknown>), error: null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : "Failed to load telemetry." };
  }
}

export async function getModuleTelemetryHistory(
  scope: TelemetryScope,
  range: TelemetryRangeKey
): Promise<{ data: TelemetryTrendPoint[]; error: string | null }> {
  if (!scope.pumpId && !scope.moduleId) {
    return { data: [], error: null };
  }
  try {
    const windowMs = telemetryRangeMs(range);
    let q = scopedTelemetrySelect(
      "captured_at,vibration_rms_g,peak_g,pump_id,module_id,sequence_no,sensor_status",
      scope
    );
    if (windowMs != null) {
      q = q.gte("captured_at", new Date(Date.now() - windowMs).toISOString());
    }
    const { data, error } = await q.order("captured_at", { ascending: true }).limit(4000);
    if (error) return { data: [], error: error.message };
    const points: TelemetryTrendPoint[] = ((data ?? []) as Record<string, unknown>[]).map((r) => {
      const rmsG = num(r.vibration_rms_g);
      const peakG = num(r.peak_g);
      const sensorStatus = num(r.sensor_status);
      return {
        capturedAt: String(r.captured_at ?? ""),
        rmsG,
        peakG,
        sequenceNo: num(r.sequence_no),
        sensorStatus,
        valid: isValidVibrationSummary(rmsG, peakG, sensorStatus),
      };
    });
    return { data: points, error: null };
  } catch (e) {
    return { data: [], error: e instanceof Error ? e.message : "Failed to load telemetry history." };
  }
}

/** Latest row per pump_id — one query, not N+1. */
export async function getLatestTelemetryForPumps(
  pumpIds: string[]
): Promise<{ data: Map<string, ModuleTelemetry>; error: string | null }> {
  const map = new Map<string, ModuleTelemetry>();
  if (pumpIds.length === 0) return { data: map, error: null };
  try {
    const client = requireClient();
    const q = asTelemetryQuery(
      applyTenantFilter(
        client.from("module_telemetry").select(TELEMETRY_COLUMNS).in("pump_id", pumpIds)
      )
    );
    const { data, error } = await q
      .order("captured_at", { ascending: false })
      .limit(Math.min(2000, Math.max(80, pumpIds.length * 8)));
    if (error) return { data: map, error: error.message };
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      const t = mapModuleTelemetryRow(row);
      if (!t.pumpId) continue;
      if (!map.has(t.pumpId)) map.set(t.pumpId, t);
    }
    return { data: map, error: null };
  } catch (e) {
    return { data: map, error: e instanceof Error ? e.message : "Failed to load fleet telemetry." };
  }
}
