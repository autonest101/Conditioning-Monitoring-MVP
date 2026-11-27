import { Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import { supabase } from "../../lib/supabaseClient";
import { useAuth } from "../../context/AuthContext";
import { PageLoadingFallback } from "../PageLoadingFallback";

/**
 * Requires Supabase session. CLIENT users must have tenant_id from v_user_access.
 * ADMIN users may have no tenant (platform operators).
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, role, tenantId, accessError } = useAuth();

  if (!supabase) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-muted-foreground">
        Supabase is not configured.
      </div>
    );
  }

  if (loading) {
    return <PageLoadingFallback />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (accessError && !role) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
        <h1 className="text-xl font-semibold mb-2">Access not provisioned</h1>
        <p className="text-muted-foreground max-w-md">{accessError}</p>
      </div>
    );
  }

  if (role === "client" && !tenantId) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
        <h1 className="text-xl font-semibold mb-2">No workspace assigned</h1>
        <p className="text-muted-foreground max-w-md">
          Your account is signed in but has no tenant in{" "}
          <code className="text-xs bg-muted px-1 rounded">v_user_access</code> /{" "}
          <code className="text-xs bg-muted px-1 rounded">user_profiles</code>.
        </p>
      </div>
    );
  }

  return children;
}
