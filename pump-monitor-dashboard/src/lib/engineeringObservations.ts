import type { ModuleTelemetry, RecordQuality, SignalWindowMeta } from "../types/telemetry";
import { isValidVibrationSummary } from "../utils/signalProcessing";
import type { FreshnessStatus } from "../types/telemetry";

export type EngineeringObservation = {
  id: string;
  severity: "info" | "watch" | "stale";
  text: string;
};

export function engineeringObservations(opts: {
  telemetry: ModuleTelemetry | null;
  freshness: FreshnessStatus;
  history: Array<{ rmsG: number | null; peakG: number | null; sensorStatus?: number | null }>;
  lastRaw: SignalWindowMeta | null;
  validCount: number;
}): EngineeringObservation[] {
  const out: EngineeringObservation[] = [];
  const { telemetry, freshness, history, lastRaw, validCount } = opts;

  if (freshness === "AWAITING_FIRST_DATA") {
    out.push({
      id: "awaiting",
      severity: "info",
      text: "Awaiting first summary telemetry for this asset.",
    });
  } else if (freshness === "NO_RECENT_DATA") {
    out.push({
      id: "stale",
      severity: "stale",
      text: "No recent data (>15 min). Showing last available measurements — not replaced with zeros.",
    });
  } else if (freshness === "DELAYED") {
    out.push({
      id: "delayed",
      severity: "watch",
      text: "Reporting delayed (10–15 min). Freshness threshold only — not proof of gateway failure.",
    });
  }

  const validHist = history.filter((h) =>
    isValidVibrationSummary(h.rmsG, h.peakG, h.sensorStatus ?? telemetry?.sensorStatus)
  );
  if (validHist.length >= 4) {
    const recent = validHist.slice(-4).map((h) => h.rmsG ?? 0);
    const first = recent[0] ?? 0;
    const last = recent[recent.length - 1] ?? 0;
    if (first > 0 && Math.abs(last - first) / first > 0.25) {
      out.push({
        id: "rms-change",
        severity: "watch",
        text: `Valid vibration RMS changed ~${(((last - first) / first) * 100).toFixed(0)}% across the last four valid summaries (rule-based, not a fault diagnosis).`,
      });
    }
  }

  if (lastRaw) {
    const q: RecordQuality = lastRaw.recordQuality;
    if (q === "FULL") {
      out.push({
        id: "raw-full",
        severity: "info",
        text: `Latest RAW sequence ${lastRaw.sequenceNo ?? "—"} is FULL (${lastRaw.receivedChunks ?? "—"}/${lastRaw.expectedChunks ?? "—"} chunks).`,
      });
    } else {
      out.push({
        id: "raw-incomplete",
        severity: "watch",
        text: `Latest RAW quality is ${q}. Partial/rejected windows are excluded from standard FFT.`,
      });
    }
  }

  if (telemetry?.batteryPct != null && telemetry.batteryValid !== false) {
    if (telemetry.batteryPct < 20) {
      out.push({
        id: "battery-low",
        severity: "watch",
        text: `Battery reported at ${Math.round(telemetry.batteryPct)}%.`,
      });
    }
  }

  if (telemetry?.rfRssiDbm != null && telemetry.rfRssiDbm < -85) {
    out.push({
      id: "rssi",
      severity: "watch",
      text: `RF RSSI ${telemetry.rfRssiDbm} dBm is relatively weak (informational).`,
    });
  }

  const baselineTarget = 288;
  if (validCount < baselineTarget) {
    out.push({
      id: "baseline",
      severity: "info",
      text: `Baseline collection in progress (${validCount} valid summaries; target ~${baselineTarget} ≈ 24 h at 5 min). Asset condition remains Baseline Learning.`,
    });
  } else {
    out.push({
      id: "baseline-enough",
      severity: "info",
      text: "Sufficient valid summaries for a first operating envelope. Condition still Baseline Learning until models are validated.",
    });
  }

  return out;
}
