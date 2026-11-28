import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { User, Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabaseClient";
import {
  clearAuthTenantRuntime,
  setAuthTenantRuntime,
  type AppRole,
} from "../lib/tenantScope";
import type {
  NormalizedRole,
  TenantFeatureViewRow,
  TenantNavigationViewRow,
  UserAccessViewRow,
} from "../types/access";
import { clientNavFallback } from "../lib/featureAccess";
import { clearAssetMediaCache } from "../services/supabase/assetMedia";

export type AuthContextValue = {
  user: User | null;
  session: Session | null;
  authUserId: string | null;
  tenantId: string | null;
  tenantName: string | null;
  role: NormalizedRole;
  /** Original DB role e.g. ADMIN / CLIENT */
  roleRaw: string;
  displayName: string | null;
  isSuperAdmin: boolean;
  defaultHomePage: string | null;
  allowMobileUsers: boolean;
  allowedPages: TenantNavigationViewRow[];
  allowedFeatures: TenantFeatureViewRow[];
  loading: boolean;
  accessError: string | null;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

/** @deprecated Prefer AuthContextValue — kept for useAuthTenant compatibility */
export type TenantContextValue = {
  user: User | null;
  session: Session | null;
  tenantId: string | null;
  role: AppRole;
  loading: boolean;
  authBacked: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const Ctx = createContext<AuthContextValue | null>(null);

function normalizeDbRole(raw: string | null | undefined): NormalizedRole {
  const u = (raw ?? "").trim().toUpperCase();
  if (u === "ADMIN" || u === "OWNER" || u === "SUPERADMIN" || u === "PLATFORM_ADMIN")
    return "admin";
  if (u === "CLIENT" || u === "USER" || u === "VIEWER" || u === "MEMBER")
    return "client";
  const l = (raw ?? "").trim().toLowerCase();
  if (l === "admin" || l === "superadmin" || l === "owner") return "admin";
  if (l === "client" || l === "user" || l === "viewer" || l === "member")
    return "client";
  return "";
}

async function fetchUserAccessRow(userId: string): Promise<UserAccessViewRow | null> {
  if (!supabase) return null;

  const v = await supabase
    .from("v_user_access")
    .select("*")
    .eq("auth_user_id", userId)
    .maybeSingle();

  if (!v.error && v.data) {
    return v.data as UserAccessViewRow;
  }

  const legacy = await supabase
    .from("app_users")
    .select("tenant_id, role, display_name, auth_user_id, email")
    .eq("auth_user_id", userId)
    .maybeSingle();

  if (!legacy.error && legacy.data) {
    const d = legacy.data as Record<string, unknown>;
    let tenantName: string | null = null;
    const tid = d.tenant_id as string | null;
    if (tid) {
      const tn = await supabase.from("tenants").select("name").eq("id", tid).maybeSingle();
      if (!tn.error && tn.data?.name) tenantName = String(tn.data.name);
    }
    return {
      auth_user_id: userId,
      tenant_id: tid,
      tenant_name: tenantName,
      role: String(d.role ?? ""),
      display_name: (d.display_name as string) ?? null,
      is_super_admin: false,
      default_home_page: null,
    };
  }

  if (legacy.error && v.error) {
    const byEmail = await supabase.auth.getUser();
    const email = byEmail.data.user?.email;
    if (email) {
      const le2 = await supabase
        .from("app_users")
        .select("tenant_id, role, display_name, auth_user_id")
        .ilike("email", email)
        .maybeSingle();
      if (!le2.error && le2.data) {
        const d = le2.data as Record<string, unknown>;
        let tenantName: string | null = null;
        const tid = d.tenant_id as string | null;
        if (tid) {
          const tn = await supabase.from("tenants").select("name").eq("id", tid).maybeSingle();
          if (!tn.error && tn.data?.name) tenantName = String(tn.data.name);
        }
        return {
          auth_user_id: userId,
          tenant_id: tid,
          tenant_name: tenantName,
          role: String(d.role ?? ""),
          display_name: (d.display_name as string) ?? null,
          is_super_admin: false,
          default_home_page: null,
        };
      }
    }
  }

  return null;
}

const DEFAULT_NAV: TenantNavigationViewRow[] = clientNavFallback();

async function fetchNavigation(
  tenantId: string
): Promise<TenantNavigationViewRow[]> {
  if (!supabase) return DEFAULT_NAV;
  const { data, error } = await supabase
    .from("v_tenant_navigation")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("is_enabled", true)
    .order("sort_order", { ascending: true });
  if (error) return DEFAULT_NAV;
  if (!data?.length) return DEFAULT_NAV;
  return data as TenantNavigationViewRow[];
}

async function fetchFeatures(tenantId: string): Promise<TenantFeatureViewRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("v_tenant_features")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("is_enabled", true);
  if (error || !data) return [];
  return data as TenantFeatureViewRow[];
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [tenantName, setTenantName] = useState<string | null>(null);
  const [role, setRole] = useState<NormalizedRole>("");
  const [roleRaw, setRoleRaw] = useState("");
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [defaultHomePage, setDefaultHomePage] = useState<string | null>(null);
  const [allowMobileUsers, setAllowMobileUsers] = useState(false);
  const [allowedPages, setAllowedPages] = useState<TenantNavigationViewRow[]>([]);
  const [allowedFeatures, setAllowedFeatures] = useState<TenantFeatureViewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const prevTenantId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (prevTenantId.current === undefined) {
      prevTenantId.current = tenantId;
      return;
    }
    if (prevTenantId.current !== tenantId) {
      clearAssetMediaCache();
      prevTenantId.current = tenantId;
    }
  }, [tenantId]);

  const hydrateFromAccess = useCallback(async (u: User) => {
    setAccessError(null);
    const row = await fetchUserAccessRow(u.id);
    const nr = normalizeDbRole(row?.role);

    if (!row || !nr) {
      setTenantId(null);
      setTenantName(null);
      setRole("");
      setRoleRaw("");
      setDisplayName(null);
      setIsSuperAdmin(false);
      setDefaultHomePage(null);
      setAllowMobileUsers(false);
      setAllowedPages([]);
      setAllowedFeatures([]);
      setAuthUserId(u.id);
      clearAuthTenantRuntime();
      setAuthTenantRuntime({ sessionActive: true });
      setAccessError(
        "No profile found. Ask an administrator to grant access in user_profiles / v_user_access."
      );
      return;
    }

    const tid = row.tenant_id ?? null;
    const tname = row.tenant_name ?? null;
    const superAdm = Boolean(row.is_super_admin);
    const dhp = row.default_home_page?.trim() || null;
    const mobile = Boolean(row.allow_mobile_users);

    setAuthUserId(u.id);
    setTenantId(tid);
    setTenantName(tname);
    setRole(nr);
    setRoleRaw(String(row.role ?? "").trim());
    setDisplayName(row.display_name ?? null);
    setIsSuperAdmin(superAdm);
    setDefaultHomePage(dhp);
    setAllowMobileUsers(mobile);

    if (nr === "client" && tid) {
      const [nav, feats] = await Promise.all([
        fetchNavigation(tid),
        fetchFeatures(tid),
      ]);
      setAllowedPages(nav);
      setAllowedFeatures(feats);
      if (supabase) {
        const tsRes = await supabase
          .from("tenant_settings")
          .select("allow_mobile_users, default_home_page")
          .eq("tenant_id", tid)
          .maybeSingle();
        if (!tsRes.error && tsRes.data) {
          const d = tsRes.data as Record<string, unknown>;
          if (d.allow_mobile_users != null) {
            setAllowMobileUsers(Boolean(d.allow_mobile_users));
          }
          if (d.default_home_page != null && String(d.default_home_page).trim()) {
            setDefaultHomePage(String(d.default_home_page).trim());
          }
        }
      }
      setAuthTenantRuntime({
        tenantId: tid,
        role: "client",
        authBacked: true,
        sessionActive: true,
        isSuperAdmin: superAdm,
      });
    } else if (nr === "admin") {
      setAllowedPages([]);
      setAllowedFeatures([]);
      setAuthTenantRuntime({
        tenantId: tid,
        role: "admin",
        authBacked: Boolean(tid),
        sessionActive: true,
        isSuperAdmin: superAdm,
      });
    } else {
      setAllowedPages([]);
      setAllowedFeatures([]);
      clearAuthTenantRuntime();
      setAuthTenantRuntime({ sessionActive: true });
    }
  }, []);

  const applySession = useCallback(
    async (sess: Session | null) => {
      setSession(sess);
      setUser(sess?.user ?? null);

      if (!sess?.user || !supabase) {
        clearAssetMediaCache();
        clearAuthTenantRuntime();
        setAuthUserId(null);
        setTenantId(null);
        setTenantName(null);
        setRole("");
        setRoleRaw("");
        setDisplayName(null);
        setIsSuperAdmin(false);
        setDefaultHomePage(null);
        setAllowMobileUsers(false);
        setAllowedPages([]);
        setAllowedFeatures([]);
        setAccessError(null);
        return;
      }

      await hydrateFromAccess(sess.user);
    },
    [hydrateFromAccess]
  );

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    void supabase.auth.getSession().then(({ data: { session: s } }) => {
      if (cancelled) return;
      void applySession(s).finally(() => {
        if (!cancelled) setLoading(false);
      });
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => {
      void applySession(s);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [applySession]);

  const signOut = useCallback(async () => {
    try {
      sessionStorage.removeItem("sentinel.assetSelection");
    } catch {
      /* ignore */
    }
    clearAssetMediaCache();
    clearAuthTenantRuntime();
    if (supabase) await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setAuthUserId(null);
    setTenantId(null);
    setTenantName(null);
    setRole("");
    setRoleRaw("");
    setDisplayName(null);
    setIsSuperAdmin(false);
    setDefaultHomePage(null);
    setAllowMobileUsers(false);
    setAllowedPages([]);
    setAllowedFeatures([]);
    setAccessError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user) await hydrateFromAccess(session.user);
  }, [session, hydrateFromAccess]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      authUserId,
      tenantId,
      tenantName,
      role,
      roleRaw,
      displayName,
      isSuperAdmin,
      defaultHomePage,
      allowMobileUsers,
      allowedPages,
      allowedFeatures,
      loading,
      accessError,
      signOut,
      refreshProfile,
    }),
    [
      user,
      session,
      authUserId,
      tenantId,
      tenantName,
      role,
      roleRaw,
      displayName,
      isSuperAdmin,
      defaultHomePage,
      allowMobileUsers,
      allowedPages,
      allowedFeatures,
      loading,
      accessError,
      signOut,
      refreshProfile,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthContextValue {
  const v = useContext(Ctx);
  if (!v) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return v;
}

export function useAuthTenant(): TenantContextValue {
  const a = useAuth();
  return useMemo(
    () => ({
      user: a.user,
      session: a.session,
      tenantId: a.tenantId,
      role: a.role as AppRole,
      loading: a.loading,
      authBacked:
        Boolean(a.tenantId && a.role === "client") ||
        (a.role === "admin" && (Boolean(a.tenantId) || a.isSuperAdmin)),
      signOut: a.signOut,
      refreshProfile: a.refreshProfile,
    }),
    [a]
  );
}

export function useAuthOptional(): AuthContextValue | null {
  return useContext(Ctx);
}
