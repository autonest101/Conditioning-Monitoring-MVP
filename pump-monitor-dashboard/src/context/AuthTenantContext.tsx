/**
 * Back-compat re-exports — new code should use `AuthContext` / `useAuth`.
 */
export {
  AuthProvider as AuthTenantProvider,
  useAuth,
  useAuthTenant,
  useAuthOptional,
  useAuthOptional as useAuthTenantOptional,
  type AuthContextValue,
  type TenantContextValue,
} from "./AuthContext";
