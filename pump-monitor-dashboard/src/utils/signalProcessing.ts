/** ADXL362 ±2 g typical scale for this pilot hardware. */
export const ADXL362_G_PER_COUNT = 0.001;

/** sensor_status bit 1 (value 2) marks a valid waveform. */
export const WAVEFORM_VALID_MASK = 2;

export const DEFAULT_SAMPLE_RATE_HZ = 200;
export const DEFAULT_NOMINAL_SAMPLES = 120;

export type XyzTriple = { x: number; y: number; z: number };

export type ParsedChunk = {
  index: number;
  samples: XyzTriple[];
};

export type WaveformReconstruction = {
  ok: boolean;
  errors: string[];
  sampleRateHz: number;
  nominalCount: number;
  countsX: number[];
  countsY: number[];
  countsZ: number[];
  gX: number[];
  gY: number[];
  gZ: number[];
  meanG: XyzTriple;
  dynamicX: number[];
  dynamicY: number[];
  dynamicZ: number[];
  timeMs: number[];
  rmsX: number;
  rmsY: number;
  rmsZ: number;
  combinedRms: number;
  vectorPeak: number;
  peakToPeakX: number;
  peakToPeakY: number;
  peakToPeakZ: number;
  crestFactor: number;
  staticGravityMagnitude: number;
  receivedChunks: number;
  expectedChunks: number;
};

export type SpectrumPeak = {
  hz: number;
  amplitude: number;
  bin: number;
};

export type AxisSpectrum = {
  hz: number[];
  amplitude: number[];
  dfHz: number;
  nyquistHz: number;
  n: number;
};

export type MultiAxisSpectrum = {
  x: AxisSpectrum;
  y: AxisSpectrum;
  z: AxisSpectrum;
  combined: AxisSpectrum;
  peaks: { x: SpectrumPeak[]; y: SpectrumPeak[]; z: SpectrumPeak[]; combined: SpectrumPeak[] };
};

export function isWaveformFlagValid(sensorStatus: number | null | undefined): boolean {
  if (sensorStatus == null || !Number.isFinite(Number(sensorStatus))) return false;
  return (Number(sensorStatus) & WAVEFORM_VALID_MASK) === WAVEFORM_VALID_MASK;
}

/**
 * Valid summary vibration: waveform-valid flag and finite non-sentinel values.
 * Zero is not treated as “machine stopped” when the waveform flag is invalid.
 */
export function isValidVibrationSummary(
  rms: number | null | undefined,
  peak: number | null | undefined,
  sensorStatus: number | null | undefined
): boolean {
  if (!isWaveformFlagValid(sensorStatus)) return false;
  if (rms == null || peak == null) return false;
  if (!Number.isFinite(rms) || !Number.isFinite(peak)) return false;
  return true;
}

export function parseRawPayloadJson(raw: unknown): Record<string, unknown> | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  return null;
}

function asTriple(v: unknown): XyzTriple | null {
  if (Array.isArray(v) && v.length >= 3) {
    const x = Number(v[0]);
    const y = Number(v[1]);
    const z = Number(v[2]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) return { x, y, z };
    return null;
  }
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const x = Number(o.x ?? o.X ?? o.ax);
    const y = Number(o.y ?? o.Y ?? o.ay);
    const z = Number(o.z ?? o.Z ?? o.az);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) return { x, y, z };
  }
  return null;
}

export function extractChunks(payload: Record<string, unknown>): ParsedChunk[] {
  const arr = payload.chunks ?? payload.chunk;
  if (!Array.isArray(arr)) return [];
  const out: ParsedChunk[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const index = Number(rec.index ?? rec.chunk_index ?? rec.i);
    if (!Number.isFinite(index)) continue;
    const samplesRaw = rec.samples ?? rec.data;
    const samples: XyzTriple[] = [];
    if (Array.isArray(samplesRaw)) {
      for (const s of samplesRaw) {
        const t = asTriple(s);
        if (t) samples.push(t);
      }
    }
    out.push({ index: Math.trunc(index), samples });
  }
  return out;
}

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function rms(xs: number[]): number {
  if (xs.length === 0) return 0;
  return Math.sqrt(xs.reduce((a, b) => a + b * b, 0) / xs.length);
}

function peakToPeak(xs: number[]): number {
  if (xs.length === 0) return 0;
  return Math.max(...xs) - Math.min(...xs);
}

export function reconstructWaveform(opts: {
  payload: unknown;
  recordQuality: string | null | undefined;
  expectedChunks: number | null | undefined;
  nominalCount?: number;
  sampleRateHz?: number;
  sensorStatus?: number | null;
  gPerCount?: number;
}): WaveformReconstruction {
  const errors: string[] = [];
  const fs = opts.sampleRateHz && opts.sampleRateHz > 0 ? opts.sampleRateHz : DEFAULT_SAMPLE_RATE_HZ;
  const nominal = opts.nominalCount && opts.nominalCount > 0 ? opts.nominalCount : DEFAULT_NOMINAL_SAMPLES;
  const gPer = opts.gPerCount ?? ADXL362_G_PER_COUNT;
  const empty = (): WaveformReconstruction => ({
    ok: false,
    errors,
    sampleRateHz: fs,
    nominalCount: nominal,
    countsX: [],
    countsY: [],
    countsZ: [],
    gX: [],
    gY: [],
    gZ: [],
    meanG: { x: 0, y: 0, z: 0 },
    dynamicX: [],
    dynamicY: [],
    dynamicZ: [],
    timeMs: [],
    rmsX: 0,
    rmsY: 0,
    rmsZ: 0,
    combinedRms: 0,
    vectorPeak: 0,
    peakToPeakX: 0,
    peakToPeakY: 0,
    peakToPeakZ: 0,
    crestFactor: 0,
    staticGravityMagnitude: 0,
    receivedChunks: 0,
    expectedChunks: opts.expectedChunks ?? 0,
  });

  const quality = (opts.recordQuality ?? "").toUpperCase();
  if (quality && quality !== "FULL") {
    errors.push(`record_quality is ${quality} — standard FFT requires FULL.`);
  }
  if (opts.sensorStatus != null && !isWaveformFlagValid(opts.sensorStatus)) {
    errors.push("sensor_status bit 1 (mask 2) is not set — waveform not valid.");
  }

  const root = parseRawPayloadJson(opts.payload);
  if (!root) {
    errors.push("raw_payload_json is missing or not valid JSON.");
    return empty();
  }

  const chunks = extractChunks(root);
  if (chunks.length === 0) {
    errors.push("No chunks with XYZ samples found.");
    return empty();
  }

  const expected = opts.expectedChunks && opts.expectedChunks > 0
    ? opts.expectedChunks
    : Math.max(...chunks.map((c) => c.index)) + 1;

  const indexes = chunks.map((c) => c.index).sort((a, b) => a - b);
  const unique = new Set(indexes);
  if (unique.size !== indexes.length) {
    errors.push("Duplicate chunk indexes.");
  }
  for (let i = 0; i < expected; i++) {
    if (!unique.has(i)) errors.push(`Missing chunk index ${i}.`);
  }

  const byIndex = new Map<number, ParsedChunk>();
  for (const c of chunks) {
    if (!byIndex.has(c.index)) byIndex.set(c.index, c);
  }

  const countsX: number[] = [];
  const countsY: number[] = [];
  const countsZ: number[] = [];
  const sorted = [...byIndex.values()].sort((a, b) => a.index - b.index);
  for (const c of sorted) {
    for (const s of c.samples) {
      countsX.push(s.x);
      countsY.push(s.y);
      countsZ.push(s.z);
    }
  }

  if (quality === "FULL" && countsX.length !== nominal) {
    errors.push(`Reconstructed sample count ${countsX.length} ≠ nominal ${nominal}.`);
  }

  const gX = countsX.map((c) => c * gPer);
  const gY = countsY.map((c) => c * gPer);
  const gZ = countsZ.map((c) => c * gPer);
  const meanG = { x: mean(gX), y: mean(gY), z: mean(gZ) };
  const dynamicX = gX.map((v) => v - meanG.x);
  const dynamicY = gY.map((v) => v - meanG.y);
  const dynamicZ = gZ.map((v) => v - meanG.z);
  const dt = 1000 / fs;
  const timeMs = dynamicX.map((_, i) => i * dt);

  const rmsX = rms(dynamicX);
  const rmsY = rms(dynamicY);
  const rmsZ = rms(dynamicZ);
  let sumSq = 0;
  let vectorPeak = 0;
  for (let i = 0; i < dynamicX.length; i++) {
    const mag2 = dynamicX[i]! ** 2 + dynamicY[i]! ** 2 + dynamicZ[i]! ** 2;
    sumSq += mag2;
    const mag = Math.sqrt(mag2);
    if (mag > vectorPeak) vectorPeak = mag;
  }
  const combinedRms = dynamicX.length ? Math.sqrt(sumSq / dynamicX.length) : 0;
  const crestFactor = combinedRms > 0 ? vectorPeak / combinedRms : 0;
  const staticGravityMagnitude = Math.sqrt(meanG.x ** 2 + meanG.y ** 2 + meanG.z ** 2);

  const fftOk =
    errors.length === 0 &&
    quality === "FULL" &&
    unique.size === expected &&
    countsX.length === nominal;

  return {
    ok: fftOk,
    errors,
    sampleRateHz: fs,
    nominalCount: nominal,
    countsX,
    countsY,
    countsZ,
    gX,
    gY,
    gZ,
    meanG,
    dynamicX,
    dynamicY,
    dynamicZ,
    timeMs,
    rmsX,
    rmsY,
    rmsZ,
    combinedRms,
    vectorPeak,
    peakToPeakX: peakToPeak(dynamicX),
    peakToPeakY: peakToPeak(dynamicY),
    peakToPeakZ: peakToPeak(dynamicZ),
    crestFactor,
    staticGravityMagnitude,
    receivedChunks: unique.size,
    expectedChunks: expected,
  };
}

export function hannWindow(n: number): number[] {
  if (n <= 1) return Array(n).fill(1);
  const w: number[] = [];
  for (let i = 0; i < n; i++) {
    w.push(0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1))));
  }
  return w;
}

/** Exact-length DFT — does not zero-pad. */
export function dft(signal: number[]): { re: number[]; im: number[] } {
  const n = signal.length;
  const re = new Array(n).fill(0);
  const im = new Array(n).fill(0);
  for (let k = 0; k < n; k++) {
    let r = 0;
    let i = 0;
    for (let t = 0; t < n; t++) {
      const ang = (-2 * Math.PI * k * t) / n;
      const s = signal[t] ?? 0;
      r += s * Math.cos(ang);
      i += s * Math.sin(ang);
    }
    re[k] = r;
    im[k] = i;
  }
  return { re, im };
}

export function oneSidedAmplitudeSpectrum(
  signal: number[],
  sampleRateHz: number
): AxisSpectrum {
  const n = signal.length;
  const nyquistHz = sampleRateHz / 2;
  if (n === 0) {
    return { hz: [], amplitude: [], dfHz: 0, nyquistHz, n: 0 };
  }
  const w = hannWindow(n);
  const winSum = w.reduce((a, b) => a + b, 0) || 1;
  const windowed = signal.map((v, i) => v * (w[i] ?? 0));
  const { re, im } = dft(windowed);
  const nBins = Math.floor(n / 2) + 1;
  const hz: number[] = [];
  const amplitude: number[] = [];
  const dfHz = sampleRateHz / n;
  for (let k = 0; k < nBins; k++) {
    const mag = Math.hypot(re[k] ?? 0, im[k] ?? 0) / winSum;
    const doubled = k === 0 || k === n / 2 ? mag : 2 * mag;
    hz.push(k * dfHz);
    amplitude.push(doubled);
  }
  return { hz, amplitude, dfHz, nyquistHz, n };
}

export function findLocalPeaks(spec: AxisSpectrum, maxPeaks = 8): SpectrumPeak[] {
  const peaks: SpectrumPeak[] = [];
  const { hz, amplitude } = spec;
  for (let i = 1; i < amplitude.length - 1; i++) {
    const a = amplitude[i] ?? 0;
    if (a > (amplitude[i - 1] ?? 0) && a >= (amplitude[i + 1] ?? 0) && a > 0) {
      peaks.push({ hz: hz[i] ?? 0, amplitude: a, bin: i });
    }
  }
  peaks.sort((a, b) => b.amplitude - a.amplitude);
  return peaks.slice(0, maxPeaks);
}

export function computeMultiAxisSpectrum(
  dynamicX: number[],
  dynamicY: number[],
  dynamicZ: number[],
  sampleRateHz: number
): MultiAxisSpectrum {
  const x = oneSidedAmplitudeSpectrum(dynamicX, sampleRateHz);
  const y = oneSidedAmplitudeSpectrum(dynamicY, sampleRateHz);
  const z = oneSidedAmplitudeSpectrum(dynamicZ, sampleRateHz);
  const combinedAmp = x.amplitude.map((ax, i) =>
    Math.hypot(ax, y.amplitude[i] ?? 0, z.amplitude[i] ?? 0)
  );
  const combined: AxisSpectrum = {
    hz: x.hz,
    amplitude: combinedAmp,
    dfHz: x.dfHz,
    nyquistHz: x.nyquistHz,
    n: x.n,
  };
  return {
    x,
    y,
    z,
    combined,
    peaks: {
      x: findLocalPeaks(x),
      y: findLocalPeaks(y),
      z: findLocalPeaks(z),
      combined: findLocalPeaks(combined),
    },
  };
}

export function shaftHarmonicsHz(rpm: number, nyquistHz: number, maxOrder = 8): { order: number; hz: number }[] {
  if (!Number.isFinite(rpm) || rpm <= 0) return [];
  const f1 = rpm / 60;
  const out: { order: number; hz: number }[] = [];
  for (let n = 1; n <= maxOrder; n++) {
    const hz = f1 * n;
    if (hz > nyquistHz + 1e-9) break;
    out.push({ order: n, hz });
  }
  return out;
}

export function syntheticSine(opts: {
  hz: number;
  n?: number;
  fs?: number;
  amplitude?: number;
  dc?: number;
}): number[] {
  const n = opts.n ?? DEFAULT_NOMINAL_SAMPLES;
  const fs = opts.fs ?? DEFAULT_SAMPLE_RATE_HZ;
  const a = opts.amplitude ?? 1;
  const dc = opts.dc ?? 0;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    out.push(dc + a * Math.sin((2 * Math.PI * opts.hz * i) / fs));
  }
  return out;
}
