import { Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import { supabase } from "../../lib/supabaseClient";
import { useAuth } from "../../context/AuthContext";
import { PageLoadingFallback } from "../PageLoadingFallback";

/** Redirect anonymous users to login. */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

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

  return children;
}
