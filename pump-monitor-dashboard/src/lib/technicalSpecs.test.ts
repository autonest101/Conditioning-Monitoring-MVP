import { describe, expect, it } from "vitest";
import {
  isProvisionalVerification,
  litresPerSecToM3h,
  parseTechnicalSpecs,
} from "./technicalSpecs";

describe("technicalSpecs", () => {
  it("returns empty values for null or empty JSON", () => {
    expect(parseTechnicalSpecs(null).ratedHeadM).toBeNull();
    expect(parseTechnicalSpecs({}).ratedFlowLps).toBeNull();
  });

  it("reads flow and head and converts L/s to m³/h", () => {
    const s = parseTechnicalSpecs({
      rated_flow_l_s: 12.5,
      rated_head_m: 18,
    });
    expect(s.ratedFlowLps).toBeCloseTo(12.5, 6);
    expect(s.ratedFlowM3h).toBeCloseTo(litresPerSecToM3h(12.5), 6);
    expect(s.ratedHeadM).toBe(18);
  });

  it("does not treat missing verification as provisional", () => {
    expect(isProvisionalVerification(null, {})).toBe(false);
    expect(isProvisionalVerification("PROVISIONAL", {})).toBe(true);
    expect(
      isProvisionalVerification(null, { specification_verification_status: "PROVISIONAL" })
    ).toBe(true);
  });
});
