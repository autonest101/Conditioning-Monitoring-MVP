import { describe, expect, it } from "vitest";
import {
  computeMultiAxisSpectrum,
  extractChunks,
  isValidVibrationSummary,
  isWaveformFlagValid,
  oneSidedAmplitudeSpectrum,
  parseRawPayloadJson,
  reconstructWaveform,
  syntheticSine,
} from "./signalProcessing";

describe("signalProcessing", () => {
  it("parses serialized JSON strings", () => {
    const obj = parseRawPayloadJson('{"chunks":[]}');
    expect(obj).toEqual({ chunks: [] });
  });

  it("rejects invalid JSON", () => {
    expect(parseRawPayloadJson("not-json")).toBeNull();
  });

  it("treats sensor_status bit 1 (mask 2) as waveform-valid", () => {
    expect(isWaveformFlagValid(2)).toBe(true);
    expect(isWaveformFlagValid(3)).toBe(true);
    expect(isWaveformFlagValid(1)).toBe(false);
    expect(isWaveformFlagValid(0)).toBe(false);
    expect(isWaveformFlagValid(null)).toBe(false);
  });

  it("does not treat invalid zeros as stopped machinery", () => {
    expect(isValidVibrationSummary(0, 0, 0)).toBe(false);
    expect(isValidVibrationSummary(0, 0, 2)).toBe(true);
    expect(isValidVibrationSummary(null, 0.1, 2)).toBe(false);
  });

  it("rejects duplicate chunk indexes", () => {
    const chunks = [
      ...Array.from({ length: 12 }, (_, i) => ({
        index: i,
        samples: Array.from({ length: 10 }, () => [1, 2, 3]),
      })),
      { index: 3, samples: Array.from({ length: 10 }, () => [9, 9, 9]) },
    ];
    const r = reconstructWaveform({
      payload: { chunks },
      recordQuality: "FULL",
      expectedChunks: 12,
      nominalCount: 120,
      sensorStatus: 2,
    });
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.toLowerCase().includes("duplicate"))).toBe(true);
  });

  it("detects missing chunks and rejects FFT", () => {
    const chunks = [];
    for (let i = 0; i < 11; i++) {
      chunks.push({
        index: i,
        samples: Array.from({ length: 10 }, () => [1, 2, 3]),
      });
    }
    const r = reconstructWaveform({
      payload: { chunks },
      recordQuality: "FULL",
      expectedChunks: 12,
      nominalCount: 120,
      sensorStatus: 2,
    });
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.includes("Missing chunk"))).toBe(true);
  });

  it("reconstructs FULL 12×10 XYZ integer chunks", () => {
    const chunks = Array.from({ length: 12 }, (_, i) => ({
      index: i,
      samples: Array.from({ length: 10 }, () => [1000, 0, 0]),
    }));
    const r = reconstructWaveform({
      payload: { chunks },
      recordQuality: "FULL",
      expectedChunks: 12,
      nominalCount: 120,
      sensorStatus: 2,
    });
    expect(r.ok).toBe(true);
    expect(r.gX).toHaveLength(120);
    expect(r.meanG.x).toBeCloseTo(1, 6);
    expect(r.dynamicX.every((v) => Math.abs(v) < 1e-9)).toBe(true);
  });

  it("extracts chunk samples arrays", () => {
    const chunks = extractChunks({
      chunks: [{ index: 0, samples: [[1, 2, 3], [4, 5, 6]] }],
    });
    expect(chunks[0]?.samples).toHaveLength(2);
  });

  it("removes DC before spectral peak (25 Hz)", () => {
    const sig = syntheticSine({ hz: 25, dc: 5, amplitude: 1 });
    const spec = oneSidedAmplitudeSpectrum(
      sig.map((v) => v - sig.reduce((a, b) => a + b, 0) / sig.length),
      200
    );
    expect(spec.dfHz).toBeCloseTo(200 / 120, 6);
    expect(spec.nyquistHz).toBeCloseTo(100, 6);
    let peakHz = 0;
    let peakA = -1;
    for (let i = 1; i < spec.amplitude.length; i++) {
      if ((spec.amplitude[i] ?? 0) > peakA) {
        peakA = spec.amplitude[i] ?? 0;
        peakHz = spec.hz[i] ?? 0;
      }
    }
    expect(peakHz).toBeCloseTo(25, 0);
  });

  it("identifies 50 Hz dominant peak", () => {
    const sig = syntheticSine({ hz: 50, amplitude: 1, dc: 0 });
    const spec = oneSidedAmplitudeSpectrum(sig, 200);
    let peakHz = 0;
    let peakA = -1;
    for (let i = 1; i < spec.amplitude.length; i++) {
      if ((spec.amplitude[i] ?? 0) > peakA) {
        peakA = spec.amplitude[i] ?? 0;
        peakHz = spec.hz[i] ?? 0;
      }
    }
    expect(peakHz).toBeCloseTo(50, 0);
  });

  it("rejects PARTIAL quality for standard reconstruction ok", () => {
    const chunks = Array.from({ length: 12 }, (_, i) => ({
      index: i,
      samples: Array.from({ length: 10 }, () => [1, 2, 3]),
    }));
    const r = reconstructWaveform({
      payload: { chunks },
      recordQuality: "PARTIAL",
      expectedChunks: 12,
      sensorStatus: 2,
    });
    expect(r.ok).toBe(false);
  });

  it("rejects incorrect sample count", () => {
    const chunks = Array.from({ length: 12 }, (_, i) => ({
      index: i,
      samples: Array.from({ length: 9 }, () => [1, 2, 3]),
    }));
    const r = reconstructWaveform({
      payload: { chunks },
      recordQuality: "FULL",
      expectedChunks: 12,
      nominalCount: 120,
      sensorStatus: 2,
    });
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.toLowerCase().includes("sample count"))).toBe(true);
  });

  it("rejects invalid sensor status even with FULL chunks", () => {
    const chunks = Array.from({ length: 12 }, (_, i) => ({
      index: i,
      samples: Array.from({ length: 10 }, () => [1, 2, 3]),
    }));
    const r = reconstructWaveform({
      payload: { chunks },
      recordQuality: "FULL",
      expectedChunks: 12,
      sensorStatus: 1,
    });
    expect(r.ok).toBe(false);
  });

  it("rejects malformed samples", () => {
    const r = reconstructWaveform({
      payload: { chunks: [{ index: 0, samples: [[1, 2]] }] },
      recordQuality: "FULL",
      expectedChunks: 1,
      nominalCount: 1,
      sensorStatus: 2,
    });
    expect(r.ok).toBe(false);
  });

  it("computes combined RMS, peak and crest; zero RMS has zero crest", () => {
    const n = 4;
    const chunks = [
      {
        index: 0,
        samples: [
          [0, 0, 1000],
          [0, 0, 1000],
          [0, 0, 1000],
          [0, 0, 1000],
        ],
      },
    ];
    const r = reconstructWaveform({
      payload: { chunks },
      recordQuality: "FULL",
      expectedChunks: 1,
      nominalCount: n,
      sampleRateHz: 200,
      sensorStatus: 2,
    });
    expect(r.ok).toBe(true);
    expect(r.combinedRms).toBeCloseTo(0, 9);
    expect(r.vectorPeak).toBeCloseTo(0, 9);
    expect(r.crestFactor).toBe(0);
  });

  it("does not double Nyquist bin", () => {
    const n = 8;
    const fs = 8;
    const spec = oneSidedAmplitudeSpectrum(Array.from({ length: n }, () => 1), fs);
    expect(spec.nyquistHz).toBe(4);
    expect(spec.hz.at(-1)).toBeCloseTo(4, 6);
  });

  it("Hann coherent-gain sine amplitude is near 1 at 25 Hz", () => {
    const sig = syntheticSine({ hz: 25, amplitude: 1, dc: 0 });
    const mean = sig.reduce((a, b) => a + b, 0) / sig.length;
    const spec = oneSidedAmplitudeSpectrum(
      sig.map((v) => v - mean),
      200
    );
    let peakA = -1;
    let peakHz = 0;
    for (let i = 1; i < spec.amplitude.length; i++) {
      if ((spec.amplitude[i] ?? 0) > peakA) {
        peakA = spec.amplitude[i] ?? 0;
        peakHz = spec.hz[i] ?? 0;
      }
    }
    expect(peakHz).toBeCloseTo(25, 0);
    expect(peakA).toBeGreaterThan(0.7);
    expect(peakA).toBeLessThan(1.3);
  });

  it("supports other sample rates and counts", () => {
    const spec = oneSidedAmplitudeSpectrum(
      syntheticSine({ hz: 10, n: 64, fs: 128 }),
      128
    );
    expect(spec.n).toBe(64);
    expect(spec.dfHz).toBeCloseTo(2, 6);
    expect(spec.nyquistHz).toBe(64);
  });

  it("combined spectrum length matches per-axis bins", () => {
    const x = syntheticSine({ hz: 25 });
    const y = syntheticSine({ hz: 25, amplitude: 0.2 });
    const z = syntheticSine({ hz: 10, amplitude: 0.1 });
    const m = computeMultiAxisSpectrum(x, y, z, 200);
    expect(m.combined.amplitude.length).toBe(m.x.amplitude.length);
    expect(m.x.n).toBe(120);
  });
});
