# PROJECT SENTINEL — Hackathon Demo Walkthrough

## 1. Sign In
- Open the login page and click **Fill Demo** (`operator@sentinel.cloud` / `Sentinel@2026`), or register a new operator account.
- Keep **Remember session** checked to verify persistent refresh-token rotation across page reloads.

## 2. Inspect Live Operational Overview
- Review the 8 KPI cards, real-time CPU/Memory/Network/Latency/Availability charts, status distribution, and activity timeline.
- Note the **Simulated Telemetry (Demo Mode)** badge in the header when GCP Monitoring credentials are not configured.

## 3. Demonstrate the 10-Stage Self-Healing Workflow
1. Navigate to **Recovery Center** (`/recovery`).
2. Select a target service (e.g., `Transaction & Billing Engine`) and fault mode (`DB Pool Exhaustion`), then click **DEMO FAILURE**.
   - Observe the service transition to `Critical`, error logs appear, a statistical Z-score anomaly fire, and an incident open at Stage 2.
3. Click **RUN SELF-HEALING**.
   - Sentinel investigates logs and metrics, generates Root Cause Analysis, prepares a safe remediation command with rollback support, and pauses at **Stage 6: Human Approval Gate**.
4. Click **Approve & Execute Recovery** and confirm in the safety modal.
   - Sentinel executes the action in the simulated sandbox, monitors post-recovery telemetry, verifies SLA restoration (Stage 9), and archives the incident report (Stage 10).
5. Open **AI Operations** (`/ai-ops`) and ask *"Was the last recovery successful?"* or *"What caused the latest critical incident?"* to see grounded operational answers.
6. Open **Incident History** (`/history`) or **Reports** (`/reports`) to export CSV or PDF reports.
