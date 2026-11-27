/**
 * @deprecated Import from ./AuthTenantContext — kept for path compatibility.
 */
export {
  AuthTenantProvider,
  useAuthTenant,
  useAuthTenantOptional,
  type TenantContextValue,
} from "./AuthTenantContext";

import { useAuthTenant } from "./AuthTenantContext";

/** @deprecated Use useAuthTenant */
export const useTenant = useAuthTenant;
