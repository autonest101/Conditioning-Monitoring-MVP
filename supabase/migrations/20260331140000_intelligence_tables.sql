-- Intelligence UI backing tables (see src/services/supabase/intelligenceData.ts)
--
-- fleet_risk_snapshots: latest row drives Dashboard "AI Risk Radar" (fetchFleetRiskMetrics).
-- asset_risk_timelines: one row per pump_id; payload = full AssetRiskTimeline JSON (fetchAssetRiskTimeline).
-- failure_mode_library: rows with document = full FailureTypeLibrary JSON; sort_order for display (fetchFailureTypeLibrary).
-- If tables are empty or missing, the app falls back to services/ai/fleetIntelligence.ts mocks.
--
-- Example (failure_mode_library.document must match FailureTypeLibrary in src/types):
-- insert into public.failure_mode_library (failure_type, document, sort_order) values (
--   'Bearing Failure',
--   '{"type":"Bearing Failure","description":"...","commonCauses":[],"stages":[],"typicalProgressionTime":"","detectionMethods":[],"preventionStrategies":[]}'::jsonb,
--   1
-- );

create table if not exists public.fleet_risk_snapshots (
  id uuid primary key default gen_random_uuid(),
  fleet_risk_score int not null,
  risk_trend text not null check (risk_trend in ('improving', 'stable', 'worsening')),
  risk_trend_percent numeric,
  predicted_failures_30d int,
  assets_trending_worse int,
  estimated_downtime_cost numeric,
  maintenance_load jsonb not null default '{}',
  critical_assets text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists fleet_risk_snapshots_created_at_idx
  on public.fleet_risk_snapshots (created_at desc);

create table if not exists public.asset_risk_timelines (
  pump_id text primary key,
  asset_name text,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.failure_mode_library (
  id uuid primary key default gen_random_uuid(),
  failure_type text not null unique,
  document jsonb not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists failure_mode_library_sort_idx
  on public.failure_mode_library (sort_order);

-- Seed one fleet snapshot (matches previous mock defaults)
insert into public.fleet_risk_snapshots (
  fleet_risk_score,
  risk_trend,
  risk_trend_percent,
  predicted_failures_30d,
  assets_trending_worse,
  estimated_downtime_cost,
  maintenance_load,
  critical_assets
)
select
  67,
  'worsening',
  12,
  2,
  3,
  145000,
  '{"week1":24,"week2":18,"week3":32,"week4":16}'::jsonb,
  array['pump-004', 'pump-002']::text[]
where not exists (select 1 from public.fleet_risk_snapshots limit 1);

alter table public.fleet_risk_snapshots enable row level security;
alter table public.asset_risk_timelines enable row level security;
alter table public.failure_mode_library enable row level security;

drop policy if exists "fleet_risk_snapshots_all" on public.fleet_risk_snapshots;
drop policy if exists "asset_risk_timelines_all" on public.asset_risk_timelines;
drop policy if exists "failure_mode_library_all" on public.failure_mode_library;

create policy "fleet_risk_snapshots_all" on public.fleet_risk_snapshots
  for all using (true) with check (true);
create policy "asset_risk_timelines_all" on public.asset_risk_timelines
  for all using (true) with check (true);
create policy "failure_mode_library_all" on public.failure_mode_library
  for all using (true) with check (true);
