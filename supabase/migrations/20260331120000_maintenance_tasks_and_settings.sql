-- Maintenance tasks (Planner) — run in Supabase SQL editor or via CLI migrate
create table if not exists public.maintenance_tasks (
  id uuid primary key default gen_random_uuid(),
  pump_id text not null,
  alert_id text,
  recommended_action text,
  scheduled_date date,
  assigned_engineer text,
  created_at timestamptz not null default now()
);

create index if not exists maintenance_tasks_pump_id_idx on public.maintenance_tasks (pump_id);

-- Alert contacts (Settings)
create table if not exists public.alert_contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  role text,
  created_at timestamptz not null default now()
);

-- Tenant metadata (Settings)
create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique,
  created_at timestamptz not null default now()
);

-- App users / roles (Settings) — not auth.users; operational directory
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  display_name text,
  role text not null default 'viewer',
  created_at timestamptz not null default now()
);

alter table public.maintenance_tasks enable row level security;
alter table public.alert_contacts enable row level security;
alter table public.tenants enable row level security;
alter table public.app_users enable row level security;

-- Dev-friendly policies (replace with tenant-scoped policies in production)
drop policy if exists "maintenance_tasks_all" on public.maintenance_tasks;
drop policy if exists "alert_contacts_all" on public.alert_contacts;
drop policy if exists "tenants_all" on public.tenants;
drop policy if exists "app_users_all" on public.app_users;

create policy "maintenance_tasks_all" on public.maintenance_tasks for all using (true) with check (true);
create policy "alert_contacts_all" on public.alert_contacts for all using (true) with check (true);
create policy "tenants_all" on public.tenants for all using (true) with check (true);
create policy "app_users_all" on public.app_users for all using (true) with check (true);
