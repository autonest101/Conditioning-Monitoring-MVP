# SENTINEL Monitor V1.1.2 — Release candidate (28 November 2026)

**Product:** SENTINEL — Industrial Asset Intelligence Platform by AUTONEST  
**Pilot:** Radisson RED Dubai Silicon Oasis (tenant code 0005)  
**Branch:** `feature/sentinel-monitor-v1.1`  
**Tag:** `sentinel-monitor-v1.1.2`  
**Release candidate SHA:** see Git tag target (documentation commit on top of `db701a25d3f42a8672e46273988e55f75e6019f0`).

This is a documentation and freeze checkpoint. No new product features. Production is **not** promoted by this release.

## Previous references

| Version | Git object |
| --- | --- |
| V1.1.0 freeze | `2be2271f645aba66324519aa196f44c5b0b116dc` (`sentinel-monitor-v1.1.0`) |
| V1.1.1 commissioning | `c627906ad8f01c822d0837575f0926ab52b7a777` (`sentinel-monitor-v1.1.1`) |
| JSONB schema correction | `db701a25d3f42a8672e46273988e55f75e6019f0` |
| Compact V1.1 workspace | `e1c4d9678e04d93ca2c85b76b3f3228b653144c3` |
| Pilot V1.0 | `8b0a35598f53953eb119b6bd8678cda3b5531b3b` |
| Historical `main` | `f9ce04df9a2585a4b0f855f45945be28f5b659c5` |

Existing V1.1.0 and V1.1.1 tags were not moved.

## Asset commissioning (V1.1.1 + schema patch)

- Private `asset-media` photographs via authenticated `createSignedUrl` (300 s). Memory cache only; cleared on sign-out and tenant change. Click-to-enlarge preview. Placeholder if missing or retrieval fails.
- Equipment specifications from `pumps` columns plus `technical_specs` JSONB. No raw JSON. Rated flow/head only when present.
- `specification_verification_status` is **not** a table column. It is read from `technical_specs.specification_verification_status`. PROVISIONAL shows “Specifications pending verification”.
- Nameplate preview when `nameplate_photo_path` is set.
- No client upload/edit/delete. No `getPublicUrl`. No service-role in the frontend.

Pilot asset (commissioning data, not a UI redesign): ETS Room 4 / `0005-001-001-001` / Tertiary Chilled Water Pump. Photographs: `0005/0005-001-001-001/asset-photo.jpg` and `equipment-specification.jpg`. Rated power 37 kW; flow 60 L/s (216 m³/h); head 40 m; RPM unknown; status PROVISIONAL.

## Automated tests (this candidate)

| Gate | Result |
| --- | --- |
| Vitest | PASS — 36 tests |
| TypeScript (`tsc -b`) | PASS |
| Production build | PASS |
| ESLint | FAIL as a clean run — 44 errors / 4 warnings. Two additional `react-hooks/set-state-in-effect` findings in `AssetPrivateImage.tsx` (signed-URL load). Remainder pre-existing. Not treated as a security defect. |

## Functional acceptance

| Item | Result |
| --- | --- |
| Radisson / DUCA login, four-page smoke, desktop/mobile | NOT VERIFIED — no authenticated browser session in this run |
| Live RAW sequence 10010 | NOT VERIFIED |
| Sequence 10010 geometry/unit tests | PASS (fixture/display) |
| Sequence 10020 PARTIAL not FFT-eligible | PASS (unit tests) |
| JSONB PROVISIONAL + flow/head payload | PASS (unit tests) |
| Unknown RPM / VFD / bearing not invented in UI | PASS (source: Actual RPM “Not verified”; VFD/bearing not shown) |

## Security validation

Database RLS / SQL 78A–78C as reported by the product owner: photographs exist; DUCA sees zero Radisson objects under simulated RLS; schema confirmed. SQL 78D/78E: NOT VERIFIED here.

| Item | Result |
| --- | --- |
| Anonymous REST table reads | PASS — HTTP 401 on `pumps` |
| Anonymous GET/SIGN of Radisson photo paths | PASS as non-grant — HTTP 400 `NoSuchKey` (no signed URL issued). Not a 401/403 label. |
| Anonymous upload probe | NOT VERIFIED as explicit deny — HTTP 400, not a successful write |
| Radisson own photo GET/SIGN | NOT VERIFIED (no Radisson session) |
| DUCA denied Radisson photos | NOT VERIFIED via Storage API (SQL 78B PASS per owner) |
| CLIENT write denial via HTTP | NOT VERIFIED |
| Two-tenant table isolation via HTTP | NOT VERIFIED |
| Signed URL TTL 300 s, memory-only, cache clear on sign-out/tenant | PASS (source) |
| No service-role / no `getPublicUrl` | PASS (source) |
| `raw-waveforms` policies unchanged in this release | PASS (no code/policy change) |
| HTTP extension RPC (`OPTIONS /rest/v1/rpc/http_get` = 200) | FAIL — still exposed; POST not executed |
| `ingest-raw-window` without JWT | PASS — 401 |
| `ingest-raw-window` with public anon JWT | FAIL — 400 payload validation (anon JWT accepted) |
| `generate-insights` with public anon JWT | FAIL — 400 `module_ref missing` |
| Independent gateway identity | FAIL / NOT VERIFIED |

## Preview and production

| Item | Result |
| --- | --- |
| Corrected commit on GitHub feature branch | PASS — `db701a25d3f42a8672e46273988e55f75e6019f0` |
| GitHub Preview deployment | PASS created — id `8130761887`, SHA `db701a2…`, environment Preview |
| Preview unique URL | `https://conditioning-monitoring-6mhpwljvn-autonest101s-projects.vercel.app` — responds with Vercel/Next protection chrome, not the Vite app bundle. Application UI **NOT VERIFIED**. Treat as protected; do not share as an open client URL. |
| Preview SHA vs Vite assets | NOT VERIFIED |
| Env var **names** (expected) | `VITE_SUPABASE_ANON_KEY`, optional `VITE_SUPABASE_URL` — values NOT VERIFIED |
| Production alias | https://conditioning-monitoring-mvp.vercel.app/ — SENTINEL HTML **PASS**; `/overview` HTTP **404 FAIL** (no SPA rewrite on alias) |
| Production GitHub deployment | id `8126033552`, SHA `2be2271f645aba66324519aa196f44c5b0b116dc` (V1.1.0), unique URL `https://conditioning-monitoring-71m9ouetd-autonest101s-projects.vercel.app` |
| V1.1.2 on production alias | NOT VERIFIED / not intended |

No `vercel --prod`. No new Vercel or Supabase project.

## Known limitations

- Specifications remain PROVISIONAL.
- Rated and actual motor RPM are not confirmed.
- Temperature monitoring is not commissioned.
- Sensor and gateway heartbeat monitoring is not commissioned.
- Automated fault alerting is not commissioned.
- Bearing-fault and predictive models are not validated.
- Live telemetry freshness depends on site connectivity.
- Combined FFT is RSS of axis spectra, not FFT of vector magnitude.
- 288 valid measurements is a collection target, not an approved baseline.
- Previously issued signed URLs may remain usable until expiry.

## Outstanding production blockers

1. Public `http` extension RPC still OPTIONS-visible to anon/authenticated.
2. Edge Functions accept the public anon JWT as caller identity (`ingest-raw-window`, `generate-insights`).
3. Authenticated two-tenant HTTP isolation and CLIENT write-denial not re-run in this session.
4. Authenticated Storage GET/SIGN for Radisson vs DUCA not re-run in this session.
5. Live 10010 RAW and four-page client smoke not executed.
6. Production alias `/overview` 404 (SPA fallback). Fix would be a Vercel rewrite — **not applied** without approval.

## Rollback

- **Do not promote V1.1.2** until the owner clears blockers.
- Git rollback of commissioning: `2be2271f645aba66324519aa196f44c5b0b116dc` (V1.1.0).
- Git rollback of compact UI: `e1c4d9678e04d93ca2c85b76b3f3228b653144c3`.
- Vercel: restore prior Production deployment `8126033552` (SHA `2be2271…`) or historical March deployment `4104832182` (SHA `f9ce04d…`) from the existing project dashboard.
- Production URL stays https://conditioning-monitoring-mvp.vercel.app/

## Recommendation

**NO-GO** for production promotion of V1.1.2.

---

# SENTINEL Monitor V1.1.1 — Asset commissioning patch

**Release:** patch on frozen V1.1.0 (`sentinel-monitor-v1.1.0`).  
**Does not retag V1.1.0.** Not automatically promoted to production.

Asset Details only:

- Authorized `asset-media` photographs via authenticated short-lived signed URLs (300 s). Fallback placeholder if missing or retrieval fails. Click to enlarge.
- Equipment specifications from `pumps` columns and `technical_specs` JSONB (no raw JSON). Rated flow/head shown only when present. Provisional verification note when status is PROVISIONAL.
- Specification plate preview when `nameplate_photo_path` is set.
- No client upload/edit/delete. No `getPublicUrl`. Signed URLs are memory-only and cleared on sign-out or tenant change.

---

# SENTINEL Monitor V1.1.0 — Final production freeze

**Product:** SENTINEL — Industrial Asset Intelligence Platform by AUTONEST  
**Application version:** SENTINEL Monitor V1.1  
**Release date:** 28 November 2026  
**Pilot:** Radisson RED Dubai Silicon Oasis  

UI, functionality and architecture are frozen at this revision. This document records freeze corrections only. No new pages, roadmap features, firmware changes or database migrations are included.

## Freeze corrections

1. Asset Details vibration trend tooltip: blue series is RMS; orange series is Peak.
2. Duplicate Engineering RPM overlay removed from Deep Analysis. Reference RPM remains beside the FFT.
3. Duplicate signal quality metrics card removed. Unique fields such as static gravity magnitude remain on the Signal quality panel.
4. Dynamic acceleration (waveform, FFT amplitude, RMS/peak KPIs) displays in mg by default. Stored calculations remain in g; display conversion is `g × 1000`.
5. Machine types are formatted for display (`centrifugal_pump` → Centrifugal Pump).
6. Full user display name is available on profile button hover and untruncated in the profile menu.
7. Asset Group selectors appear when more than one authorized group exists.
8. Latest received diagnostic capture is labelled separately from the latest complete FFT-eligible capture. Deep Analysis defaults to the latest FULL window.
9. 288 valid measurements is a collection target. Reaching the count does not confirm a validated baseline.

## Preserved client path

Overview, Asset Details, Deep Analysis, Alerts; tenant-scoped access; read-only CLIENT; Action Centre; rolling 24-hour counts; asset condition as Baseline Learning until engineering approval; specifications and photo placeholder; historical trends; monitoring devices; collapsed maintenance; time waveform and FFT; capture selection; signal quality; CSV export; historical data when the live link is stale.

## Automated validation (this freeze)

| Gate | Result |
| --- | --- |
| Vitest | 32 passed |
| Typecheck (`tsc -b`) | pass |
| Production build (`vite build`) | pass |
| ESLint | 42 errors / 2 warnings — pre-existing; none introduced as a freeze-gate failure |
| Sequence 10010 display geometry | RMS 12.465 mg, peak 24.142 mg, crest ≈ 1.94, Δf 1.667 Hz, Nyquist 100 Hz, combined amplitude ≈ 6.10 mg (conversion tests; live RAW not loaded in this session) |
| Sequence 10020 | PARTIAL is not FFT-eligible; default window picker prefers FULL 10010 over later PARTIAL 10020 |

## Security verification

Anonymous REST (anon key, no user JWT) against the existing project returned **401** for `pumps`, `module_telemetry`, `signal_windows` and `v_user_access`. Anonymous table reads are denied.

The following **mandatory gates remain incomplete**, so production is **not** promoted:

- Tenant isolation with two authenticated tenants
- Read-only CLIENT write denial (authenticated client session)
- Protected storage object access
- RPC permission matrix
- Edge Function authentication (ingest function name was not invoked; a generic POST returned 404)

Existing RLS and CLIENT read-only behaviour in application code are unchanged. The browser client still uses only the public anon key (no service-role).

## Deployment

- Production URL (unchanged): https://conditioning-monitoring-mvp.vercel.app/
- Git branch: `feature/sentinel-monitor-v1.1`
- Tag: `sentinel-monitor-v1.1.0` (points at this freeze commit)
- **Rollback git reference:** `e1c4d96` (SENTINEL Monitor V1.1 compact workspace, immediately prior to this freeze)
- **Prior pilot git reference:** `8b0a355` (SENTINEL Pilot V1.0)
- **`main`:** `f9ce04d` (not this client workspace)

No new Vercel or Supabase project. Preview may be created by the existing Git integration; production is not aliased until security gates pass.

## Known limitations

- Temperature remains Not available for SENTINEL modules.
- Actual RPM, asset photos, gateway heartbeat and clipping are not recorded.
- Combined FFT is RSS of axis spectra, not FFT of vector magnitude.
- 288-sample / 24 h collection is not an approved baseline.
- Incomplete captures are listed as received data and are withheld from standard FFT.
- Pre-existing ESLint `react-hooks/set-state-in-effect` findings remain on unmodified pages.

## Freeze status

Code freeze for SENTINEL Monitor V1.1 is in effect after this commit. Production alias freeze follows only after mandatory security and live 10010 RAW verification.
