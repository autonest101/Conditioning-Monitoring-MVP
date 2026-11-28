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
