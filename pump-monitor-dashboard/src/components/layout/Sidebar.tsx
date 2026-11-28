import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Activity,
  Gauge,
  Bell,
  LineChart,
  LogOut,
  Radio,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "../../lib/utils";
import { useAuth } from "../../context/AuthContext";
import { Button } from "../ui/button";
import type { TenantNavigationViewRow } from "../../types/access";
import { resolveNavRoutePath } from "../../lib/navRoutes";
import { BRAND } from "../../config/branding";
import { LABELS } from "../../lib/domainLabels";
import { supabase } from "../../lib/supabaseClient";
import { applyTenantFilter } from "../../lib/tenant";
import { PUMP_LIST_COLUMNS } from "../../lib/supabaseColumns";
import { getLatestTelemetryForPumps } from "../../services/supabase/moduleTelemetry";
import {
  freshnessFromReceivedAt,
  freshnessLabel,
  formatRelativeAge,
} from "../../lib/telemetryStatus";

function iconFor(pageKey: string | undefined, path: string) {
  const k = (pageKey ?? "").toLowerCase();
  if (k.includes("alert") || path === "/alerts") return Bell;
  if (k.includes("analytic") || k.includes("deep") || path === "/analytics") return LineChart;
  if (k.includes("asset") || k.includes("pump") || path === "/pumps") return Gauge;
  return LayoutDashboard;
}

function displayLabel(item: TenantNavigationViewRow, to: string): string {
  const key = (item.page_key ?? "").toUpperCase();
  if (key.includes("OVERVIEW") || to === "/overview") return "Overview";
  if (key.includes("ALERT") || to === "/alerts") return "Alerts";
  if (key.includes("DEEP") || key.includes("ANALYTIC") || to === "/analytics") return "Deep Analysis";
  if (key.includes("ASSET") || key.includes("PUMP") || to === "/pumps") return "Asset Details";
  return item.page_name ?? item.page_key ?? to;
}

const CLIENT_PATHS = new Set(["/overview", "/pumps", "/analytics", "/alerts"]);

export function Sidebar() {
  const { tenantName, allowedPages, signOut } = useAuth();
  const org = tenantName?.trim() || "Organization";
  const pages = useMemo(() => {
    const seen = new Set<string>();
    const out: TenantNavigationViewRow[] = [];
    const NAV_ORDER = ["/overview", "/pumps", "/analytics", "/alerts"];
    const byPath = new Map<string, TenantNavigationViewRow>();
    for (const item of allowedPages) {
      const to = resolveNavRoutePath(item);
      if (!CLIENT_PATHS.has(to) || seen.has(to)) continue;
      seen.add(to);
      byPath.set(to, item);
    }
    for (const path of NAV_ORDER) {
      const item = byPath.get(path);
      if (item) out.push(item);
    }
    return out;
  }, [allowedPages]);

  const [connectivity, setConnectivity] = useState<string>("Checking measurements…");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!supabase) {
        if (!cancelled) setConnectivity("Supabase not configured");
        return;
      }
      const { data } = await applyTenantFilter(
        supabase.from("pumps").select(PUMP_LIST_COLUMNS)
      );
      const ids = ((data ?? []) as { id: string }[]).map((p) => p.id);
      if (ids.length === 0) {
        if (!cancelled) setConnectivity("No authorized assets");
        return;
      }
      const { data: map } = await getLatestTelemetryForPumps(ids);
      const times = [...map.values()].map((t) => t.capturedAt);
      const latest = times.sort().at(-1) ?? null;
      const f = freshnessFromReceivedAt(latest);
      if (!cancelled) {
        setConnectivity(
          `${freshnessLabel(f)}${latest ? ` · last received ${formatRelativeAge(latest)}` : ""}`
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <aside className="fixed left-0 top-0 z-40 h-screen w-64 border-r bg-card">
      <div className="flex h-full flex-col">
        <div className="border-b px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-primary/15 p-1.5">
              <Activity className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-wide">{BRAND.product}</p>
              <p className="text-[10px] text-muted-foreground leading-tight">
                {BRAND.productDescription}
              </p>
            </div>
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground">{BRAND.byline}</p>
          <p className="mt-3 text-[10px] uppercase tracking-wider text-muted-foreground">
            {LABELS.organization}
          </p>
          <p className="text-sm font-medium leading-snug break-words" title={org}>
            {org}
          </p>
        </div>

        <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
          {pages.map((item) => {
            const to = resolveNavRoutePath(item);
            const Icon = iconFor(item.page_key, to);
            return (
              <NavLink
                key={`${item.page_key}-${to}`}
                to={to}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{displayLabel(item, to)}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t p-3 space-y-2">
          <div className="rounded-lg border px-3 py-2">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Radio className="h-3 w-3" />
              {LABELS.dataConnectivity}
            </div>
            <p className="mt-1 text-[11px] text-foreground leading-snug">{connectivity}</p>
            <p className="mt-1 text-[10px] text-muted-foreground">Received-measurement freshness.</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start gap-2 text-muted-foreground"
            onClick={() => void signOut()}
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
          <p className="px-1 text-[10px] text-muted-foreground">{BRAND.release}</p>
        </div>
      </div>
    </aside>
  );
}
