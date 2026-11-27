/**
 * Multi-tenant scope:
 * - SaaS: Supabase Auth + app_users → runtime tenant (strict `tenant_id` filter).
 * - Legacy dev: `VITE_TENANT_ID` + optional `tenant_id IS NULL` rows via `.or(...)`.
 */
export {
  getEffectiveTenantId,
  getEffectiveRole,
  applyTenantFilter,
  tenantIdForWrite,
  isAuthBackedTenant,
  tenantOrUnscopedOrFilterString,
} from "./tenantQuery";

import { getEffectiveTenantId } from "./tenantQuery";

/** @deprecated Prefer getEffectiveTenantId() — includes auth-backed tenant. */
export const TENANT_ID = (
  import.meta.env.VITE_TENANT_ID as string | undefined
)?.trim() ?? "";

export function getLegacyEnvTenantId(): string {
  return TENANT_ID;
}

/** Neutral copy for empty states (no env-var names in product UI). */
export const WORKSPACE_EMPTY_MESSAGE =
  "Connect your workspace to load live fleet and asset data.";

/** @deprecated Use WORKSPACE_EMPTY_MESSAGE */
export const TENANT_REQUIRED_MESSAGE = WORKSPACE_EMPTY_MESSAGE;

export function tenantFilter<T extends Record<string, unknown>>(
  q: T
): T & { tenant_id?: string } {
  const tid = getEffectiveTenantId();
  if (!tid) return q;
  return { ...q, tenant_id: tid };
}

/**
 * PostgREST `.or(...)` clause for legacy mode only.
 * Prefer `applyTenantFilter(q)` on query builders.
 */
export function tenantOrUnscopedOrFilter(): string {
  const tid = getEffectiveTenantId();
  return `tenant_id.eq.${tid},tenant_id.is.null`;
}

/** Same for fleet_id when scoping fleet snapshots that may pre-date fleet_id. */
export function fleetOrUnscopedOrFilter(fleetId: string): string {
  return `fleet_id.eq.${fleetId},fleet_id.is.null`;
}
