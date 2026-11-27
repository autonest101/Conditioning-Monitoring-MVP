-- Align DB columns with dashboard expectations (fleet_risk_snapshots, asset_risk_timelines).
-- Safe to re-run: uses IF EXISTS / IF NOT EXISTS guards.

-- --- fleet_risk_snapshots: canonical names risk_score / trend + multi-tenant columns ---
alter table public.fleet_risk_snapshots
  add column if not exists tenant_id uuid,
  add column if not exists fleet_id uuid,
  add column if not exists maintenance_window text;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'fleet_risk_snapshots' and column_name = 'fleet_risk_score'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'fleet_risk_snapshots' and column_name = 'risk_score'
  ) then
    alter table public.fleet_risk_snapshots rename column fleet_risk_score to risk_score;
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'fleet_risk_snapshots' and column_name = 'risk_trend'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'fleet_risk_snapshots' and column_name = 'trend'
  ) then
    alter table public.fleet_risk_snapshots rename column risk_trend to trend;
  end if;
end $$;

-- --- asset_risk_timelines: tenant + created_at (app selects payload + timestamps) ---
alter table public.asset_risk_timelines
  add column if not exists tenant_id uuid,
  add column if not exists created_at timestamptz default now();

update public.asset_risk_timelines
set created_at = coalesce(created_at, updated_at)
where created_at is null;

alter table public.maintenance_tasks
  add column if not exists tenant_id uuid;
