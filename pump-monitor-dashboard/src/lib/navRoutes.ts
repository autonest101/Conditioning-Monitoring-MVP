import type { TenantNavigationViewRow } from "../types/access";

/**
 * When `route_path` is missing in tenant navigation, infer from `page_key`
 * so sidebar links and ClientPageGuard stay aligned with App.tsx routes.
 */
/** Order matters: more specific keys before generic ones (e.g. maintenance before overview). */
const PAGE_KEY_HINTS: { match: (k: string) => boolean; path: string }[] = [
  { match: (k) => k.includes("insight"), path: "/insights" },
  { match: (k) => k.includes("planner") || k.includes("maintenance"), path: "/planner" },
  { match: (k) => k.includes("pump") || k.includes("asset"), path: "/pumps" },
  { match: (k) => k.includes("alert"), path: "/alerts" },
  { match: (k) => k.includes("analytic") || k.includes("deep"), path: "/analytics" },
  {
    match: (k) => k.includes("failure") || k.includes("library"),
    path: "/failure-intelligence",
  },
  { match: (k) => k.includes("setting"), path: "/settings" },
  { match: (k) => k === "overview" || k.includes("overview"), path: "/overview" },
];

function normalizeExplicitPath(raw: string): string {
  const p = raw.trim();
  if (p === "/" || p === "") return "/overview";
  return p.startsWith("/") ? p : `/${p}`;
}

/**
 * Catalog keys from `page_catalog` / defaults — prefer these over `route_path`
 * so a misconfigured DB (same path for every row) cannot break sidebar links.
 */
const PAGE_KEY_EXACT: Record<string, string> = {
  overview: "/overview",
  insights: "/insights",
  planner: "/planner",
  assets: "/pumps",
  asset_details: "/pumps",
  alerts: "/alerts",
  analytics: "/analytics",
  deep_analysis: "/analytics",
  failure_library: "/failure-intelligence",
  settings: "/settings",
};

/** Resolved path for sidebar links and access checks (must match App.tsx). */
export function resolveNavRoutePath(row: TenantNavigationViewRow): string {
  const key = (row.page_key ?? "").trim().toLowerCase();
  if (key && PAGE_KEY_EXACT[key]) {
    return PAGE_KEY_EXACT[key];
  }
  for (const { match, path } of PAGE_KEY_HINTS) {
    if (match(key)) return path;
  }
  const raw = row.route_path?.trim();
  if (raw) return normalizeExplicitPath(raw);
  return "/overview";
}

export function pathnameMatchesNavRow(
  pathname: string,
  row: TenantNavigationViewRow
): boolean {
  const rp = resolveNavRoutePath(row);
  if (rp === "/overview") {
    return pathname === "/" || pathname === "/overview";
  }
  return pathname === rp || pathname.startsWith(`${rp}/`);
}

/** Sidebar follows tenant_page_access. Do not hide Deep Analysis or Alerts here. */
export function isExcludedFromSidebar(_row: TenantNavigationViewRow): boolean {
  return false;
}
