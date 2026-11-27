# Radisson RED Dubai Silicon Oasis — pilot client release

Branch: `radisson-red-pilot-client`

Pilot identifiers (directory only — **not** used for authorization):

| Field | Value |
|-------|--------|
| Tenant code | 0005 |
| Tenant UUID | eba284e9-ded3-4ff4-bdc1-e596d8f97a13 |
| Tenant name | Radisson RED Dubai Silicon Oasis |
| Pump UUID | 02319370-58f5-4f12-871e-ecd9056ddd61 |
| Pump ref | 0005-001-001-001 |
| Module ref | 0005-001-001-001-001 |
| Gateway ref | 0005-001-001 |

Access is always the authenticated user's `v_user_access` / `tenant_id`. RLS must enforce isolation.

## Client pages

Configure `tenant_page_access` for this tenant to:

- Overview (`/overview`)
- Asset Details (`/pumps`)
- Deep Analysis (`/analytics`)
- Alerts (`/alerts`)

Do not expose admin routes to CLIENT roles (`RoleGuard`).

## Data sources

- Summary: `module_telemetry` (`vibration_rms_g`, `peak_g`, battery, RSSI, `captured_at` as received time Asia/Dubai)
- Valid waveform flag: `sensor_status` bit 1 (mask 2)
- RAW: `signal_windows.raw_payload_json` (object or JSON string), fallback Storage `raw-waveforms`

## Hardware assumptions

- ADXL362, 0.001 g/count
- Fs = 200 Hz, N = 120, 600 ms, Nyquist 100 Hz, Δf ≈ 1.667 Hz
- Temperature: Not Available
- RPM: optional unverified 3000 RPM overlay

## Security blockers (verify before production login)

Frontend uses **only** `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`.

Confirm in Supabase (do not deploy until true):

1. RLS on `module_telemetry`, `signal_windows`, `pumps`, `alerts` filters `tenant_id` to the JWT user's tenant.
2. Clients cannot UPDATE/INSERT/DELETE measurements, `user_profiles`, hardware inventory.
3. Private bucket `raw-waveforms` allows authenticated SELECT for own tenant only.
4. Realtime publication does not leak other tenants.
5. No security-definer views that bypass tenant checks.

If policies are missing, add a **reviewed** SQL migration — none is applied automatically in this release.

## Rollback

`git checkout main` (or previous tag) and redeploy the dashboard. No schema migrations were applied.

## Screens to verify

1. Login as Radisson client → Overview shows single asset (client name, RMS/peak, battery, Dubai time, connectivity, observations, baseline).
2. Asset Details → last valid values with stale flag if delayed; temperature Not Available; no pump editor.
3. Deep Analysis → RAW selector, XYZ chart, exact-length DFT, peak table, optional RPM overlay, CSV export.
4. Alerts → tenant-scoped only.
5. Admin login cannot be used as this client; this client cannot open `/admin`.
