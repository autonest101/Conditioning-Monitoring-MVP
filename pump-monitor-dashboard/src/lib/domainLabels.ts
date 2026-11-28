/** Presentation-layer labels. Database table and column names stay unchanged. */

export const LABELS = {
  organization: "Organization",
  assetGroup: "Asset Group",
  assetGroups: "Asset groups",
  allAssetGroups: "All asset groups",
  asset: "Asset",
  assets: "Assets",
  allAssets: "All assets",
  assetInformation: "Asset information",
  assetSpecifications: "Asset specifications",
  sensor: "Sensor",
  sensorId: "Sensor ID",
  gateway: "Gateway",
  diagnosticCapture: "Diagnostic capture",
  timeWaveform: "Time waveform",
  frequencySpectrum: "Frequency spectrum (FFT)",
  dataConnectivity: "Data connectivity",
  alertsAndEvents: "Alerts",
  notRecorded: "Not recorded",
  notVerified: "Not verified",
} as const;

export const ASSET_CATEGORY_OPTIONS = [
  "Pumps",
  "Motors",
  "Fans",
  "Compressors",
  "Gearboxes",
  "Chillers",
  "AHUs",
  "Other rotating equipment",
] as const;

export function formatMachineType(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  if (!v) return "Not recorded";
  return v
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(" ");
}

export function displayAssetCategory(raw: string | null | undefined): string {
  return formatMachineType(raw);
}

export function displayOrNA(raw: string | number | null | undefined): string {
  if (raw == null) return "Not recorded";
  const s = String(raw).trim();
  return s.length ? s : "Not recorded";
}
