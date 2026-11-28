import { describe, expect, it } from "vitest";
import { fftEligibility } from "./telemetryStatus";
import { formatAccel } from "./units";
import { pickDefaultWindow } from "../services/supabase/rawWaveforms";
import type { SignalWindowMeta } from "../types/telemetry";

describe("sequence 10010 display geometry", () => {
  it("matches published RMS, peak, crest, Δf and Nyquist in mg", () => {
    const rmsG = 0.012465;
    const peakG = 0.024142;
    const combinedAmpG = 0.0061;
    expect(formatAccel(rmsG, "mg")).toBe("12.465 mg");
    expect(formatAccel(peakG, "mg")).toBe("24.142 mg");
    expect(peakG / rmsG).toBeCloseTo(1.94, 2);
    expect(formatAccel(combinedAmpG, "mg")).toBe("6.100 mg");
    expect(200 / 120).toBeCloseTo(1.667, 3);
    expect(200 / 2).toBe(100);
  });
});

describe("sequence 10020 FFT eligibility", () => {
  it("rejects incomplete PARTIAL captures for standard FFT", () => {
    const r = fftEligibility({
      quality: "PARTIAL",
      contiguousSampleCount: 80,
      reconstructionOk: false,
    });
    expect(r.eligible).toBe(false);
    expect(r.reason.toLowerCase()).toMatch(/partial|fft/);
  });

  it("allows FULL reconstructions only", () => {
    expect(
      fftEligibility({ quality: "FULL", contiguousSampleCount: 120, reconstructionOk: true }).eligible
    ).toBe(true);
  });
});

function meta(partial: Partial<SignalWindowMeta> & Pick<SignalWindowMeta, "id" | "recordQuality" | "sequenceNo">): SignalWindowMeta {
  return {
    tenantId: null,
    pumpId: null,
    moduleId: null,
    moduleRef: null,
    capturedAt: null,
    sampleRateHz: 200,
    sampleCount: 120,
    burstMs: 600,
    rawFilePath: null,
    receivedChunks: null,
    expectedChunks: 12,
    longestContiguousChunks: null,
    ...partial,
  };
}

describe("pickDefaultWindow", () => {
  it("selects latest FFT-eligible FULL capture, not the latest received PARTIAL", () => {
    const windows: SignalWindowMeta[] = [
      meta({
        id: "10020",
        capturedAt: "2026-11-28T12:00:00Z",
        recordQuality: "PARTIAL",
        sequenceNo: 10020,
      }),
      meta({
        id: "10010",
        capturedAt: "2026-11-28T11:00:00Z",
        recordQuality: "FULL",
        sequenceNo: 10010,
      }),
    ];
    expect(windows[0]?.sequenceNo).toBe(10020);
    expect(pickDefaultWindow(windows)?.sequenceNo).toBe(10010);
  });
});
