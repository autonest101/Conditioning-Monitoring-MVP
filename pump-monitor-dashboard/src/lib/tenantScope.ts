/**
 * Runtime tenant + role for SaaS mode (set from Supabase Auth + app_users).
 * Legacy: when not auth-backed, VITE_TENANT_ID + optional null-tenant OR filter applies.
 */
export type AppRole = "admin" | "client" | "";

type AuthTenantState = {
  tenantId: string | null;
  role: AppRole;
  /** True when tenantId came from logged-in app_users row (strict .eq tenant filter). */
  authBacked: boolean;
  /** Supabase session present — must not fall back to VITE_TENANT_ID for another org. */
  sessionActive: boolean;
  /** Platform super-admin (from v_user_access). */
  isSuperAdmin: boolean;
};

let state: AuthTenantState = {
  tenantId: null,
  role: "",
  authBacked: false,
  sessionActive: false,
  isSuperAdmin: false,
};

export function setAuthTenantRuntime(next: Partial<AuthTenantState>) {
  state = {
    tenantId: next.tenantId !== undefined ? next.tenantId : state.tenantId,
    role: next.role !== undefined ? next.role : state.role,
    authBacked: next.authBacked !== undefined ? next.authBacked : state.authBacked,
    sessionActive:
      next.sessionActive !== undefined ? next.sessionActive : state.sessionActive,
    isSuperAdmin:
      next.isSuperAdmin !== undefined ? next.isSuperAdmin : state.isSuperAdmin,
  };
}

export function clearAuthTenantRuntime() {
  state = {
    tenantId: null,
    role: "",
    authBacked: false,
    sessionActive: false,
    isSuperAdmin: false,
  };
}

export function getAuthTenantRuntime(): AuthTenantState {
  return { ...state };
}
