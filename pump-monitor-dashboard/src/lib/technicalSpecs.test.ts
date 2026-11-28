import { describe, expect, it } from "vitest";
import {
  isProvisionalVerification,
  litresPerSecToM3h,
  parseTechnicalSpecs,
} from "./technicalSpecs";

const RADISSON_SPECS = {
  rated_head_m: 40,
  rated_flow_lps: 60,
  rated_flow_m3h: 216,
  pump_service: "tertiary_chilled_water",
  pump_configuration: "vertical_inline",
  specification_verification_status: "PROVISIONAL",
  actual_operating_rpm: null,
  vfd_installed: null,
};

describe("technicalSpecs", () => {
  it("returns empty values for null or empty JSON", () => {
    expect(parseTechnicalSpecs(null).ratedHeadM).toBeNull();
    expect(parseTechnicalSpecs({}).ratedFlowLps).toBeNull();
    expect(parseTechnicalSpecs(null).verificationStatus).toBeNull();
    expect(isProvisionalVerification(null)).toBe(false);
    expect(isProvisionalVerification({})).toBe(false);
  });

  it("reads the stored JSONB commissioning payload without a table column", () => {
    const s = parseTechnicalSpecs(RADISSON_SPECS);
    expect(s.ratedFlowLps).toBe(60);
    expect(s.ratedFlowM3h).toBe(216);
    expect(s.ratedHeadM).toBe(40);
    expect(s.verificationStatus).toBe("PROVISIONAL");
    expect(s.pumpService).toBe("tertiary_chilled_water");
    expect(s.pumpConfiguration).toBe("vertical_inline");
    expect(isProvisionalVerification(RADISSON_SPECS)).toBe(true);
  });

  it("converts L/s to m³/h only when m³/h is absent", () => {
    const s = parseTechnicalSpecs({
      rated_flow_l_s: 12.5,
      rated_head_m: 18,
    });
    expect(s.ratedFlowLps).toBeCloseTo(12.5, 6);
    expect(s.ratedFlowM3h).toBeCloseTo(litresPerSecToM3h(12.5), 6);
    expect(s.ratedHeadM).toBe(18);
    expect(isProvisionalVerification({ rated_head_m: 18 })).toBe(false);
  });
});
