import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../components/ui/card";
import type { TenantRow } from "../../types/access";

export function TenantsTab() {
  const [rows, setRows] = useState<TenantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setErr(null);
    const { data, error } = await supabase
      .from("tenants")
      .select("id,name,slug,location,created_at")
      .order("created_at", { ascending: false });
    if (error) setErr(error.message);
    else setRows((data ?? []) as TenantRow[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createTenant = async () => {
    if (!supabase || !newName.trim()) return;
    setErr(null);
    const { error } = await supabase.from("tenants").insert({
      name: newName.trim(),
    });
    if (error) setErr(error.message);
    else {
      setNewName("");
      void load();
    }
  };

  const saveTenant = async (t: TenantRow, name: string) => {
    if (!supabase) return;
    setSavingId(t.id);
    setErr(null);
    const { error } = await supabase
      .from("tenants")
      .update({ name: name.trim() })
      .eq("id", t.id);
    setSavingId(null);
    if (error) setErr(error.message);
    else void load();
  };

  const saveSettings = async (tenantId: string, patch: Record<string, unknown>) => {
    if (!supabase) return;
    setErr(null);
    const ex = await supabase
      .from("tenant_settings")
      .select("tenant_id")
      .eq("tenant_id", tenantId)
      .maybeSingle();
    const { error } = ex.data
      ? await supabase.from("tenant_settings").update(patch).eq("tenant_id", tenantId)
      : await supabase.from("tenant_settings").insert({ tenant_id: tenantId, ...patch });
    if (error) setErr(error.message);
  };

  return (
    <div className="space-y-6">
      {err && (
        <p className="text-sm text-destructive" role="alert">
          {err}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Create tenant</CardTitle>
          <CardDescription>Add a new organization record.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2 items-end">
          <div className="space-y-1 flex-1 min-w-[200px]">
            <label className="text-xs text-muted-foreground">Name</label>
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Organization name" />
          </div>
          <Button type="button" onClick={() => void createTenant()} disabled={!newName.trim()}>
            Create
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tenants</CardTitle>
          <CardDescription>Edit names and per-tenant settings (tenant_settings).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tenants.</p>
          ) : (
            rows.map((t) => (
              <TenantRowEditor
                key={t.id}
                tenant={t}
                saving={savingId === t.id}
                onSaveName={(name) => void saveTenant(t, name)}
                onSaveSettings={(patch) => void saveSettings(t.id, patch)}
              />
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function TenantRowEditor({
  tenant,
  saving,
  onSaveName,
  onSaveSettings,
}: {
  tenant: TenantRow;
  saving: boolean;
  onSaveName: (name: string) => void;
  onSaveSettings: (patch: Record<string, unknown>) => void;
}) {
  const [name, setName] = useState(tenant.name);
  const [defaultHome, setDefaultHome] = useState("");
  const [allowMobile, setAllowMobile] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!supabase) return;
      const { data } = await supabase
        .from("tenant_settings")
        .select("default_home_page, allow_mobile_users")
        .eq("tenant_id", tenant.id)
        .maybeSingle();
      if (cancelled) return;
      if (data) {
        const d = data as Record<string, unknown>;
        setDefaultHome(String(d.default_home_page ?? ""));
        setAllowMobile(Boolean(d.allow_mobile_users));
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [tenant.id]);

  return (
    <div className="rounded-lg border p-4 space-y-4">
      <div className="text-xs font-mono text-muted-foreground">{tenant.id}</div>
      <div className="flex flex-wrap gap-2 items-end">
        <div className="space-y-1 flex-1 min-w-[200px]">
          <label className="text-xs text-muted-foreground">Tenant name</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <Button
          type="button"
          size="sm"
          disabled={saving || name === tenant.name}
          onClick={() => onSaveName(name)}
        >
          {saving ? "Saving…" : "Save name"}
        </Button>
      </div>
      {loaded && (
        <div className="grid gap-4 sm:grid-cols-2 border-t pt-4">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Default home route</label>
            <Input
              value={defaultHome}
              onChange={(e) => setDefaultHome(e.target.value)}
              placeholder="/overview"
            />
          </div>
          <label className="flex items-center gap-2 text-sm pt-6">
            <input
              type="checkbox"
              checked={allowMobile}
              onChange={(e) => setAllowMobile(e.target.checked)}
            />
            Allow mobile users
          </label>
          <div className="sm:col-span-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                onSaveSettings({
                  default_home_page: defaultHome.trim() || null,
                  allow_mobile_users: allowMobile,
                })
              }
            >
              Save tenant settings
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
