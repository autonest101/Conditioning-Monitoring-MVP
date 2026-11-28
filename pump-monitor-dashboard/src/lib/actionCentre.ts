import { BATTERY_ATTENTION_PCT } from "../config/branding";
import type { FreshnessStatus } from "../types/telemetry";
import type { BaselineReadiness } from "./baselineReadiness";

export type ActionPriority = 1 | 2 | 3;

export type ActionItem = {
  id: string;
  priority: ActionPriority;
  assetName: string;
  assetId: string;
  category: string;
  finding: string;
  action: string;
  evidence: string;
};

export function buildActionItems(opts: {
  assetId: string;
  assetName: string;
  freshness: FreshnessStatus;
  lastReceivedAt?: string | null;
  batteryPct?: number | null;
  batteryValid?: boolean | null;
  specsComplete: boolean;
  baseline: BaselineReadiness;
  incompleteCaptures?: number;
  invalidRecent?: number;
}): ActionItem[] {
  const items: ActionItem[] = [];
  const { assetId, assetName } = opts;

  if (opts.freshness === "NO_RECENT_DATA" || opts.freshness === "AWAITING_FIRST_DATA") {
    items.push({
      id: `${assetId}-norecent`,
      priority: 1,
      assetName,
      assetId,
      category: "Monitoring",
      finding: "No recent measurements have been received.",
      action: "Check sensor operation, gateway power and internet connectivity.",
      evidence: opts.lastReceivedAt
        ? `Last received ${opts.lastReceivedAt}`
        : "No measurements on record",
    });
  }

  if (
    opts.batteryValid !== false &&
    opts.batteryPct != null &&
    Number.isFinite(opts.batteryPct) &&
    opts.batteryPct < BATTERY_ATTENTION_PCT
  ) {
    items.push({
      id: `${assetId}-battery`,
      priority: 2,
      assetName,
      assetId,
      category: "Sensor battery",
      finding: `Estimated battery ${Math.round(opts.batteryPct)}%.`,
      action: "Inspect or schedule sensor battery service.",
      evidence: `Threshold ${BATTERY_ATTENTION_PCT}%`,
    });
  }

  if (!opts.specsComplete) {
    items.push({
      id: `${assetId}-commission`,
      priority: 3,
      assetName,
      assetId,
      category: "Commissioning",
      finding: "Important equipment specifications are missing.",
      action: "Complete equipment model, rated power, rated speed and operating information.",
      evidence: "Digital equipment record incomplete",
    });
  }

  if (!opts.baseline.approved) {
    items.push({
      id: `${assetId}-baseline`,
      priority: 3,
      assetName,
      assetId,
      category: "Baseline",
      finding: opts.baseline.countReady
        ? "Collection target reached; baseline is not validated."
        : "Baseline collection pending.",
      action: "Continue representative data collection and complete engineering review.",
      evidence: opts.baseline.progressLabel,
    });
  }

  if ((opts.invalidRecent ?? 0) >= 8 || (opts.incompleteCaptures ?? 0) >= 3) {
    items.push({
      id: `${assetId}-quality`,
      priority: 2,
      assetName,
      assetId,
      category: "Data quality",
      finding: "Repeated invalid measurements or incomplete diagnostic captures.",
      action: "Inspect sensor installation or communications.",
      evidence: `Invalid summaries ${opts.invalidRecent ?? 0}; incomplete captures ${opts.incompleteCaptures ?? 0}`,
    });
  }

  const seen = new Set<string>();
  return items
    .filter((i) => {
      if (seen.has(i.id)) return false;
      seen.add(i.id);
      return true;
    })
    .sort((a, b) => a.priority - b.priority);
}
