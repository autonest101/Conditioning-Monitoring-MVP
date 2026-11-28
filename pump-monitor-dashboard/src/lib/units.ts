export type AccelUnit = "mg" | "g";

const STORAGE_KEY = "sentinel.accelUnit";
export const G_TO_MG = 1000;

export function readAccelUnit(): AccelUnit {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === "g" || v === "mg") return v;
  } catch {
    /* ignore */
  }
  return "mg";
}

export function writeAccelUnit(unit: AccelUnit): void {
  try {
    localStorage.setItem(STORAGE_KEY, unit);
  } catch {
    /* ignore */
  }
}

export function gToDisplay(g: number | null | undefined, unit: AccelUnit): number | null {
  if (g == null || !Number.isFinite(Number(g))) return null;
  const n = Number(g);
  return unit === "mg" ? n * G_TO_MG : n;
}

export function formatAccel(g: number | null | undefined, unit: AccelUnit = "mg"): string {
  const n = gToDisplay(g, unit);
  if (n == null) return "Not available";
  if (unit === "mg") return `${n.toFixed(2)} mg`;
  return `${n.toFixed(5)} g`;
}

export function formatAccelShort(g: number | null | undefined, unit: AccelUnit = "mg"): string {
  const n = gToDisplay(g, unit);
  if (n == null) return "—";
  if (unit === "mg") return n.toFixed(2);
  return n.toFixed(5);
}

export function accelUnitLabel(unit: AccelUnit): string {
  return unit === "mg" ? "mg" : "g";
}

export function isSentinelTemperature(c: number | null | undefined): boolean {
  if (c == null || !Number.isFinite(Number(c))) return true;
  return Number(c) <= -100;
}

export function formatTemperatureC(c: number | null | undefined): string {
  if (isSentinelTemperature(c)) return "Not available";
  return `${Number(c).toFixed(1)} °C`;
}

export function maskHardwareId(value: string | null | undefined, revealFull: boolean): string {
  if (!value) return "Not available";
  if (revealFull) return value;
  const s = value.trim();
  if (s.length <= 5) return "••••";
  return `••••${s.slice(-5)}`;
}
