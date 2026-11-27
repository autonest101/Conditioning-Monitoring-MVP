/**
 * Rule-based mapping from FFT peak bins to likely failure modes (approximate).
 * Not a full DSP pipeline — bin index proxies frequency when true sample rate is unknown.
 */
export type PeakLabel = {
  bin: number;
  approxHz: number;
  magnitude: number;
  failureType: string;
  note: string;
};

/** Assume effective mapping: bin k → Hz ≈ k * (nyquist / nBins) with nominal Nyquist 500 Hz for display. */
function binToApproxHz(bin: number, nBins: number, nyquistHz = 500): number {
  if (nBins <= 0) return 0;
  return (bin / nBins) * nyquistHz;
}

function classifyHz(hz: number): { failureType: string; note: string } {
  if (hz < 15) {
    return {
      failureType: "Imbalance / low-frequency response",
      note: "Energy below ~15 Hz often aligns with rotor imbalance or structural resonance.",
    };
  }
  if (hz < 80) {
    return {
      failureType: "Misalignment / coupling",
      note: "Mid-band peaks can indicate shaft misalignment or coupling issues.",
    };
  }
  if (hz < 300) {
    return {
      failureType: "Bearing (BPFI/BPFO band)",
      note: "Higher-frequency peaks may track bearing defect frequencies (rule-based band).",
    };
  }
  return {
    failureType: "Cavitation / fluid / broad-band excitation",
    note: "Very high-frequency emphasis can suggest cavitation or turbulent flow (heuristic).",
  };
}

/** Find local maxima in magnitude spectrum (skip DC). */
export function findPeaks(magnitudes: number[], maxPeaks = 5): { bin: number; magnitude: number }[] {
  if (magnitudes.length < 3) return [];
  const peaks: { bin: number; magnitude: number }[] = [];
  for (let i = 1; i < magnitudes.length - 1; i++) {
    const v = magnitudes[i] ?? 0;
    if (v >= (magnitudes[i - 1] ?? 0) && v > (magnitudes[i + 1] ?? 0) && v > 0) {
      peaks.push({ bin: i, magnitude: v });
    }
  }
  peaks.sort((a, b) => b.magnitude - a.magnitude);
  return peaks.slice(0, maxPeaks);
}

export function labelPeaks(magnitudes: number[]): PeakLabel[] {
  const n = magnitudes.length;
  return findPeaks(magnitudes).map((p) => {
    const approxHz = binToApproxHz(p.bin, Math.max(1, n));
    const { failureType, note } = classifyHz(approxHz);
    return {
      bin: p.bin,
      approxHz,
      magnitude: p.magnitude,
      failureType,
      note,
    };
  });
}
