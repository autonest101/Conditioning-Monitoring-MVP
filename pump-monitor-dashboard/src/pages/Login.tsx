import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "../components/ui/card";
import { cn } from "../lib/utils";

type LoginTab = "admin" | "client";

export function Login() {
  const navigate = useNavigate();
  const { user, loading, role, defaultHomePage } = useAuth();
  const [tab, setTab] = useState<LoginTab>("client");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const client = supabase;

  if (!client) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-6 overflow-hidden text-slate-300">
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: "url(/login-background.png)" }}
          aria-hidden
        />
        <div
          className="absolute inset-0 bg-gradient-to-br from-slate-950/95 via-slate-950/88 to-cyan-950/40"
          aria-hidden
        />
        <p className="relative text-center text-sm bg-slate-950/60 backdrop-blur-md border border-white/10 rounded-xl px-6 py-4">
          Supabase is not configured.
        </p>
      </div>
    );
  }

  if (!loading && user && role) {
    if (role === "admin") {
      return <Navigate to="/admin/settings" replace />;
    }
    const raw = defaultHomePage?.trim() || "/overview";
    const path = raw.startsWith("/") ? raw : `/${raw}`;
    return <Navigate to={path} replace />;
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { data, error: signErr } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signErr) {
        setError(signErr.message);
        return;
      }
      const uid = data.user?.id;
      if (!uid) {
        setError("Sign-in succeeded but no user id returned.");
        return;
      }

      const access = await client
        .from("v_user_access")
        .select("role")
        .eq("auth_user_id", uid)
        .maybeSingle();

      let dbRole = (access.data as { role?: string } | null)?.role?.trim().toUpperCase() ?? "";

      if (access.error || !dbRole) {
        const leg = await client
          .from("app_users")
          .select("role")
          .eq("auth_user_id", uid)
          .maybeSingle();
        if (!leg.error && leg.data) {
          dbRole = String((leg.data as { role?: string }).role ?? "")
            .trim()
            .toUpperCase();
        }
      }

      const expectAdmin = tab === "admin";
      const u = dbRole.trim().toUpperCase();
      const okAdmin =
        u === "ADMIN" || u === "OWNER" || u === "SUPERADMIN" || u === "PLATFORM_ADMIN";
      const okClient =
        u === "CLIENT" || u === "USER" || u === "MEMBER" || u === "VIEWER";

      if (expectAdmin && !okAdmin) {
        await client.auth.signOut();
        setError(
          "This account is not an administrator. Use the Client tab or contact your platform owner."
        );
        return;
      }
      if (!expectAdmin && !okClient) {
        if (okAdmin) {
          await client.auth.signOut();
          setError(
            "Administrator accounts must sign in using the Admin tab."
          );
          return;
        }
        await client.auth.signOut();
        setError(
          "Your role must be a client-type role (e.g. CLIENT) for this portal."
        );
        return;
      }

      if (expectAdmin) {
        navigate("/admin/settings", { replace: true });
      } else {
        const acc = await client
          .from("v_user_access")
          .select("tenant_id")
          .eq("auth_user_id", uid)
          .maybeSingle();
        const tid = (acc.data as { tenant_id?: string } | null)?.tenant_id;
        let path = "/overview";
        if (tid) {
          const ts = await client
            .from("tenant_settings")
            .select("default_home_page")
            .eq("tenant_id", tid)
            .maybeSingle();
          const raw = (ts.data as { default_home_page?: string } | null)
            ?.default_home_page?.trim();
          if (raw) path = raw.startsWith("/") ? raw : `/${raw}`;
        }
        navigate(path, { replace: true });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-6 overflow-hidden">
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat motion-safe:transition-opacity"
        style={{ backgroundImage: "url(/login-background.png)" }}
        aria-hidden
      />
      {/* Readability: depth aligned with navy / cyan scene without hiding the image */}
      <div
        className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/78 to-slate-950/55"
        aria-hidden
      />
      <div
        className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-slate-950/50"
        aria-hidden
      />
      <div
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_30%,rgba(34,211,238,0.08),transparent_55%)]"
        aria-hidden
      />

      <Card className="relative w-full max-w-md border border-white/10 bg-slate-950/50 shadow-2xl shadow-cyan-950/20 backdrop-blur-xl supports-[backdrop-filter]:bg-slate-950/45">
        <CardHeader className="space-y-1 text-center pb-2">
          <CardTitle className="text-2xl font-semibold tracking-tight text-slate-50">
            SENTINEL
          </CardTitle>
          <CardDescription className="text-slate-300/90">
            Industrial Asset Intelligence Platform
            <span className="block mt-1 text-slate-400">by AUTONEST · Pilot V1.1</span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex rounded-lg bg-slate-950/50 p-1 border border-white/10 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => {
                setTab("admin");
                setError(null);
              }}
              className={cn(
                "flex-1 rounded-md py-2 text-sm font-medium transition-colors",
                tab === "admin"
                  ? "bg-primary text-primary-foreground shadow"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              Admin login
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("client");
                setError(null);
              }}
              className={cn(
                "flex-1 rounded-md py-2 text-sm font-medium transition-colors",
                tab === "client"
                  ? "bg-primary text-primary-foreground shadow"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              Client login
            </button>
          </div>

          <form onSubmit={submit} className="space-y-4">
            {error && (
              <p
                className="text-sm text-red-400 bg-red-950/40 border border-red-900/60 rounded-md px-3 py-2"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-200" htmlFor="email">
                Work email
              </label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="bg-slate-950/80 border-white/10 text-slate-100 placeholder:text-slate-500"
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-200" htmlFor="password">
                Password
              </label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="bg-slate-950/80 border-white/10 text-slate-100 placeholder:text-slate-500"
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Signing in…" : tab === "admin" ? "Sign in as admin" : "Sign in"}
            </Button>
          </form>
          <p className="text-[11px] text-slate-400/90 text-center leading-relaxed">
            {tab === "admin"
              ? "Requires role ADMIN in v_user_access (or legacy app_users)."
              : "Requires role CLIENT. Admins must use the Admin tab."}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
