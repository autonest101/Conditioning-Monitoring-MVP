import {
  BASELINE_OBSERVATION_DAYS,
  BASELINE_VALID_MEASUREMENTS,
} from "../config/branding";

export type AssessmentState =
  | "NOT_ASSESSED"
  | "BASELINE_LEARNING"
  | "BASELINE_ESTABLISHED"
  | "DEVIATION_DETECTED"
  | "ATTENTION_REQUIRED";

export type BaselineReadiness = {
  state: AssessmentState;
  validCount: number;
  targetCount: number;
  observationDays: number | null;
  targetDays: number;
  countReady: boolean;
  durationReady: boolean;
  specsComplete: boolean;
  approved: boolean;
  progressLabel: string;
  outstanding: string[];
};

export function assessmentLabel(s: AssessmentState): string {
  switch (s) {
    case "NOT_ASSESSED":
      return "Not assessed";
    case "BASELINE_LEARNING":
      return "Baseline learning";
    case "BASELINE_ESTABLISHED":
      return "Baseline established";
    case "DEVIATION_DETECTED":
      return "Deviation detected";
    case "ATTENTION_REQUIRED":
      return "Attention required";
  }
}

export function evaluateBaseline(opts: {
  validCount: number;
  firstValidAt?: string | null;
  lastValidAt?: string | null;
  specsComplete?: boolean;
  approvedBaseline?: boolean;
  nowMs?: number;
}): BaselineReadiness {
  const targetCount = BASELINE_VALID_MEASUREMENTS;
  const targetDays = BASELINE_OBSERVATION_DAYS;
  const validCount = Math.max(0, opts.validCount);
  let observationDays: number | null = null;
  if (opts.firstValidAt) {
    const t0 = new Date(opts.firstValidAt).getTime();
    const t1 = opts.lastValidAt ? new Date(opts.lastValidAt).getTime() : (opts.nowMs ?? Date.now());
    if (Number.isFinite(t0) && Number.isFinite(t1) && t1 >= t0) {
      observationDays = (t1 - t0) / 86_400_000;
    }
  }
  const countReady = validCount >= targetCount;
  const durationReady = observationDays != null && observationDays >= targetDays;
  const specsComplete = Boolean(opts.specsComplete);
  const approved = Boolean(opts.approvedBaseline);
  const outstanding: string[] = [];
  if (validCount === 0) outstanding.push("No valid measurements yet");
  else if (!countReady) outstanding.push(`${validCount} of ${targetCount} valid measurements`);
  if (!durationReady) {
    const d = observationDays == null ? 0 : Math.floor(observationDays);
    outstanding.push(`${d} of ${targetDays} observation days`);
  }
  if (!specsComplete) outstanding.push("Operating speed and equipment data not recorded");
  if (!approved) outstanding.push("Engineering review not recorded");

  let state: AssessmentState = "BASELINE_LEARNING";
  if (validCount === 0) state = "NOT_ASSESSED";
  if (approved) state = "BASELINE_ESTABLISHED";

  return {
    state,
    validCount,
    targetCount,
    observationDays,
    targetDays,
    countReady,
    durationReady,
    specsComplete,
    approved,
    progressLabel: `${validCount} of ${targetCount} valid measurements collected`,
    outstanding,
  };
}
