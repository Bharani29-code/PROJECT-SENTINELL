# PROJECT SENTINEL — System Architecture

## Vision
**"Don't Just Monitor Systems. Make Them Resilient."**

PROJECT SENTINEL closes the operational loop from continuous telemetry ingestion to verified automated recovery with human-in-the-loop safety gates.

## High-Level Component Architecture

```
+-------------------------------------------------------------------+
|               React + TypeScript + Vite Frontend                  |
|  - Enterprise Black & White UI (Light / Dark)                     |
|  - Recharts Time-Series Telemetry Visualizations                  |
|  - 10-Stage Self-Healing Operations Center + Human Approval Gate  |
|  - Auth Context with Automatic Access-Token Refresh Rotation      |
+---------------------------------+---------------------------------+
                                  | HTTPS REST + HTTP-Only Cookie
                                  v
+-------------------------------------------------------------------+
|              Node.js + Express + TypeScript Backend               |
|  - Auth & Session Security (bcryptjs, JWT 15m, Refresh Rotation)  |
|  - Telemetry Engine (Simulated Ticker / GCP Monitoring Adapter)   |
|  - Statistical Anomaly Detector (Rolling Mean/StdDev Z-Score)     |
|  - AI Diagnosis & Assistant (Google Gemini API + Grounded Demo)   |
|  - Autonomous Recovery & Verification Engine + Audit Trail        |
+---------------------------------+---------------------------------+
                                  | Parameterized SQL ($1, $2...)
                                  v
+-------------------------------------------------------------------+
|         PostgreSQL (Google Cloud SQL) / Embedded SQLite           |
|  users, refresh_tokens, password_reset_tokens, services, metrics, |
|  service_logs, anomalies, incidents, root_cause_analyses,         |
|  recovery_actions, recovery_approvals, recovery_verifications,    |
|  audit_logs, notifications                                        |
+-------------------------------------------------------------------+
```

## Security & Safety Design
1. **Authentication & Session Renewal**:
   - Short-lived JWT access tokens (`15m`).
   - Cryptographically random refresh tokens stored SHA-256 hashed in `refresh_tokens`, rotated on every `/api/auth/refresh` call with token-family reuse detection.
   - `Remember Me` controls cookie lifetime (30 days persistent vs session cookie).
2. **Human-in-the-Loop Remediation Safety**:
   - Sensitive actions (service restart, container scale-out, instance isolation, deployment rollback) create a `recovery_actions` plan and a `Pending` `recovery_approvals` record.
   - Execution is blocked until an authenticated operator explicitly approves via confirmation dialog.
   - Every decision, execution log, and rollback is written to `audit_logs`.
