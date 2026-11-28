import { describe, expect, it } from "vitest";
import { formatMachineType } from "./domainLabels";

describe("formatMachineType", () => {
  it("formats snake_case machine types for display", () => {
    expect(formatMachineType("centrifugal_pump")).toBe("Centrifugal Pump");
    expect(formatMachineType("ahu")).toBe("Ahu");
  });

  it("returns Not recorded for empty values", () => {
    expect(formatMachineType(null)).toBe("Not recorded");
    expect(formatMachineType("  ")).toBe("Not recorded");
  });
});
