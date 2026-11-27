import type { TenantFeatureViewRow, TenantNavigationViewRow } from "../types/access";

export function hasFeature(
  features: TenantFeatureViewRow[] | undefined,
  key: string
): boolean {
  const want = key.trim().toUpperCase();
  return (features ?? []).some((f) => {
    if (f.is_enabled === false) return false;
    const k = (f.feature_key ?? "").trim().toUpperCase();
    return k === want || k.replace(/-/g, "_") === want;
  });
}

export const FEATURE_AI_COPILOT = "AI_COPILOT";
export const FEATURE_DEEP_ANALYSIS = "DEEP_ANALYSIS";

const PAGE_FEATURE: Record<string, string> = {
  "/insights": "AI_INSIGHTS",
  "/planner": "MAINTENANCE_PLANNER",
  "/failure-intelligence": "FAILURE_LIBRARY",
  "/analytics": "DEEP_ANALYSIS",
};

export function featureRequiredForPath(pathname: string): string | null {
  for (const [prefix, key] of Object.entries(PAGE_FEATURE)) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return key;
  }
  return null;
}

export function clientNavFallback(): TenantNavigationViewRow[] {
  return [
    { page_key: "OVERVIEW", page_name: "Overview", route_path: "/overview", sort_order: 0 },
    { page_key: "ASSET_DETAILS", page_name: "Asset Details", route_path: "/pumps", sort_order: 10 },
    { page_key: "DEEP_ANALYSIS", page_name: "Deep Analysis", route_path: "/analytics", sort_order: 20 },
    { page_key: "ALERTS", page_name: "Alerts", route_path: "/alerts", sort_order: 30 },
  ];
}
