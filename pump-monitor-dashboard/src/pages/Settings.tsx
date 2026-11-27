import { useCallback, useEffect, useState } from "react";
import { Header } from "../components/layout/Header";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Skeleton } from "../components/ui/skeleton";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter, tenantIdForWrite } from "../lib/tenant";
import { useAuth } from "../context/AuthContext";
import { Building2, Cpu, Radio, Users, Bell, Plus, Trash2 } from "lucide-react";

type ClientProfile = {
  id: string;
  email: string | null;
  display_name: string | null;
  role: string | null;
  is_active: boolean | null;
};
type Pump = {
  id: string;
  name: string | null;
  location: string | null;
  model: string | null;
};
type Hub = { id: string; name: string | null; status: string | null };
type Module = {
  id: string;
  name: string | null;
  hub_id: string | null;
  pump_id: string | null;
};
type AlertContact = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  channel: string | null;
};

function mapPump(r: Record<string, unknown>): Pump {
  return {
    id: String(r.id),
    name: (r.name as string) ?? null,
    location: (r.location as string) ?? null,
    model: (r.model as string) ?? null,
  };
}

/** Shown when PostgREST reports a missing table — run in Supabase SQL Editor */
const OPTIONAL_TABLES_SQL = `-- Settings: tenants, app_users, alert_contacts (and planner: maintenance_tasks)
create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique,
  created_at timestamptz not null default now()
);
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  display_name text,
  role text not null default 'viewer',
  created_at timestamptz not null default now()
);
create table if not exists public.alert_contacts (
  id uuid primary key default gen_random_uuid(),
  tenant_id text,
  name text not null,
  email text not null,
  phone text,
  channel text,
  created_at timestamptz not null default now()
);
alter table public.tenants enable row level security;
alter table public.app_users enable row level security;
alter table public.alert_contacts enable row level security;
drop policy if exists "tenants_all" on public.tenants;
drop policy if exists "app_users_all" on public.app_users;
drop policy if exists "alert_contacts_all" on public.alert_contacts;
create policy "tenants_all" on public.tenants for all using (true) with check (true);
create policy "app_users_all" on public.app_users for all using (true) with check (true);
create policy "alert_contacts_all" on public.alert_contacts for all using (true) with check (true);`;

function isMissingRelationMessage(msg: string | undefined): boolean {
  if (!msg) return false;
  return (
    msg.includes("schema cache") ||
    msg.includes("does not exist") ||
    msg.includes("Could not find the table")
  );
}

export function Settings() {
  const { tenantName, tenantId, allowMobileUsers } = useAuth();
  const [loading, setLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);

  const [clientProfiles, setClientProfiles] = useState<ClientProfile[]>([]);
  const [profilesErr, setProfilesErr] = useState<string | null>(null);

  const [pumps, setPumps] = useState<Pump[]>([]);
  const [pumpsErr, setPumpsErr] = useState<string | null>(null);

  const [hubs, setHubs] = useState<Hub[]>([]);
  const [hubsErr, setHubsErr] = useState<string | null>(null);

  const [modules, setModules] = useState<Module[]>([]);
  const [modulesErr, setModulesErr] = useState<string | null>(null);

  const [contacts, setContacts] = useState<AlertContact[]>([]);
  const [contactsErr, setContactsErr] = useState<string | null>(null);
  const [newContact, setNewContact] = useState({
    name: "",
    email: "",
    phone: "",
    channel: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setConfigError(null);
    setProfilesErr(null);
    setPumpsErr(null);
    setHubsErr(null);
    setModulesErr(null);
    setContactsErr(null);

    if (!supabase) {
      setConfigError("Supabase is not configured.");
      setLoading(false);
      return;
    }

    const s = supabase;

    const pumpRes = await applyTenantFilter(
      s.from("pumps").select("*").order("id", { ascending: true })
    );
    if (pumpRes.error) {
      setPumpsErr(pumpRes.error.message);
      setPumps([]);
    } else {
      setPumps(((pumpRes.data ?? []) as Record<string, unknown>[]).map(mapPump));
    }

    if (allowMobileUsers && tenantId) {
      const up = await s
        .from("user_profiles")
        .select("id,email,display_name,role,is_active")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false });
      if (up.error) {
        setProfilesErr(up.error.message);
        setClientProfiles([]);
      } else {
        setClientProfiles((up.data ?? []) as ClientProfile[]);
      }
    } else {
      setClientProfiles([]);
    }

    const hRes = await applyTenantFilter(s.from("hubs").select("*").order("id"));
    if (hRes.error) {
      setHubsErr(hRes.error.message);
      setHubs([]);
    } else {
      setHubs((hRes.data ?? []) as Hub[]);
    }

    const mRes = await applyTenantFilter(s.from("modules").select("*").order("id"));
    if (mRes.error) {
      setModulesErr(mRes.error.message);
      setModules([]);
    } else {
      setModules((mRes.data ?? []) as Module[]);
    }

    const cRes = await applyTenantFilter(
      s.from("alert_contacts").select("*").order("created_at")
    );
    if (cRes.error) {
      setContactsErr(cRes.error.message);
      setContacts([]);
    } else {
      setContacts((cRes.data ?? []) as AlertContact[]);
    }

    setLoading(false);
  }, [allowMobileUsers, tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  const updatePump = async (pump: Pump) => {
    if (!supabase) return;
    setPumpsErr(null);
    const { error: e } = await supabase
      .from("pumps")
      .update({
        name: pump.name,
        location: pump.location,
        model: pump.model,
      })
      .eq("id", pump.id);
    if (e) setPumpsErr(e.message);
    void load();
  };

  const updateHub = async (hub: Hub) => {
    if (!supabase) return;
    setHubsErr(null);
    const { error: e } = await supabase
      .from("hubs")
      .update({ name: hub.name, status: hub.status })
      .eq("id", hub.id);
    if (e) setHubsErr(e.message);
    void load();
  };

  const updateModule = async (mod: Module) => {
    if (!supabase) return;
    setModulesErr(null);
    const { error: e } = await supabase
      .from("modules")
      .update({
        name: mod.name,
        hub_id: mod.hub_id,
        pump_id: mod.pump_id,
      })
      .eq("id", mod.id);
    if (e) setModulesErr(e.message);
    void load();
  };

  const addContact = async () => {
    if (!supabase || !newContact.name.trim() || !newContact.email.trim()) return;
    setContactsErr(null);
    const tid = tenantIdForWrite();
    const { error: e } = await supabase.from("alert_contacts").insert({
      ...(tid ? { tenant_id: tid } : {}),
      name: newContact.name.trim(),
      email: newContact.email.trim(),
      phone: newContact.phone || null,
      channel: newContact.channel || null,
    });
    if (e) setContactsErr(e.message);
    else setNewContact({ name: "", email: "", phone: "", channel: "" });
    void load();
  };

  const deleteContact = async (id: string) => {
    if (!supabase) return;
    setContactsErr(null);
    const { error: e } = await supabase.from("alert_contacts").delete().eq("id", id);
    if (e) setContactsErr(e.message);
    void load();
  };

  if (loading) {
    return (
      <div className="min-h-screen">
        <Header title="Settings" subtitle="Loading…" />
        <div className="p-6 space-y-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </div>
    );
  }

  const SqlHint = ({ message }: { message: string | null }) =>
    message && isMissingRelationMessage(message) ? (
      <details className="mt-2 rounded-md border bg-muted/40 p-3 text-xs">
        <summary className="cursor-pointer font-medium text-muted-foreground">
          Create missing tables (SQL)
        </summary>
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[10px] leading-relaxed">
          {OPTIONAL_TABLES_SQL}
        </pre>
      </details>
    ) : null;

  return (
    <div className="min-h-screen">
      <Header
        title="Settings"
        subtitle="Workspace profile, assets, edge hardware, and alert contacts"
      />

      <div className="p-6 space-y-8 max-w-5xl">
        {configError && (
          <p className="text-sm text-destructive" role="alert">
            {configError}
          </p>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4" />
              Workspace
            </CardTitle>
            <CardDescription>From your signed-in profile (v_user_access)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-sm font-medium">{tenantName ?? "—"}</p>
            {tenantId ? (
              <p className="text-xs text-muted-foreground font-mono">{tenantId}</p>
            ) : null}
          </CardContent>
        </Card>

        {allowMobileUsers && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4" />
                Client users
              </CardTitle>
              <CardDescription>
                Directory from <code className="text-xs">user_profiles</code> (read-only).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {profilesErr && (
                <p className="text-sm text-destructive" role="alert">
                  {profilesErr}
                </p>
              )}
              <SqlHint message={profilesErr} />
              <ul className="divide-y rounded-lg border">
                {clientProfiles.length === 0 ? (
                  <li className="p-4 text-sm text-muted-foreground">No profiles loaded.</li>
                ) : (
                  clientProfiles.map((u) => (
                    <li key={u.id} className="p-3 text-sm">
                      <p className="font-medium">{u.email ?? u.id}</p>
                      <p className="text-xs text-muted-foreground">
                        {u.display_name ?? "—"} · {u.role ?? "—"} ·{" "}
                        {u.is_active === false ? "inactive" : "active"}
                      </p>
                    </li>
                  ))
                )}
              </ul>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pumps / assets</CardTitle>
            <CardDescription>Edit pump metadata</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {pumpsErr && (
              <p className="text-sm text-destructive" role="alert">
                {pumpsErr}
              </p>
            )}
            {pumps.map((pump) => (
              <div
                key={pump.id}
                className="grid gap-2 sm:grid-cols-4 items-end border-b pb-4"
              >
                <div className="text-xs font-mono text-muted-foreground sm:col-span-4">
                  {pump.id}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Name</label>
                  <Input
                    value={pump.name ?? ""}
                    onChange={(e) =>
                      setPumps((list) =>
                        list.map((p) =>
                          p.id === pump.id ? { ...p, name: e.target.value } : p
                        )
                      )
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Location</label>
                  <Input
                    value={pump.location ?? ""}
                    onChange={(e) =>
                      setPumps((list) =>
                        list.map((p) =>
                          p.id === pump.id ? { ...p, location: e.target.value } : p
                        )
                      )
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Model</label>
                  <Input
                    value={pump.model ?? ""}
                    onChange={(e) =>
                      setPumps((list) =>
                        list.map((p) =>
                          p.id === pump.id ? { ...p, model: e.target.value } : p
                        )
                      )
                    }
                  />
                </div>
                <Button size="sm" onClick={() => void updatePump(pump)}>
                  Save
                </Button>
              </div>
            ))}
            {pumps.length === 0 && !pumpsErr && (
              <p className="text-sm text-muted-foreground">No pumps in database.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Radio className="h-4 w-4" />
              Hubs
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {hubsErr && (
              <p className="text-sm text-destructive" role="alert">
                {hubsErr}
              </p>
            )}
            {hubs.map((hub) => (
              <div
                key={hub.id}
                className="grid gap-2 sm:grid-cols-3 items-end border-b pb-4"
              >
                <div className="text-xs font-mono text-muted-foreground sm:col-span-3">
                  {hub.id}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Name</label>
                  <Input
                    value={hub.name ?? ""}
                    onChange={(e) =>
                      setHubs((list) =>
                        list.map((h) =>
                          h.id === hub.id ? { ...h, name: e.target.value } : h
                        )
                      )
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Status</label>
                  <Input
                    value={hub.status ?? ""}
                    onChange={(e) =>
                      setHubs((list) =>
                        list.map((h) =>
                          h.id === hub.id ? { ...h, status: e.target.value } : h
                        )
                      )
                    }
                  />
                </div>
                <Button size="sm" onClick={() => void updateHub(hub)}>
                  Save
                </Button>
              </div>
            ))}
            {hubs.length === 0 && !hubsErr && (
              <p className="text-sm text-muted-foreground">No hubs.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Cpu className="h-4 w-4" />
              Modules
            </CardTitle>
            <CardDescription>Link modules to hubs and pumps</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {modulesErr && (
              <p className="text-sm text-destructive" role="alert">
                {modulesErr}
              </p>
            )}
            {modules.map((mod) => (
              <div
                key={mod.id}
                className="grid gap-2 sm:grid-cols-4 items-end border-b pb-4"
              >
                <div className="text-xs font-mono text-muted-foreground sm:col-span-4">
                  {mod.id}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Name</label>
                  <Input
                    value={mod.name ?? ""}
                    onChange={(e) =>
                      setModules((list) =>
                        list.map((m) =>
                          m.id === mod.id ? { ...m, name: e.target.value } : m
                        )
                      )
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Hub ID</label>
                  <Input
                    value={mod.hub_id ?? ""}
                    onChange={(e) =>
                      setModules((list) =>
                        list.map((m) =>
                          m.id === mod.id ? { ...m, hub_id: e.target.value } : m
                        )
                      )
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Pump ID</label>
                  <Input
                    value={mod.pump_id ?? ""}
                    onChange={(e) =>
                      setModules((list) =>
                        list.map((m) =>
                          m.id === mod.id ? { ...m, pump_id: e.target.value } : m
                        )
                      )
                    }
                  />
                </div>
                <Button size="sm" onClick={() => void updateModule(mod)}>
                  Save
                </Button>
              </div>
            ))}
            {modules.length === 0 && !modulesErr && (
              <p className="text-sm text-muted-foreground">No modules.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4" />
              Alert contacts
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {contactsErr && (
              <p className="text-sm text-destructive" role="alert">
                {contactsErr}
              </p>
            )}
            <SqlHint message={contactsErr} />
            <div className="flex flex-wrap gap-2 items-end">
              <Input
                placeholder="Name"
                className="max-w-[160px]"
                value={newContact.name}
                onChange={(e) =>
                  setNewContact((s) => ({ ...s, name: e.target.value }))
                }
              />
              <Input
                placeholder="Email"
                className="max-w-xs"
                value={newContact.email}
                onChange={(e) =>
                  setNewContact((s) => ({ ...s, email: e.target.value }))
                }
              />
              <Input
                placeholder="Phone"
                className="max-w-[140px]"
                value={newContact.phone}
                onChange={(e) =>
                  setNewContact((s) => ({ ...s, phone: e.target.value }))
                }
              />
              <Input
                placeholder="Channel (e.g. email)"
                className="max-w-[160px]"
                value={newContact.channel}
                onChange={(e) =>
                  setNewContact((s) => ({ ...s, channel: e.target.value }))
                }
              />
              <Button
                size="sm"
                className="gap-1"
                onClick={() => void addContact()}
                disabled={!!contactsErr && isMissingRelationMessage(contactsErr)}
              >
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </div>
            <ul className="divide-y rounded-lg border">
              {contacts.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between gap-2 p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {c.email}
                      {c.phone ? ` · ${c.phone}` : ""}
                      {c.channel ? ` · ${c.channel}` : ""}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void deleteContact(c.id)}
                    aria-label="Remove contact"
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </li>
              ))}
            </ul>
            {contacts.length === 0 && !contactsErr && (
              <p className="text-sm text-muted-foreground">No contacts yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
