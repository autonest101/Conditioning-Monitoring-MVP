/** Read equipment-specific values from pumps.technical_specs JSONB without showing raw JSON. */

export type TechnicalSpecs = Record<string, unknown>;

function asRecord(raw: unknown): TechnicalSpecs {
  if (raw == null) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as TechnicalSpecs)
        : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === "object" && !Array.isArray(raw)) return raw as TechnicalSpecs;
  return {};
}

function num(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(String(raw).trim());
  return Number.isFinite(n) ? n : null;
}

function firstNum(spec: TechnicalSpecs, keys: string[]): number | null {
  for (const k of keys) {
    if (k in spec) {
      const n = num(spec[k]);
      if (n != null) return n;
    }
  }
  return null;
}

function str(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  return s.length ? s : null;
}

/** L/s × 3.6 = m³/h */
export function litresPerSecToM3h(lps: number): number {
  return lps * 3.6;
}

export function m3hToLitresPerSec(m3h: number): number {
  return m3h / 3.6;
}

export function parseTechnicalSpecs(raw: unknown): {
  ratedFlowLps: number | null;
  ratedFlowM3h: number | null;
  ratedHeadM: number | null;
  verificationStatus: string | null;
  pumpService: string | null;
  pumpConfiguration: string | null;
} {
  const spec = asRecord(raw);
  let lps = firstNum(spec, [
    "rated_flow_lps",
    "rated_flow_l_s",
    "flow_lps",
    "flow_l_s",
    "rated_flow_ls",
  ]);
  let m3h = firstNum(spec, [
    "rated_flow_m3h",
    "rated_flow_m3_h",
    "flow_m3h",
    "rated_flow_m3h_h",
  ]);
  if (lps == null && m3h != null) lps = m3hToLitresPerSec(m3h);
  if (m3h == null && lps != null) m3h = litresPerSecToM3h(lps);
  return {
    ratedFlowLps: lps,
    ratedFlowM3h: m3h,
    ratedHeadM: firstNum(spec, ["rated_head_m", "head_m", "rated_head"]),
    verificationStatus: str(spec.specification_verification_status),
    pumpService: str(spec.pump_service),
    pumpConfiguration: str(spec.pump_configuration),
  };
}

export function isProvisionalVerification(specsRaw: unknown): boolean {
  const status = (parseTechnicalSpecs(specsRaw).verificationStatus ?? "").trim().toUpperCase();
  return status === "PROVISIONAL";
}
