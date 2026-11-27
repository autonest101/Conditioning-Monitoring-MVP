import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../../context/AuthContext";
import { featureRequiredForPath, hasFeature } from "../../lib/featureAccess";
import { resolveNavRoutePath } from "../../lib/navRoutes";

/** Blocks disabled-feature routes even if the URL is typed directly. */
export function FeatureRouteGuard({ children }: { children: ReactNode }) {
  const { role, allowedFeatures, allowedPages, loading } = useAuth();
  const loc = useLocation();

  if (loading || role !== "client") return children;

  const required = featureRequiredForPath(loc.pathname);
  if (!required) return children;

  if (allowedFeatures.length === 0) return children;
  if (hasFeature(allowedFeatures, required)) return children;

  const to = allowedPages[0] ? resolveNavRoutePath(allowedPages[0]) : "/overview";
  return <Navigate to={to} replace />;
}
