import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../../context/AuthContext";
import { PageLoadingFallback } from "../PageLoadingFallback";
import type { NormalizedRole } from "../../types/access";

type RoleGuardProps = {
  children: ReactNode;
  /** Allowed normalized roles (lowercase). */
  allow: NormalizedRole[];
};

/**
 * Restricts children to users whose normalized role is in `allow`.
 * ADMIN and CLIENT map from v_user_access.role.
 */
export function RoleGuard({ allow, children }: RoleGuardProps) {
  const { role, loading } = useAuth();
  const loc = useLocation();

  if (loading) {
    return <PageLoadingFallback />;
  }

  if (!role || !allow.includes(role)) {
    if (role === "admin") {
      return <Navigate to="/admin/settings" replace state={{ from: loc }} />;
    }
    if (role === "client") {
      return <Navigate to="/overview" replace state={{ from: loc }} />;
    }
    return <Navigate to="/login" replace />;
  }

  return children;
}
