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
import type { PageCatalogRow, TenantPageAccessRow } from "../../types/access";

type TenantOpt = { id: string; name: string };

export function PageAccessTab() {
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [pages, setPages] = useState<PageCatalogRow[]>([]);
  const [access, setAccess] = useState<TenantPageAccessRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("page_catalog")
      .select("page_key,page_name,route_path,sort_order")
      .order("sort_order", { ascending: true });
    if (error) setErr(error.message);
    else setPages((data ?? []) as PageCatalogRow[]);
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
      .from("tenant_page_access")
      .select("*")
      .eq("tenant_id", tenantId);
    if (error) setErr(error.message);
    else setAccess((data ?? []) as TenantPageAccessRow[]);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => {
    void loadCatalog();
    void loadTenants();
  }, [loadCatalog, loadTenants]);

  useEffect(() => {
    void loadAccess();
  }, [loadAccess]);

  const enabledFor = (pageKey: string): boolean => {
    const row = access.find((a) => a.page_key === pageKey);
    if (!row) return true;
    return row.is_enabled !== false;
  };

  const setPageEnabled = async (pageKey: string, enabled: boolean) => {
    if (!supabase || !tenantId) return;
    setErr(null);
    const existing = access.find((a) => a.page_key === pageKey);
    if (existing?.id) {
      const { error } = await supabase
        .from("tenant_page_access")
        .update({ is_enabled: enabled })
        .eq("id", existing.id);
      if (error) setErr(error.message);
    } else {
      const { error } = await supabase.from("tenant_page_access").insert({
        tenant_id: tenantId,
        page_key: pageKey,
        is_enabled: enabled,
      });
      if (error) setErr(error.message);
    }
    void loadAccess();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Page access</CardTitle>
        <CardDescription>
          Enable or disable catalog pages per tenant (<code className="text-xs">tenant_page_access</code>
          ).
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
      <CardContent className="space-y-2">
        {err && (
          <p className="text-sm text-destructive" role="alert">
            {err}
          </p>
        )}
        {!tenantId ? (
          <p className="text-sm text-muted-foreground">Choose a tenant to edit page access.</p>
        ) : loading ? (
          <p className="text-sm text-muted-foreground">Loading access rows…</p>
        ) : pages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No rows in page_catalog.</p>
        ) : (
          <ul className="rounded-md border divide-y">
            {pages.map((p) => (
              <li
                key={p.page_key}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <div>
                  <p className="font-medium">{p.page_name}</p>
                  <p className="text-xs text-muted-foreground font-mono">
                    {p.page_key} · {p.route_path}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant={enabledFor(p.page_key) ? "default" : "secondary"}
                    onClick={() => void setPageEnabled(p.page_key, true)}
                  >
                    On
                  </Button>
                  <Button
                    size="sm"
                    variant={!enabledFor(p.page_key) ? "destructive" : "secondary"}
                    onClick={() => void setPageEnabled(p.page_key, false)}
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
