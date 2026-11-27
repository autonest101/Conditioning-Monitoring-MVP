export type MechanicalCondition =
  | "NOT_ASSESSED"
  | "BASELINE_LEARNING"
  | "NORMAL"
  | "ATTENTION_REQUIRED"
  | "CRITICAL";

export type OperatingState = "RUNNING" | "STOPPED" | "UNKNOWN";

export type SignalCompleteness = "COMPLETE" | "INCOMPLETE" | "INVALID" | "UNKNOWN";

/**
 * Pilot: no validated “Normal / Attention / Critical” mechanical assessment.
 * Stored pump.status is not treated as a health score.
 */
export function mechanicalConditionForPilot(_validSampleCount: number): MechanicalCondition {
  return "BASELINE_LEARNING";
}

export function mechanicalConditionLabel(c: MechanicalCondition): string {
  switch (c) {
    case "NOT_ASSESSED":
      return "Not assessed";
    case "BASELINE_LEARNING":
      return "Baseline learning";
    case "NORMAL":
      return "Normal";
    case "ATTENTION_REQUIRED":
      return "Attention required";
    case "CRITICAL":
      return "Critical";
  }
}

export function operatingStateLabel(s: OperatingState): string {
  if (s === "RUNNING") return "Running (verified)";
  if (s === "STOPPED") return "Stopped (verified)";
  return "Unknown";
}

export function completenessFromCapture(opts: {
  quality: string | null | undefined;
  received?: number | null;
  expected?: number | null;
}): SignalCompleteness {
  const q = (opts.quality ?? "").toUpperCase();
  if (q === "FULL" && (opts.expected == null || opts.received === opts.expected)) return "COMPLETE";
  if (q === "PARTIAL") return "INCOMPLETE";
  if (q === "REJECT" || q === "REJECTED") return "INVALID";
  if (!q) return "UNKNOWN";
  return "INCOMPLETE";
}

export function completenessLabel(s: SignalCompleteness): string {
  switch (s) {
    case "COMPLETE":
      return "Complete";
    case "INCOMPLETE":
      return "Incomplete";
    case "INVALID":
      return "Invalid";
    case "UNKNOWN":
      return "Unknown";
  }
}
