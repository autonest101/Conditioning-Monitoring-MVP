import { useCallback, useEffect, useState } from "react";
import { supabase, edgeFunctionUrl, supabaseAnonKeyPublic } from "../../lib/supabaseClient";
import { useAuth } from "../../context/AuthContext";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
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
import type { UserProfileRow } from "../../types/access";

type TenantOpt = { id: string; name: string };

export function UsersTab() {
  const { session } = useAuth();
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [filterTenant, setFilterTenant] = useState<string>("all");
  const [users, setUsers] = useState<UserProfileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newDisplay, setNewDisplay] = useState("");
  const [newTenant, setNewTenant] = useState("");
  const [newRole, setNewRole] = useState<"ADMIN" | "CLIENT">("CLIENT");
  const [inviting, setInviting] = useState(false);

  const loadTenants = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.from("tenants").select("id,name").order("name");
    setTenants((data ?? []) as TenantOpt[]);
  }, []);

  const loadUsers = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setErr(null);
    let q = supabase.from("user_profiles").select("*").order("created_at", { ascending: false });
    if (filterTenant !== "all") {
      q = q.eq("tenant_id", filterTenant);
    }
    const { data, error } = await q;
    if (error) setErr(error.message);
    else setUsers((data ?? []) as UserProfileRow[]);
    setLoading(false);
  }, [filterTenant]);

  useEffect(() => {
    void loadTenants();
  }, [loadTenants]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const inviteUser = async () => {
    if (!supabase || !newEmail.trim() || !newPassword || !newTenant) {
      setErr("Email, password, and tenant are required.");
      return;
    }
    setInviting(true);
    setErr(null);
    try {
      const url = edgeFunctionUrl("create-platform-user");
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      const token = session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
      else if (supabaseAnonKeyPublic) {
        headers.Authorization = `Bearer ${supabaseAnonKeyPublic}`;
        headers.apikey = supabaseAnonKeyPublic;
      }
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          email: newEmail.trim(),
          password: newPassword,
          tenant_id: newTenant,
          role: newRole,
          display_name: newDisplay.trim() || null,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErr(body.error ?? `Edge function failed (${res.status})`);
        return;
      }
      setNewEmail("");
      setNewPassword("");
      setNewDisplay("");
      void loadUsers();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Invite failed");
    } finally {
      setInviting(false);
    }
  };

  const setActive = async (u: UserProfileRow, isActive: boolean) => {
    if (!supabase) return;
    setErr(null);
    const { error } = await supabase
      .from("user_profiles")
      .update({ is_active: isActive })
      .eq("id", u.id);
    if (error) setErr(error.message);
    else void loadUsers();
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
          <CardTitle className="text-base">Create user (edge function)</CardTitle>
          <CardDescription>
            Calls <code className="text-xs">create-platform-user</code> with the current session.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 max-w-3xl">
          <Input placeholder="Email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          <Input
            type="password"
            placeholder="Temporary password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <Input
            placeholder="Display name"
            value={newDisplay}
            onChange={(e) => setNewDisplay(e.target.value)}
          />
          <Select value={newTenant} onValueChange={setNewTenant}>
            <SelectTrigger>
              <SelectValue placeholder="Tenant" />
            </SelectTrigger>
            <SelectContent>
              {tenants.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={newRole}
            onValueChange={(v) => setNewRole(v as "ADMIN" | "CLIENT")}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ADMIN">ADMIN</SelectItem>
              <SelectItem value="CLIENT">CLIENT</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            className="sm:col-span-2 w-fit"
            disabled={inviting}
            onClick={() => void inviteUser()}
          >
            {inviting ? "Creating…" : "Create user"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <CardTitle className="text-base">User profiles</CardTitle>
            <CardDescription>Filter by tenant; activate or disable access.</CardDescription>
          </div>
          <Select value={filterTenant} onValueChange={setFilterTenant}>
            <SelectTrigger className="w-[220px]">
              <SelectValue placeholder="Tenant filter" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tenants</SelectItem>
              {tenants.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : users.length === 0 ? (
            <p className="text-sm text-muted-foreground">No rows in user_profiles.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {users.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <div>
                    <p className="font-medium">{u.email ?? u.id}</p>
                    <p className="text-xs text-muted-foreground">
                      {u.display_name ?? "—"} · {String(u.role ?? "—")} · tenant{" "}
                      {u.tenant_id?.slice(0, 8) ?? "—"}…
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant={u.is_active === false ? "default" : "secondary"}
                      onClick={() => void setActive(u, true)}
                    >
                      Activate
                    </Button>
                    <Button
                      size="sm"
                      variant={u.is_active === false ? "secondary" : "destructive"}
                      onClick={() => void setActive(u, false)}
                    >
                      Disable
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
