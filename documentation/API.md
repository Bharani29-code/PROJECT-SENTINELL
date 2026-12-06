# PROJECT SENTINEL — REST API Reference

Base URL: `/api`

## Health
- `GET /api/health` — Service & database connectivity health check.

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Register operator account; issues access token & HTTP-only refresh cookie.
- `POST /api/auth/login` — Authenticate with email/password + `rememberMe`.
- `POST /api/auth/refresh` — Rotate refresh token cookie and issue fresh JWT access token.
- `POST /api/auth/logout` — Revoke refresh token family and clear cookie.
- `POST /api/auth/forgot-password` — Generate password reset token (Demo Mode returns token when SMTP is unconfigured).
- `POST /api/auth/reset-password` — Complete password reset with valid token.
- `GET /api/auth/me` *(Auth)* — Fetch authenticated operator profile.
- `PATCH /api/auth/profile` *(Auth)* — Update profile fields.
- `POST /api/auth/change-password` *(Auth)* — Rotate operator password.

## Monitoring & Services *(Auth)*
- `GET /api/monitoring/overview?rangeMinutes=120&serviceId=all` — Dashboard KPIs, time-series charts, status distribution, logs, and activity timeline.
- `POST /api/monitoring/tick` — Sample fresh telemetry & run statistical anomaly scan.
- `GET /api/services?search=&status=&tier=` — List monitored services.
- `GET /api/services/:id` — Service details, metric history, and logs.
- `POST /api/services/:id/check` — Run on-demand health check probe.

## Anomaly Detection, RCA & AI Operations *(Auth)*
- `GET /api/anomalies?severity=&status=&search=` — List detected anomalies.
- `POST /api/anomalies/scan` — Execute rolling Z-score statistical scan.
- `GET /api/rca` — List root cause analyses.
- `POST /api/rca/:incidentId/analyze` — Run AI/statistical root cause analysis for an incident.
- `POST /api/ai/assistant` — Query AI Operations Assistant (`{ question }`).

## Incidents & Self-Healing Recovery *(Auth)*
- `GET /api/incidents?status=&severity=&search=` — List incidents.
- `POST /api/incidents` — Create manual operational incident.
- `GET /api/incidents/:id` — Full incident detail (stages, RCA, actions, approvals, verifications, logs).
- `GET /api/incidents/export/csv` — Download CSV report.
- `POST /api/recovery/demo-failure` — Inject controlled simulated fault (`{ serviceSlugOrId, failureMode }`).
- `POST /api/recovery/incidents/:incidentId/run-self-healing` — Progress workflow through investigation, RCA, recovery plan, and human approval gate.
- `POST /api/recovery/actions/:actionId/decide` — Approve or reject remediation (`{ decision, note, simulateFailedRecovery }`).
- `POST /api/recovery/actions/:actionId/rollback` — Roll back supported completed remediation.
- `GET /api/recovery/verifications` — List recovery verification records.

## Notifications, Audit & System *(Auth)*
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all`
- `GET /api/audit-logs`
- `GET /api/system/status`
