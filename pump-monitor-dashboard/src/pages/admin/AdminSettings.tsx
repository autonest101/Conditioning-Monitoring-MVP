import { useState } from "react";
import { TenantsTab } from "./TenantsTab";
import { UsersTab } from "./UsersTab";
import { PageAccessTab } from "./PageAccessTab";
import { FeatureAccessTab } from "./FeatureAccessTab";
import { cn } from "../../lib/utils";

const TABS = [
  { id: "tenants", label: "Tenants" },
  { id: "users", label: "Users & access" },
  { id: "pages", label: "Page access" },
  { id: "features", label: "Feature access" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function AdminSettings() {
  const [tab, setTab] = useState<TabId>("tenants");

  return (
    <div className="p-6 lg:p-8 max-w-6xl">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Admin settings</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Manage tenants, users, navigation, and feature flags. All data is loaded from Supabase.
        </p>
      </header>

      <div className="flex flex-wrap gap-2 border-b border-border pb-3 mb-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              tab === t.id
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "tenants" && <TenantsTab />}
      {tab === "users" && <UsersTab />}
      {tab === "pages" && <PageAccessTab />}
      {tab === "features" && <FeatureAccessTab />}
    </div>
  );
}
