# Pump Reliability Cloud — Application Overview

**Product:** Pump Monitor Dashboard (`pump-monitor-dashboard`)  
**Stack:** React 19 · Vite 7 · TypeScript · React Router 7 · Tailwind · Supabase (Auth + Postgres + Realtime + Edge Functions)  
**Source root:** `pump-monitor-dashboard/`

This document describes how the application is structured, how auth and multi-tenancy work, what data contracts exist, which pages and components own which logic, and how a request flows from login to a live dashboard.

---

## 1. What this application is

An industrial **predictive maintenance / pump reliability** SaaS UI. Operators monitor vibration and temperature telemetry, review AI-derived risk and failure modes, plan maintenance, and manage alerts. Platform admins manage tenants, users, and which pages/features each tenant can see.

There are **two product surfaces**:

| Surface | Who | Entry |
|---------|-----|--------|
| **Client workspace** | Tenant users (`CLIENT` / `USER` / …) | `/login` → Client tab → `/overview` (or tenant default home) |
| **Admin console** | Platform admins (`ADMIN` / `SUPERADMIN` / …) | `/login` → Admin tab → `/admin/settings` |

All operational data is expected to live in **Supabase**. The UI uses the **anon key + user JWT**. Isolation for clients is enforced by **tenant_id filters in the app** plus **RLS** in the database. Admins intentionally skip client-side tenant filters and rely on RLS.

---

## 2. High-level architecture

```
Browser (Vite SPA)
  │
  ├─ AuthTenantProvider (AuthContext)
  │     session, role, tenantId, allowedPages, allowedFeatures
  │     → setAuthTenantRuntime() for query helpers
  │
  ├─ React Router
  │     /login
  │     /admin/*     → RequireAuth + RoleGuard(admin) + AdminLayout
  │     /* client    → RequireAuth + RoleGuard(client) + MainLayout
  │                        └─ ClientPageGuard + Outlet + AICopilot
  │
  └─ Supabase JS client
        Auth · PostgREST tables/views · Realtime · Edge Functions
```

### Key folders

| Path | Role |
|------|------|
| `src/pages/` | Route-level screens (client + `admin/`) |
| `src/components/` | Layout, auth guards, dashboard widgets, charts, UI primitives |
| `src/context/` | `AuthContext` (canonical); thin re-exports for older names |
| `src/lib/` | Supabase client, tenant query helpers, nav route resolution, column lists |
| `src/services/supabase/` | Data access bundles (insights, fleets, intelligence) |
| `src/services/ai/` | Client-side heuristics / forecast helpers (not always server AI) |
| `src/modules/` | Copilot rail, Risk Radar, Risk Timeline |
| `src/types/` | Domain models + access/tenancy contracts |
| `docs/*.csv` | Page↔table field inventories and schema review notes |
| `public/` | Static assets (e.g. `login-background.png`) |

### Runtime config

| Variable | Purpose |
|----------|---------|
| `VITE_SUPABASE_URL` | Supabase project URL (normalized; strips `/functions/v1/...` if pasted) |
| `VITE_SUPABASE_ANON_KEY` | Public anon key; if missing, `supabase === null` and UI degrades |
| `VITE_TENANT_ID` | Legacy unscoped-dev filter when no auth session |

Client bootstrap: `src/lib/supabaseClient.ts` (re-exported as `src/lib/supabase.ts`).

---

## 3. How it works end-to-end

### 3.1 Login and session

1. User opens `/login` (full-bleed industrial background + glass card).
2. Chooses **Admin** or **Client** tab and submits email/password.
3. App calls `supabase.auth.signInWithPassword`.
4. Role is read from **`v_user_access`** (fallback **`app_users`**).
5. Tab must match role family; mismatch → sign out + error.
6. Redirect:
   - Admin → `/admin/settings`
   - Client → `tenant_settings.default_home_page` or `/overview`

### 3.2 Profile hydrate (`AuthContext`)

On session restore or auth change:

1. Resolve access row (`v_user_access` → `app_users` → optional email lookup).
2. Normalize role → `"admin" | "client" | ""`.
3. For clients with `tenant_id`:
   - Load **`v_tenant_navigation`** (`is_enabled = true`) → `allowedPages`
   - Load **`v_tenant_features`** → `allowedFeatures`
   - Overlay **`tenant_settings`** (`allow_mobile_users`, `default_home_page`)
4. Publish runtime via `setAuthTenantRuntime` for `applyTenantFilter`.

If navigation view is empty/errors, **`DEFAULT_NAV`** in `AuthContext` is used.

### 3.3 Route guards

| Guard | Behavior |
|-------|----------|
| `RequireAuth` | Must have Supabase + session; clients must have `tenantId` |
| `RoleGuard` | Restricts `/admin/*` vs client layout; wrong role redirects |
| `ClientPageGuard` | Current path must match an allowed nav row (via `resolveNavRoutePath`); else redirect to first allowed page |

### 3.4 Data access pattern

Most pages:

```ts
const q = applyTenantFilter(supabase.from("…").select(…).eq(…));
```

`applyTenantFilter` (`src/lib/tenantQuery.ts` / `tenant.ts`):

- **Admin + session:** do **not** add `tenant_id` in the client (RLS expected).
- **Client + session:** `.eq("tenant_id", tenantId)` (missing tenant → sentinel UUID that returns no rows).
- **No session (legacy):** `.or(tenant_id.eq.VITE_TENANT_ID, tenant_id.is.null)`.

Writes that need a concrete tenant use `tenantIdForWrite()`.

### 3.5 Navigation resolution

Sidebar does **not** trust arbitrary `route_path` alone (misconfigured DB rows historically sent every link to Overview).

`src/lib/navRoutes.ts` resolves in order:

1. Exact **`page_key`** map (`overview` → `/overview`, `insights` → `/insights`, …)
2. Substring **hints** on `page_key`
3. Explicit `route_path`
4. Default `/overview`

**Excluded from left sidebar** (still routable if allowed):

- **Alerts** → header bell → `/alerts`
- **Deep Analysis** → button on AI Insights → `/analytics`

### 3.6 Realtime

Several screens subscribe to Postgres changes (e.g. `alerts`, `pump_readings`, `pump_features`, `pump_insights`, `maintenance_tasks`) so KPIs and lists refresh without a full reload.

---

## 4. Routing map

Defined in `src/App.tsx` (lazy pages + `Suspense`).

| Path | Role | Layout | Page module |
|------|------|--------|-------------|
| `/login` | Public | — | `Login` |
| `/admin` | Admin | `AdminLayout` | → `/admin/settings` |
| `/admin/settings` | Admin | `AdminLayout` | `AdminSettings` |
| `/` | Client | `MainLayout` | → `/overview` |
| `/overview` | Client | MainLayout | `Dashboard` |
| `/fleet` | Client | MainLayout | `FleetDashboard` *(routed; not in default nav keys)* |
| `/pumps` | Client | MainLayout | `PumpDetails` |
| `/alerts` | Client | MainLayout | `Alerts` |
| `/analytics` | Client | MainLayout | `Analytics` |
| `/planner` | Client | MainLayout | `Planner` |
| `/insights` | Client | MainLayout | `Insights` |
| `/failure-intelligence` | Client | MainLayout | `FailureIntelligence` |
| `/settings` | Client | MainLayout | `Settings` |
| unknown client path | Client | — | → `/overview` |
| unmatched | — | — | → `/login` |

`MainLayout` always mounts **Sidebar**, page **Outlet** (behind `ClientPageGuard`), and **AICopilot** side rail.

---

## 5. Auth & tenancy contracts

### 5.1 TypeScript contracts (`src/types/access.ts`)

| Type | Purpose |
|------|---------|
| `UserAccessViewRow` | Session hydrate from `v_user_access` / legacy users |
| `TenantNavigationViewRow` | Enabled pages for sidebar + page guard |
| `TenantFeatureViewRow` | Enabled features (loaded; client UI gating not widely wired yet) |
| `PageCatalogRow` / `TenantPageAccessRow` | Admin page-access management |
| `FeatureCatalogRow` / `TenantFeatureAccessRow` | Admin feature-access management |
| `TenantRow` / `TenantSettingsRow` | Tenant CRUD + settings |
| `UserProfileRow` | Users under a tenant (admin + optional client Settings) |
| `NormalizedRole` | `"admin" \| "client" \| ""` |

### 5.2 Role normalization

Raw DB roles map roughly as:

- **Admin family:** `ADMIN`, `OWNER`, `SUPERADMIN`, `PLATFORM_ADMIN`
- **Client family:** `CLIENT`, `USER`, `VIEWER`, `MEMBER`

`is_super_admin` is carried from access view for elevated admin behavior.

### 5.3 Default navigation catalog

| `page_key` | Label | App route |
|------------|-------|-----------|
| `overview` | Overview | `/overview` |
| `insights` | AI Insights | `/insights` |
| `planner` | Maintenance Planner | `/planner` |
| `assets` | Asset Details | `/pumps` |
| `alerts` | Alerts | `/alerts` |
| `analytics` | Deep Analysis | `/analytics` |
| `failure_library` | Failure Library | `/failure-intelligence` |
| `settings` | Settings | `/settings` |

Admin enables/disables these per tenant via **Page Access** (`page_catalog` + `tenant_page_access`), surfaced through **`v_tenant_navigation`**.

---

## 6. Domain data model (Supabase)

### 6.1 Access / platform tables & views

| Object | Used for |
|--------|----------|
| `v_user_access` | Who the user is: tenant, role, display name, super-admin |
| `v_tenant_navigation` | Enabled pages for a tenant |
| `v_tenant_features` | Enabled features for a tenant |
| `app_users` | Legacy user↔tenant fallback |
| `tenants` | Tenant directory |
| `tenant_settings` | `allow_mobile_users`, `default_home_page` |
| `user_profiles` | Provisioned users (admin Users tab; client Settings when mobile allowed) |
| `page_catalog` / `tenant_page_access` | Page entitlements |
| `feature_catalog` / `tenant_feature_access` | Feature entitlements |

### 6.2 Operational tables

| Table | Role in product |
|-------|-----------------|
| `pumps` | Assets (name, location, model, status, `fleet_id`, module/hub links) |
| `fleets` | Optional fleet grouping |
| `pump_readings` | Time-series RMS / temperature telemetry |
| `pump_features` | Derived features (anomaly, trends, spectral stats) |
| `pump_insights` | AI / model outputs (health, severity, recommendation, checklist, reasoning payload) |
| `alerts` / `alert_history` | Operational alerts + status audit trail |
| `alert_contacts` | Notification contacts per tenant |
| `modules` / `hubs` | Edge hardware inventory / health |
| `maintenance_tasks` | Planner tasks persisted in DB |
| `fleet_risk_snapshots` | Fleet-level risk KPIs |
| `asset_risk_timelines` | Per-asset degradation timeline payloads |
| `failure_mode_library` | Knowledge base for Failure Library page |

### 6.3 Edge functions

| Function | Caller | Purpose |
|----------|--------|---------|
| `ai-copilot` | `AICopilot` | Chat / Q&A with pump context |
| `create-platform-user` | Admin `UsersTab` | Provision Auth user + profile |

### 6.4 Field-level UI mapping

See inventory CSVs (authoritative for column-level linkage):

- `docs/ui-supabase-mapping.csv`
- `docs/manual-review-01-client-data-and-supabase-linkage.csv`
- `docs/manual-review-02-supabase-schema-rules-and-relationships.csv`
- `docs/data-inventory-linkage-review.csv`

---

## 7. Domain TypeScript models (`src/types/index.ts`)

Core UI-facing types (mapped from DB rows in pages/services):

| Type | Meaning |
|------|---------|
| `Pump` / `PumpSummary` / `PumpDetails` | Asset identity + health summary |
| `Alert` | Normalized alert for lists/widgets |
| `EnhancedInsight` / `AIInsights` / `AIReasoning` | Structured AI insight UI |
| `FailurePrediction` | Failure mode probability / TAT / urgency |
| `FleetRiskMetrics` | Fleet KPI cards (Risk Radar) |
| `AssetRiskTimeline` / `RiskTimelineStage` | Degradation stages |
| `MaintenancePlan` / `MaintenanceAction` | Planner shapes |
| `FailureTypeLibrary` / `FailureStageInfo` | Failure Library documents |
| `ForecastDataPoint` / `AnomalyEvent` | Analytics overlays |
| `AICopilotState` | Copilot UI state |

Loose DB row type: `PumpInsight` (index signature for evolving columns).

Display helpers (UI-only rounding): `src/lib/formatDisplay.ts` (`fmtDecimal2`, `fmtWhole`).

Shared select column lists: `src/lib/supabaseColumns.ts`.

---

## 8. Pages — responsibilities & logic

### 8.1 Login (`src/pages/Login.tsx`)

- Full-viewport background (`/login-background.png`) + dark gradients + glass card.
- Admin/Client tabs, password sign-in, role verification, redirects.
- Handles missing Supabase config gracefully.

### 8.2 Overview — `/overview` (`Dashboard.tsx`)

**Purpose:** Fleet-at-a-glance health.

**Logic highlights:**

- Load pumps (tenant-filtered) + fleets; fleet selector.
- **RiskRadar** fleet KPIs.
- Asset list → navigate to `/pumps?id=…`.
- **RecentAlerts**, **AIInsightsPanel** for a selected/first pump.
- Realtime subscriptions on alerts / readings / features / insights.

### 8.3 AI Insights — `/insights` (`Insights.tsx`)

**Purpose:** Deep per-asset risk narrative.

**Query params:** `fleet`, `asset`.

**Logic highlights:**

- `fetchInsightsDataBundle` maps `pump_insights` (+ features / timeline) into sections: risk summary, reasoning, cost impact, mitigation checklist, failure predictions, features.
- **RiskTimeline** for degradation stages.
- **Deep Analysis** button → `/analytics?pump_id=…` when analytics is allowed.

### 8.4 Maintenance Planner — `/planner` (`Planner.tsx`)

**Purpose:** Unified work board.

**Sources merged into cards:**

1. OPEN `alerts`
2. Latest `pump_insights.mitigation_checklist`
3. `maintenance_tasks`

**Lifecycle:** `OPEN → IN_PROGRESS → COMPLETED`.  
DB-backed tasks update `maintenance_tasks`; synthetic alert/AI rows may persist lifecycle in **`localStorage`** (`planner_lifecycle_v2`). Can create tasks from alerts.

### 8.5 Asset Details — `/pumps` (`PumpDetails.tsx`)

**Purpose:** Single-asset deep dive.

**Params:** `id`, `fleet`.

**Shows:** pump metadata, live sensors, vibration/temperature charts, FFT/spectrum modal, features, linked modules/hubs, alerts, insight snippets, editable pump form where applicable.

### 8.6 Alerts — `/alerts` (`Alerts.tsx`)

**Purpose:** Alert inbox and triage.

**Logic:** Filters (fleet, pump, severity, status, date). Status transitions `OPEN → ACKNOWLEDGED / RESOLVED` write **`alerts`** + **`alert_history`**. Opened primarily from header bell.

### 8.7 Deep Analysis — `/analytics` (`Analytics.tsx`)

**Purpose:** Feature trends, telemetry charts, FFT, client-side forecast/anomaly helpers (`fleetIntelligence` / local generators).

**Param:** `pump_id`. Not in sidebar; entered from Insights.

### 8.8 Fleet Dashboard — `/fleet` (`FleetDashboard.tsx`)

**Purpose:** Aggregated fleet KPIs, device health (module/hub online if `last_seen` within ~5 minutes), pump table with latest reading/features, open alerts, latest `fleet_risk_snapshots`.

Not part of `DEFAULT_NAV` / exact `page_key` map — only reachable if tenant navigation includes it (or page guard allows empty nav).

### 8.9 Failure Library — `/failure-intelligence` (`FailureIntelligence.tsx`)

**Purpose:** Browse `failure_mode_library` documents (types, stages, causes, detection/prevention).

### 8.10 Settings — `/settings` (`Settings.tsx`)

**Purpose:** Client workspace admin.

- Workspace card (tenant name/id, mobile flag).
- If `allowMobileUsers`: list `user_profiles`.
- Manage `pumps`, `hubs`, `modules`, `alert_contacts`.
- Optional SQL help for missing tables.

### 8.11 Admin Settings — `/admin/settings` (`AdminSettings.tsx`)

| Tab | File | Logic |
|-----|------|-------|
| Tenants | `TenantsTab.tsx` | CRUD `tenants`; upsert `tenant_settings` |
| Users & access | `UsersTab.tsx` | List/manage `user_profiles`; invite via `create-platform-user` |
| Page access | `PageAccessTab.tsx` | Toggle `tenant_page_access` against `page_catalog` |
| Feature access | `FeatureAccessTab.tsx` | Toggle `tenant_feature_access` against `feature_catalog` |

---

## 9. Layout & shared components

### 9.1 Layout

| Component | Role |
|-----------|------|
| `MainLayout` | Sidebar + guarded `Outlet` + `AICopilot` |
| `AdminLayout` | Minimal admin chrome + settings + sign out |
| `Sidebar` | Tenant-branded nav from `allowedPages` (minus alerts/analytics) |
| `Header` | Title/subtitle, theme toggle, open-alert count, bell → `/alerts` |

### 9.2 Auth components

`RequireAuth`, `RoleGuard`, `ClientPageGuard`, `ProtectedRoute` (session-only; not primary in `App.tsx`).

### 9.3 Dashboard / charts / AI UI

| Area | Examples |
|------|----------|
| Dashboard widgets | `FleetSelector`, `PumpSelector`, `RecentAlerts`, `LiveSensorPanel`, `HardwareStatus`, `SummaryCard`, `StatusBadge`, `PumpForm` |
| Charts | `VibrationChart`, `TemperatureChart`, `AxisVibrationChart` |
| Spectrum | `SpectrumModal` + `utils/fft.ts`, `spectrumRules.ts` |
| AI panel | `AIInsightsPanel` |
| UI kit | Radix-based `button`, `card`, `dialog`, `select`, `badge`, `input`, `progress`, `skeleton`, … |

### 9.4 Feature modules

| Module | Path | Behavior |
|--------|------|----------|
| **AI Copilot** | `modules/copilot/AICopilot.tsx` | Right rail; needs pump context from `/pumps?id=` or `/insights?asset=`; gathers readings/features/insights/alerts; POST `ai-copilot` |
| **Risk Radar** | `modules/risk-radar/RiskRadar.tsx` | Fleet KPI cards via `fetchFleetRiskMetrics` |
| **Risk Timeline** | `modules/timeline/RiskTimeline.tsx` | Stages from `asset_risk_timelines` or synthesized from insights |

### 9.5 Services layer

| File | Responsibility |
|------|----------------|
| `services/supabase/api.ts` | Thin table getters |
| `services/supabase/fleets.ts` | Fleet list (table or distinct `pumps.fleet_id`) |
| `services/supabase/insightsPageData.ts` | Insights page data bundle / mappers |
| `services/supabase/intelligenceData.ts` | Fleet risk, asset timelines, failure library |
| `services/aiEngine.ts` | Local heuristic AI helpers |
| `services/ai/fleetIntelligence.ts` | Forecast / anomaly helpers used by Analytics |

---

## 10. Business logic patterns worth knowing

1. **Tenant filter + RLS:** Clients filter in app; admins skip filter and trust RLS.
2. **Page entitlement vs feature entitlement:** Pages gate routes via `ClientPageGuard`. Features load into context but are **not consistently used** to hide widgets yet.
3. **Nav key beats DB path:** Prevents broken sidebars when `route_path` is wrong/shared.
4. **Sidebar exclusions:** Alerts and Deep Analysis are intentional UX choices, not “missing pages.”
5. **Planner hybrid persistence:** Mix of DB tasks and `localStorage` lifecycle for non-DB cards.
6. **Graceful null Supabase:** Screens show configure / empty states instead of crashing.
7. **Derived metrics:** If `fleet_risk_snapshots` is empty, intelligence helpers can derive from `pump_insights`.
8. **Device online heuristic:** Module/hub “online” ≈ `last_seen` within 5 minutes.
9. **Alert lifecycle audit:** Status changes write `alert_history`.
10. **Dark UI default:** `main.tsx` forces `dark` class on `documentElement`; Header can also toggle via `localStorage` `theme`.

---

## 11. Request / data flow diagrams

### Auth → page

```
Login
  → signInWithPassword
  → v_user_access / app_users (role + tenant)
  → AuthProvider hydrate (nav + features + settings)
  → RoleGuard
       admin → AdminSettings (tenants/users/pages/features)
       client → MainLayout
                  → ClientPageGuard(allowedPages)
                  → Page (Dashboard / Insights / …)
                       → applyTenantFilter(supabase.from(...))
```

### Insights → Deep Analysis

```
/insights?asset=PUMP
  → fetchInsightsDataBundle(pump_insights, features, timeline)
  → [Deep Analysis] → /analytics?pump_id=PUMP
       → pump_features + pump_readings charts + FFT / forecasts
```

### Alert triage

```
Header bell (OPEN count) → /alerts
  → filter list
  → ACK / RESOLVE
       → alerts.update
       → alert_history.insert
```

### Copilot

```
User on /pumps?id=… or /insights?asset=…
  → AICopilot gathers context rows
  → POST /functions/v1/ai-copilot
  → render assistant reply
```

---

## 12. Admin vs client responsibility split

| Concern | Client | Admin |
|---------|--------|-------|
| Operational monitoring | Yes | No (console only) |
| Tenant CRUD | No | Yes |
| User invite / roles | Limited (profiles if mobile) | Yes |
| Enable pages/features | Consumes | Configures |
| Cross-tenant queries | Never (filtered) | App skips filter; RLS decides |

---

## 13. Known gaps / drift (as of codebase review)

- **`allowedFeatures`** is hydrated but rarely used for UI gating on client pages.
- **`/fleet`** is implemented and routed but **not** in default `page_key` exact map / `DEFAULT_NAV`.
- **`zustand`** is a dependency; no active store usage under `src/` was found.
- **`formatDisplay` helpers** exist; not all metric UIs import them yet.
- Older CSV rows may still mention Settings using `app_users`; current Settings prefers **`user_profiles`** when mobile users are allowed.
- `README.md` may still mention older mock-API / React 18 wording; live path is Supabase + multi-tenant auth as above.
- `supabase/migrations/` may be empty in-repo — schema lives in the hosted Supabase project / external SQL.

---

## 14. How to run

```bash
cd pump-monitor-dashboard
# set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev      # Vite dev server
npm run build    # tsc -b && vite build
```

Credentials are **not** stored in the repo; they live in **Supabase Auth** (created in Dashboard or via `create-platform-user`).

---

## 15. Quick file index

| Concern | Start here |
|---------|------------|
| Routes | `src/App.tsx` |
| Auth / tenancy | `src/context/AuthContext.tsx` |
| Nav resolution | `src/lib/navRoutes.ts` |
| Tenant query filter | `src/lib/tenantQuery.ts`, `src/lib/tenant.ts` |
| Supabase client | `src/lib/supabaseClient.ts` |
| Access types | `src/types/access.ts` |
| Domain types | `src/types/index.ts` |
| Insights data | `src/services/supabase/insightsPageData.ts` |
| Intelligence / risk | `src/services/supabase/intelligenceData.ts` |
| UI↔DB inventory | `docs/ui-supabase-mapping.csv` |

---

*This document reflects the application structure and behavior as implemented in the `pump-monitor-dashboard` source tree. Database RLS policies and Edge Function implementations live in Supabase and may evolve independently of this frontend.*
