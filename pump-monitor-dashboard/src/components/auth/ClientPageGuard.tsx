import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useMemo } from "react";
import { useAuth } from "../../context/AuthContext";
import {
  pathnameMatchesNavRow,
  resolveNavRoutePath,
} from "../../lib/navRoutes";

/**
 * CLIENT only: ensures current path is allowed by v_tenant_navigation (or default nav).
 */
export function ClientPageGuard({ children }: { children: ReactNode }) {
  const { role, allowedPages, loading } = useAuth();
  const loc = useLocation();

  const allowed = useMemo(() => {
    if (allowedPages.length === 0) return false;
    return allowedPages.some((p) => pathnameMatchesNavRow(loc.pathname, p));
  }, [allowedPages, loc.pathname]);

  if (loading || role !== "client") {
    return children;
  }

  if (!allowed) {
    const to = allowedPages[0] ? resolveNavRoutePath(allowedPages[0]) : "/overview";
    return <Navigate to={to} replace />;
  }

  return children;
}
