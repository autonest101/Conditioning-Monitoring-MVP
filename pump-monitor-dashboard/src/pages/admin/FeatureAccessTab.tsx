import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { Button } from "../../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";
import type { FeatureCatalogRow, TenantFeatureAccessRow } from "../../types/access";

type TenantOpt = { id: string; name: string };

export function FeatureAccessTab() {
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [features, setFeatures] = useState<FeatureCatalogRow[]>([]);
  const [access, setAccess] = useState<TenantFeatureAccessRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("feature_catalog")
      .select("feature_key,feature_name,description,is_admin_only,is_active");
    if (error) setErr(error.message);
    else
      setFeatures(
        ((data ?? []) as FeatureCatalogRow[]).filter(
          (f) => !f.is_admin_only && f.is_active !== false
        )
      );
  }, []);

  const loadTenants = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.from("tenants").select("id,name").order("name");
    setTenants((data ?? []) as TenantOpt[]);
  }, []);

  const loadAccess = useCallback(async () => {
    if (!supabase || !tenantId) {
      setAccess([]);
      return;
    }
    setLoading(true);
    setErr(null);
    const { data, error } = await supabase
      .from("tenant_feature_access")
      .select("*")
      .eq("tenant_id", tenantId);
    if (error) setErr(error.message);
    else setAccess((data ?? []) as TenantFeatureAccessRow[]);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => {
    void loadCatalog();
    void loadTenants();
  }, [loadCatalog, loadTenants]);

  useEffect(() => {
    void loadAccess();
  }, [loadAccess]);

  const enabledFor = (key: string): boolean => {
    const row = access.find((a) => a.feature_key === key);
    if (!row) return true;
    return row.is_enabled !== false;
  };

  const setFeatureEnabled = async (featureKey: string, enabled: boolean) => {
    if (!supabase || !tenantId) return;
    setErr(null);
    const existing = access.find((a) => a.feature_key === featureKey);
    if (existing?.id) {
      const { error } = await supabase
        .from("tenant_feature_access")
        .update({ is_enabled: enabled })
        .eq("id", existing.id);
      if (error) setErr(error.message);
    } else {
      const { error } = await supabase.from("tenant_feature_access").insert({
        tenant_id: tenantId,
        feature_key: featureKey,
        is_enabled: enabled,
      });
      if (error) setErr(error.message);
    }
    void loadAccess();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Feature access</CardTitle>
        <CardDescription>
          Tenant-level feature toggles (<code className="text-xs">tenant_feature_access</code>).
        </CardDescription>
        <Select value={tenantId || undefined} onValueChange={setTenantId}>
          <SelectTrigger className="w-full max-w-md mt-2">
            <SelectValue placeholder="Select tenant" />
          </SelectTrigger>
          <SelectContent>
            {tenants.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {err && (
          <p className="text-sm text-destructive" role="alert">
            {err}
          </p>
        )}
        {!tenantId ? (
          <p className="text-sm text-muted-foreground">Choose a tenant.</p>
        ) : loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : features.length === 0 ? (
          <p className="text-sm text-muted-foreground">No active features in feature_catalog.</p>
        ) : (
          <ul className="rounded-md border divide-y">
            {features.map((f) => (
              <li
                key={f.feature_key}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <div>
                  <p className="font-medium">{f.feature_name}</p>
                  <p className="text-xs text-muted-foreground font-mono">{f.feature_key}</p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant={enabledFor(f.feature_key) ? "default" : "secondary"}
                    onClick={() => void setFeatureEnabled(f.feature_key, true)}
                  >
                    On
                  </Button>
                  <Button
                    size="sm"
                    variant={!enabledFor(f.feature_key) ? "destructive" : "secondary"}
                    onClick={() => void setFeatureEnabled(f.feature_key, false)}
                  >
                    Off
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
