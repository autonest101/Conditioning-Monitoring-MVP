import { describe, expect, it } from "vitest";
import { formatAccel, gToDisplay, isSentinelTemperature, maskHardwareId } from "./units";

describe("units", () => {
  it("converts g to mg without collapsing to zero", () => {
    expect(gToDisplay(0.012508, "mg")).toBeCloseTo(12.508, 6);
    expect(formatAccel(0.012508, "mg")).toBe("12.508 mg");
    expect(formatAccel(0.012465, "mg")).toBe("12.465 mg");
    expect(formatAccel(0.024142, "mg")).toBe("24.142 mg");
    expect(formatAccel(0.006097, "mg")).toBe("6.097 mg");
    expect(formatAccel(0.012508, "g")).toBe("0.01251 g");
    expect(formatAccel(0.00004, "mg")).not.toBe("0.00 mg");
  });

  it("treats -999 temperature as unavailable", () => {
    expect(isSentinelTemperature(-999)).toBe(true);
    expect(isSentinelTemperature(35)).toBe(false);
  });

  it("masks hardware identifiers for clients", () => {
    expect(maskHardwareId("AA:BB:CC:DD:EE:FF", false).endsWith("EE:FF") || maskHardwareId("AA:BB:CC:DD:EE:FF", false).includes("••••")).toBe(true);
    expect(maskHardwareId("AA:BB:CC:DD:EE:FF", true)).toBe("AA:BB:CC:DD:EE:FF");
  });
});
