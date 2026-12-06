-- PROJECT SENTINEL — Initial Relational Schema
-- Compatible with PostgreSQL (Google Cloud SQL) and SQLite (Local Development Fallback)

CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'SRE_OPERATOR',
  department TEXT NOT NULL DEFAULT 'Platform Reliability',
  job_title TEXT NOT NULL DEFAULT 'Site Reliability Engineer',
  remember_preference INTEGER NOT NULL DEFAULT 1,
  last_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  family_id TEXT NOT NULL,
  remember_me INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  replaced_by TEXT,
  user_agent TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens(family_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  tier TEXT NOT NULL,
  region TEXT NOT NULL,
  endpoint_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Healthy',
  cpu_usage REAL NOT NULL DEFAULT 0,
  memory_usage REAL NOT NULL DEFAULT 0,
  disk_usage REAL NOT NULL DEFAULT 0,
  network_in_mbps REAL NOT NULL DEFAULT 0,
  network_out_mbps REAL NOT NULL DEFAULT 0,
  response_time_ms REAL NOT NULL DEFAULT 0,
  availability_pct REAL NOT NULL DEFAULT 99.99,
  error_rate_pct REAL NOT NULL DEFAULT 0,
  instance_count INTEGER NOT NULL DEFAULT 2,
  version TEXT NOT NULL DEFAULT 'v1.0.0',
  dependencies_json TEXT NOT NULL DEFAULT '[]',
  last_checked_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS metrics (
  id TEXT PRIMARY KEY,
  service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  cpu_usage REAL NOT NULL,
  memory_usage REAL NOT NULL,
  disk_usage REAL NOT NULL,
  network_in_mbps REAL NOT NULL,
  network_out_mbps REAL NOT NULL,
  response_time_ms REAL NOT NULL,
  availability_pct REAL NOT NULL,
  error_rate_pct REAL NOT NULL,
  is_simulated INTEGER NOT NULL DEFAULT 1,
  recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_metrics_service_recorded ON metrics(service_id, recorded_at);

CREATE TABLE IF NOT EXISTS service_logs (
  id TEXT PRIMARY KEY,
  service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  level TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  trace_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_service_logs_service_recorded ON service_logs(service_id, recorded_at);

CREATE TABLE IF NOT EXISTS anomalies (
  id TEXT PRIMARY KEY,
  anomaly_code TEXT NOT NULL UNIQUE,
  service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  metric_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  baseline_value REAL NOT NULL,
  observed_value REAL NOT NULL,
  z_score REAL NOT NULL,
  confidence_score REAL NOT NULL,
  supporting_metrics_json TEXT NOT NULL DEFAULT '{}',
  suggested_investigation TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  detected_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_anomalies_service_detected ON anomalies(service_id, detected_at);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  incident_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  anomaly_id TEXT REFERENCES anomalies(id) ON DELETE SET NULL,
  severity TEXT NOT NULL,
  priority TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Investigating',
  workflow_step INTEGER NOT NULL DEFAULT 2,
  detection_source TEXT NOT NULL DEFAULT 'Statistical Anomaly Engine',
  affected_services_json TEXT NOT NULL DEFAULT '[]',
  is_demo INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  resolved_at TEXT,
  resolution_duration_sec INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_incidents_status_started ON incidents(status, started_at);

CREATE TABLE IF NOT EXISTS root_cause_analyses (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL UNIQUE REFERENCES incidents(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  detected_symptoms_json TEXT NOT NULL DEFAULT '[]',
  log_evidence_json TEXT NOT NULL DEFAULT '[]',
  related_metrics_json TEXT NOT NULL DEFAULT '{}',
  root_cause TEXT NOT NULL,
  ai_explanation TEXT NOT NULL,
  confidence_level REAL NOT NULL,
  recommended_remediation TEXT NOT NULL,
  model_source TEXT NOT NULL DEFAULT 'Sentinel Statistical + Demo AI',
  is_simulated_ai INTEGER NOT NULL DEFAULT 1,
  analyzed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recovery_actions (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  command_preview TEXT NOT NULL,
  risk_level TEXT NOT NULL,
  requires_approval INTEGER NOT NULL DEFAULT 1,
  rollback_supported INTEGER NOT NULL DEFAULT 1,
  rollback_action TEXT,
  execution_status TEXT NOT NULL DEFAULT 'Pending',
  execution_logs_json TEXT NOT NULL DEFAULT '[]',
  executed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_recovery_actions_incident ON recovery_actions(incident_id);

CREATE TABLE IF NOT EXISTS recovery_approvals (
  id TEXT PRIMARY KEY,
  recovery_action_id TEXT NOT NULL REFERENCES recovery_actions(id) ON DELETE CASCADE,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  requested_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  decision TEXT NOT NULL DEFAULT 'Pending',
  decision_note TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recovery_verifications (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  recovery_action_id TEXT NOT NULL REFERENCES recovery_actions(id) ON DELETE CASCADE,
  before_metrics_json TEXT NOT NULL DEFAULT '{}',
  after_metrics_json TEXT NOT NULL DEFAULT '{}',
  health_status TEXT NOT NULL,
  recovery_duration_sec INTEGER NOT NULL DEFAULT 0,
  verification_result TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  alternative_recommendations_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL,
  verified_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  ip_address TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'Info',
  category TEXT NOT NULL DEFAULT 'System',
  is_read INTEGER NOT NULL DEFAULT 0,
  related_incident_id TEXT REFERENCES incidents(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at);
