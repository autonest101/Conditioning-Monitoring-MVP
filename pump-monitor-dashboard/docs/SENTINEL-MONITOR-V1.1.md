# SENTINEL Monitor V1.1

Application version: **SENTINEL Pilot V1.1**  
Product: SENTINEL — Industrial Asset Intelligence Platform by AUTONEST.

## Release notes (P0)

- Compact layouts, page subtitles, sidebar order Overview → Asset Details → Deep Analysis → Alerts.
- User profile menu (display name / email fallback), theme, sign-out, mg/g preference.
- Shared asset hierarchy selectors with session + URL context.
- Overview: 24 h measurement counts, Action Centre, asset-group table filter, baseline progress.
- Asset Details: combined specifications + photo placeholder, condition monitoring, monitoring-device tables, collapsed maintenance.
- Deep Analysis: side-by-side charts with expand, RPM in the FFT panel, consolidated signal quality.
- Alerts: filter-consistent KPIs, commissioning notice, CLIENT remains read-only.

## Database fields not available (truthful UI)

Manufacturer, serial, VFD/fixed-speed, orientation, SENTINEL install date, application, actual RPM, asset photos, gateway heartbeat/Wi-Fi/queue/uptime, sensor pulse, clipping, approved baseline records.

## Proposed SQL (not executed)

Private `asset-images` bucket with tenant-scoped RLS. Persistent `asset_baselines` approval table. Device heartbeat tables. No production migrations in this release.

## Security

Preserve existing RLS read-only CLIENT posture. Isolation API tests remain a production promotion blocker. Gateway ingest authentication remains a blocker. No service-role in the client.

Production URL unchanged: https://conditioning-monitoring-mvp.vercel.app/
