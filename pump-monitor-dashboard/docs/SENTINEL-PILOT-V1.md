# SENTINEL Pilot V1.0

Provisional branding: **SENTINEL** (Industrial Asset Intelligence Platform) by **AUTONEST**. Not a registered trademark or legal-entity claim.

Release: SENTINEL Pilot V1.0. Do not promote to production until tenant isolation API tests and gateway ingest authentication are verified.

## Proposed SQL (not executed)

If the Radisson asset group should display as `B1 Pump Room A`, review then apply separately:

```sql
-- Review only. Do not run without product-owner approval.
-- Tenant 0005 / eba284e9-ded3-4ff4-bdc1-e596d8f97a13
-- UPDATE public.fleets
-- SET name = 'B1 Pump Room A'
-- WHERE tenant_id = 'eba284e9-ded3-4ff4-bdc1-e596d8f97a13'
--   AND (fleet_code = '0005-001' OR name IS DISTINCT FROM 'B1 Pump Room A');
```

Asset/sensor/gateway display names (`Pilot Pump 01`, `Sensor 01`, `Gateway 01`) must come from `pumps` / `modules` / `hubs`, not React hardcoding.

## Edge Function / gateway (release blocker)

Repository `edge/` has no ingest source matching the deployed `ingest-raw-window` function. A public anon key is not gateway identity. Remediation (unique gateway credentials, mapping, exact completeness, idempotency, TLS) is out of this frontend release and must not silently break Hub2 firmware.

## Authorization tests

Not executed in this change (no client passwords in prompts). External release remains blocked until authenticated API isolation tests pass.
