# SENTINEL product roadmap

## P1 — Monitoring and diagnostics

- Sensor pulse and gateway heartbeat (60–120 s while powered; sensors in scheduled telemetry).
- Gateway queue, power, storage, Wi-Fi RSSI.
- Private asset photograph bucket (tenant-scoped, no public access, no V1.1 client uploads).
- Persistent baseline versions with engineering approval.
- Multi-sensor waveform/FFT overlay and historical capture comparison.
- Desired vs reported device configuration visibility (no commands yet).

## P2 — Enterprise and intelligence

- SENTINEL Control: Super Admin / Tenant Admin, invitations, asset-group scoping.
- Commissioning workflows and hardware assignment history (do not reassign historical measurements).
- Maintenance write roles and approval; before/after diagnostic links.
- Alert engine with email/SMS/WhatsApp via server-side workers (no frontend credentials).
- Asset activity timeline.
- Validated anomaly / fault classification using maintenance feedback.

## P3 — Remote device control

- Authenticated command service: Requested → Applied with acknowledgement.
- Allowlisted parameters, expiry, rollback, rate limits.
- Sleeping sensors receive commands on next wake window.
- Never use the browser anon key as device identity.

See `docs/SENTINEL-MONITOR-V1.1.md` for V1.1 scope and blockers.
