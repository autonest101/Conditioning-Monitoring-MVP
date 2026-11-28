import { describe, expect, it } from "vitest";
import { buildActionItems } from "./actionCentre";
import { evaluateBaseline } from "./baselineReadiness";

describe("actionCentre", () => {
  it("prioritizes missing measurements", () => {
    const baseline = evaluateBaseline({ validCount: 12, specsComplete: false });
    const items = buildActionItems({
      assetId: "a1",
      assetName: "Pump",
      freshness: "NO_RECENT_DATA",
      lastReceivedAt: "2026-01-01",
      specsComplete: false,
      baseline,
    });
    expect(items[0]?.category).toBe("Monitoring");
    expect(items.some((i) => i.category === "Baseline")).toBe(true);
  });

  it("ignores invalid battery", () => {
    const baseline = evaluateBaseline({ validCount: 12, specsComplete: true });
    const items = buildActionItems({
      assetId: "a1",
      assetName: "Pump",
      freshness: "RECENTLY_REPORTING",
      batteryPct: 5,
      batteryValid: false,
      specsComplete: true,
      baseline,
    });
    expect(items.some((i) => i.category === "Sensor battery")).toBe(false);
  });
});

describe("baselineReadiness", () => {
  it("does not auto-establish baseline at 288 samples", () => {
    const r = evaluateBaseline({
      validCount: 288,
      firstValidAt: new Date(Date.now() - 8 * 86_400_000).toISOString(),
      specsComplete: true,
      approvedBaseline: false,
    });
    expect(r.countReady).toBe(true);
    expect(r.state).toBe("BASELINE_LEARNING");
    expect(r.approved).toBe(false);
    const items = buildActionItems({
      assetId: "a1",
      assetName: "Pump",
      freshness: "RECENTLY_REPORTING",
      specsComplete: true,
      baseline: r,
    });
    expect(items.find((i) => i.category === "Baseline")?.finding).toMatch(
      /not validated/i
    );
  });

  it("uses not assessed when no valid measurements", () => {
    expect(evaluateBaseline({ validCount: 0 }).state).toBe("NOT_ASSESSED");
  });
});
