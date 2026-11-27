/**
 * Apply tenant scoping to Supabase PostgREST queries.
 * Auth-backed sessions: strict tenant_id.eq (no null-tenant rows).
 * Legacy env VITE_TENANT_ID only: tenant_id.eq OR tenant_id.is.null.
 */
import { getAuthTenantRuntime } from "./tenantScope";

const ENV_TENANT = (
  import.meta.env.VITE_TENANT_ID as string | undefined
)?.trim() ?? "";

/** Sentinel: no rows when user is signed in but has no tenant assignment. */
const UNASSIGNED_SENTINEL = "00000000-0000-0000-0000-000000000000";

export function getEffectiveTenantId(): string {
  const { tenantId, sessionActive } = getAuthTenantRuntime();
  if (sessionActive) {
    return tenantId ?? UNASSIGNED_SENTINEL;
  }
  if (tenantId) return tenantId;
  return ENV_TENANT;
}

export function getEffectiveRole(): import("./tenantScope").AppRole {
  return getAuthTenantRuntime().role;
}

export function isAuthBackedTenant(): boolean {
  const s = getAuthTenantRuntime();
  return s.authBacked && Boolean(s.tenantId);
}

/** Use for inserts (tenant_id column). Omits sentinel when signed in without a workspace. */
export function tenantIdForWrite(): string | undefined {
  const id = getEffectiveTenantId();
  if (!id || id === UNASSIGNED_SENTINEL) return undefined;
  return id;
}

/** Document-only: PostgREST builders must expose `eq` / `or` for tenant scoping. */
export type TenantFilterable = {
  eq: (column: string, value: string) => unknown;
  or: (filter: string) => unknown;
};

/**
 * Apply tenant filter to a Supabase query builder.
 * Typed as identity on `T` so `.order` / `.select` chains stay intact (avoids self-referential `TenantFilterable` recursion).
 */
/** ADMIN sessions: client queries are unscoped here; rely on RLS for isolation. */
function shouldSkipTenantFilter(): boolean {
  const { sessionActive, role } = getAuthTenantRuntime();
  return Boolean(sessionActive && role === "admin");
}

export function applyTenantFilter<T>(q: T): T {
  if (shouldSkipTenantFilter()) return q;

  const tid = getEffectiveTenantId();
  if (!tid) return q;
  const { sessionActive } = getAuthTenantRuntime();
  const b = q as unknown as {
    eq: (column: string, value: string) => T;
    or: (filter: string) => T;
  };
  if (sessionActive || isAuthBackedTenant()) {
    return b.eq("tenant_id", tid);
  }
  return b.or(`tenant_id.eq.${tid},tenant_id.is.null`);
}

/** PostgREST OR clause for legacy mode (same as applyTenantFilter legacy branch). */
export function tenantOrUnscopedOrFilterString(): string {
  const tid = getEffectiveTenantId();
  return `tenant_id.eq.${tid},tenant_id.is.null`;
}
