import { FRESHNESS_DELAYED_MS, FRESHNESS_RECENT_MS } from "../config/branding";
import type {
  FftEligibility,
  FreshnessStatus,
  RecordQuality,
  TelemetryRangeKey,
} from "../types/telemetry";

/** Data freshness only — not proof of physical gateway connectivity. */
export function freshnessFromReceivedAt(
  capturedAt: string | null | undefined,
  nowMs: number = Date.now()
): FreshnessStatus {
  if (!capturedAt) return "AWAITING_FIRST_DATA";
  const t = new Date(capturedAt).getTime();
  if (!Number.isFinite(t)) return "AWAITING_FIRST_DATA";
  const age = nowMs - t;
  if (age <= FRESHNESS_RECENT_MS) return "RECENTLY_REPORTING";
  if (age <= FRESHNESS_DELAYED_MS) return "DELAYED";
  return "NO_RECENT_DATA";
}

/** @deprecated Use freshnessFromReceivedAt */
export function linkStatusFromCapturedAt(
  capturedAt: string | null | undefined,
  nowMs: number = Date.now()
): FreshnessStatus {
  return freshnessFromReceivedAt(capturedAt, nowMs);
}

export function freshnessLabel(s: FreshnessStatus): string {
  switch (s) {
    case "RECENTLY_REPORTING":
      return "Recently reporting";
    case "DELAYED":
      return "Delayed";
    case "NO_RECENT_DATA":
      return "No recent data";
    case "AWAITING_FIRST_DATA":
      return "Awaiting first data";
  }
}

export function freshnessBadgeVariant(
  s: FreshnessStatus
): "success" | "warning" | "destructive" | "secondary" {
  if (s === "RECENTLY_REPORTING") return "success";
  if (s === "DELAYED") return "warning";
  if (s === "NO_RECENT_DATA") return "destructive";
  return "secondary";
}

export function formatRelativeAge(capturedAt: string | null | undefined, nowMs = Date.now()): string {
  if (!capturedAt) return "—";
  const t = new Date(capturedAt).getTime();
  if (!Number.isFinite(t)) return "—";
  const sec = Math.max(0, Math.round((nowMs - t) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 48) return `${hr} h ago`;
  return `${Math.round(hr / 24)} d ago`;
}

/** Pilot hardware: temperature is not available. */
export function isValidTemperatureC(
  _temperatureC?: number | null,
  _sensorStatus?: number | null
): boolean {
  return false;
}

export function normalizeRecordQuality(raw: string | null | undefined): RecordQuality {
  const u = (raw ?? "").trim().toUpperCase();
  if (u === "FULL") return "FULL";
  if (u === "PARTIAL") return "PARTIAL";
  if (u === "TREND_ONLY" || u === "TRENDONLY" || u === "TREND-ONLY") return "TREND_ONLY";
  if (u === "REJECT" || u === "REJECTED") return "REJECT";
  return "UNKNOWN";
}

/** Null means no lower bound (All available). */
export function telemetryRangeMs(range: TelemetryRangeKey): number | null {
  switch (range) {
    case "1H":
      return 60 * 60 * 1000;
    case "6H":
      return 6 * 60 * 60 * 1000;
    case "24H":
      return 24 * 60 * 60 * 1000;
    case "7D":
      return 7 * 24 * 60 * 60 * 1000;
    case "30D":
      return 30 * 24 * 60 * 60 * 1000;
    case "ALL":
      return null;
  }
}

export const MIN_CONTIGUOUS_FFT_SAMPLES = 64;

export function fftEligibility(opts: {
  quality: RecordQuality;
  contiguousSampleCount: number;
  reconstructionOk?: boolean;
}): FftEligibility {
  const { quality, contiguousSampleCount, reconstructionOk } = opts;
  if (quality === "PARTIAL") {
    return {
      eligible: false,
      reason: "PARTIAL window — standard FFT rejected. Displayed as data-quality warning only.",
      contiguousSampleCount,
    };
  }
  if (quality === "TREND_ONLY") {
    return {
      eligible: false,
      reason: "TREND_ONLY — normal FFT unavailable (summary only).",
      contiguousSampleCount,
    };
  }
  if (quality === "REJECT") {
    return {
      eligible: false,
      reason: "REJECT — capture not usable for FFT.",
      contiguousSampleCount,
    };
  }
  if (quality === "FULL" && reconstructionOk) {
    return {
      eligible: true,
      reason: "FULL contiguous capture — experimental FFT available.",
      contiguousSampleCount,
    };
  }
  if (quality === "FULL") {
    return {
      eligible: false,
      reason: "FULL metadata but reconstruction checks failed — FFT withheld.",
      contiguousSampleCount,
    };
  }
  return {
    eligible: false,
    reason: "Record quality unknown — FFT withheld.",
    contiguousSampleCount,
  };
}

export function longestContiguousNumericRun(values: Array<number | null>): {
  start: number;
  count: number;
  segment: number[];
} {
  let bestStart = 0;
  let bestCount = 0;
  let curStart = 0;
  let curCount = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v != null && Number.isFinite(v)) {
      if (curCount === 0) curStart = i;
      curCount += 1;
      if (curCount > bestCount) {
        bestCount = curCount;
        bestStart = curStart;
      }
    } else {
      curCount = 0;
    }
  }
  const segment = values.slice(bestStart, bestStart + bestCount).filter((v): v is number => v != null);
  return { start: bestStart, count: bestCount, segment };
}
