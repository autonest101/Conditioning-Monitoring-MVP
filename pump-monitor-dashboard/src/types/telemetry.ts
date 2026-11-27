/** UI-facing live telemetry — normalized from `module_telemetry`. */

export type LinkStatus =
  | "ONLINE"
  | "DELAYED"
  | "OFFLINE"
  | "UNKNOWN"
  | "RECENTLY_REPORTING"
  | "NO_RECENT_DATA"
  | "AWAITING_FIRST_DATA";

/** Provisional data-freshness — not physical gateway proof. */
export type FreshnessStatus =
  | "RECENTLY_REPORTING"
  | "DELAYED"
  | "NO_RECENT_DATA"
  | "AWAITING_FIRST_DATA";

export type TelemetryRangeKey = "1H" | "6H" | "24H" | "7D" | "30D" | "ALL";

export type RecordQuality = "FULL" | "PARTIAL" | "TREND_ONLY" | "REJECT" | "UNKNOWN";

export type FftAxis = "x" | "y" | "z" | "combined";

export type ModuleTelemetry = {
  id: string;
  tenantId: string | null;
  hubId: string | null;
  pumpId: string | null;
  moduleId: string | null;
  hubRef: string | null;
  moduleRef: string | null;
  pumpRef: string | null;
  sequenceNo: number | null;
  moduleMac: string | null;
  hub1Mac: string | null;
  hub2Mac: string | null;
  rfRssiDbm: number | null;
  rfChannel: number | null;
  capturedAt: string;
  sampleRateHz: number | null;
  sampleCount: number | null;
  burstMs: number | null;
  sensorStatus: number | null;
  axMeanG: number | null;
  ayMeanG: number | null;
  azMeanG: number | null;
  vibrationRmsG: number | null;
  peakG: number | null;
  temperatureC: number | null;
  batteryV: number | null;
  batteryPct: number | null;
  batteryValid: boolean | null;
  ingestSource: string | null;
  createdAt: string | null;
};

export type TelemetryTrendPoint = {
  capturedAt: string;
  rmsG: number | null;
  peakG: number | null;
  sequenceNo: number | null;
  sensorStatus: number | null;
  valid: boolean;
};

export type SignalWindowMeta = {
  id: string;
  tenantId: string | null;
  pumpId: string | null;
  moduleId: string | null;
  moduleRef: string | null;
  sequenceNo: number | null;
  capturedAt: string | null;
  sampleRateHz: number | null;
  sampleCount: number | null;
  burstMs: number | null;
  rawFilePath: string | null;
  recordQuality: RecordQuality;
  receivedChunks: number | null;
  expectedChunks: number | null;
  longestContiguousChunks: number | null;
  rawPayloadJson?: unknown;
  sensorStatus?: number | null;
};

export type RawSample = {
  sampleIndex: number;
  timeMs: number;
  x: number | null;
  y: number | null;
  z: number | null;
};

export type RawWaveform = {
  sequence: number | null;
  sampleRateHz: number;
  nominalSampleCount: number | null;
  capturedAt: string | null;
  recordQuality: RecordQuality;
  receivedChunks: number | null;
  expectedChunks: number | null;
  longestContiguousChunks: number | null;
  samples: RawSample[];
  parseNotes: string[];
  /** Top-level JSON keys seen in the Storage object (debug / contract discovery). */
  discoveredKeys: string[];
};

export type FftEligibility = {
  eligible: boolean;
  reason: string;
  contiguousSampleCount: number;
};
