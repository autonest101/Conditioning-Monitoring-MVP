import { fft } from "fft-js";

export function nextPow2(n: number): number {
  if (n <= 1) return 1;
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/** Length actually used by `computeFFT` after zero-padding (NFFT). */
export function fftLength(signalLength: number): number {
  if (signalLength <= 0) return 0;
  return nextPow2(signalLength);
}

export function removeMean(signal: number[]): number[] {
  if (signal.length === 0) return [];
  const mean = signal.reduce((a, b) => a + b, 0) / signal.length;
  return signal.map((v) => v - mean);
}

/**
 * Convert FFT bin index to Hz.
 * frequencyHz = binIndex * Fs / NFFT
 * where NFFT is the padded length used by `computeFFT`.
 */
export function binIndexToHz(
  binIndex: number,
  sampleRateHz: number,
  nfft: number
): number {
  if (nfft <= 0 || sampleRateHz <= 0) return 0;
  return (binIndex * sampleRateHz) / nfft;
}

// Convert vibration array → frequency domain
export function computeFFT(signal: number[]) {
  if (signal.length === 0) return [];
  // fft-js Cooley–Tukey expects length that is a power of 2; pad with zeros.
  const target = nextPow2(signal.length);
  const padded =
    signal.length === target ? signal : [...signal, ...Array(target - signal.length).fill(0)];
  const phasors = fft(padded);

  const magnitudes = phasors.map((p: [number, number]) =>
    Math.sqrt(p[0] * p[0] + p[1] * p[1])
  );

  return magnitudes;
}

// Get dominant frequency (bin index). Skips bin 0 (DC / mean) when possible — it often dominates stationary RMS series.
export function getPeakFrequency(magnitudes: number[]) {
  if (magnitudes.length <= 1) {
    return magnitudes.length === 1 ? 0 : 0;
  }
  const slice = magnitudes.slice(1);
  let max = 0;
  let index = 1;
  slice.forEach((val, j) => {
    const i = j + 1;
    if (val > max) {
      max = val;
      index = i;
    }
  });
  return index;
}

