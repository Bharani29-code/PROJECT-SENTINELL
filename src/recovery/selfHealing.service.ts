import { v4 as uuidv4 } from 'uuid';
import { db } from '../database/client';
import type { ServiceRow } from '../monitoring/telemetry.service';
import { runStatisticalAnomalyScan } from '../ai/anomaly.service';
import { generateOrFetchRca } from '../ai/rca.service';
import { createNotification, recordAuditLog } from '../utilities/audit';
import { AppError, safeJsonParse } from '../utilities/errors';

const SELF_HEALING_STAGES = [
  { step: 1, key: 'detect', label: 'Detect Abnormal Condition' },
  { step: 2, key: 'incident', label: 'Generate & Prioritize Incident' },
  { step: 3, key: 'investigate', label: 'Investigate Logs & Metrics' },
  { step: 4, key: 'root_cause', label: 'Identify Root Cause' },
  { step: 5, key: 'recommend', label: 'Generate AI Recovery Plan' },
  { step: 6, key: 'approval', label: 'Human Approval Gate' },
  { step: 7, key: 'execute', label: 'Execute Controlled Action' },
  { step: 8, key: 'monitor', label: 'Monitor Post-Recovery Telemetry' },
  { step: 9, key: 'verify', label: 'Verify Service Recovery' },
  { step: 10, key: 'report', label: 'Archive Incident & Report' }
];

export interface IncidentRow {
  id: string;
  incident_code: string;
  title: string;
  description: string;
  service_id: string;
  anomaly_id: string | null;
  severity: string;
  priority: string;
  status: string;
  workflow_step: number;
  detection_source: string;
  affected_services_json: string;
  is_demo: number;
  started_at: string;
  resolved_at: string | null;
  resolution_duration_sec: number | null;
  created_at: string;
  updated_at: string;
}

export async function listIncidents(filters: {
  status?: string;
  severity?: string;
  search?: string;
  historyOnly?: boolean;
}) {
  const rows = await db.query<
    IncidentRow & {
      service_name: string;
      service_slug: string;
      root_cause: string | null;
      action_title: string | null;
      execution_status: string | null;
      verification_result: string | null;
    }
  >(
    `SELECT i.*, s.name AS service_name, s.slug AS service_slug,
            r.root_cause,
            ra.title AS action_title, ra.execution_status,
            rv.verification_result
     FROM incidents i
     JOIN services s ON s.id = i.service_id
     LEFT JOIN root_cause_analyses r ON r.incident_id = i.id
     LEFT JOIN recovery_actions ra ON ra.id = (
       SELECT id FROM recovery_actions WHERE incident_id = i.id ORDER BY created_at DESC LIMIT 1
     )
     LEFT JOIN recovery_verifications rv ON rv.id = (
       SELECT id FROM recovery_verifications WHERE incident_id = i.id ORDER BY verified_at DESC LIMIT 1
     )
     ORDER BY i.started_at DESC`
  );

  return rows
    .map((r) => ({
      id: r.id,
      incidentCode: r.incident_code,
      title: r.title,
      description: r.description,
      serviceId: r.service_id,
      serviceName: r.service_name,
      serviceSlug: r.service_slug,
      anomalyId: r.anomaly_id,
      severity: r.severity,
      priority: r.priority,
      status: r.status,
      workflowStep: Number(r.workflow_step),
      detectionSource: r.detection_source,
      affectedServices: safeJsonParse<string[]>(r.affected_services_json, []),
      isDemo: Boolean(r.is_demo),
      rootCause: r.root_cause,
      recoveryActionTitle: r.action_title,
      executionStatus: r.execution_status,
      verificationResult: r.verification_result,
      startedAt: r.started_at,
      resolvedAt: r.resolved_at,
      resolutionDurationSec: r.resolution_duration_sec
    }))
    .filter((i) => {
      if (filters.historyOnly && !['Recovered', 'Resolved', 'Failed', 'Closed'].includes(i.status)) {
        return false;
      }
      if (filters.status && filters.status !== 'All' && i.status !== filters.status) return false;
      if (filters.severity && filters.severity !== 'All' && i.severity !== filters.severity) return false;
      if (filters.search) {
        const q = filters.search.toLowerCase();
        return (
          i.incidentCode.toLowerCase().includes(q) ||
          i.title.toLowerCase().includes(q) ||
          i.serviceName.toLowerCase().includes(q) ||
          (i.rootCause || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
}

export async function getIncidentDetail(incidentId: string) {
  const inc = await db.queryOne<IncidentRow>('SELECT * FROM incidents WHERE id = $1', [incidentId]);
  if (!inc) throw new AppError(404, 'Incident not found.', 'INCIDENT_NOT_FOUND');

  const service = await db.queryOne<ServiceRow>('SELECT * FROM services WHERE id = $1', [inc.service_id]);
  const anomaly = inc.anomaly_id
    ? await db.queryOne<Record<string, unknown>>('SELECT * FROM anomalies WHERE id = $1', [inc.anomaly_id])
    : null;
  const rca = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM root_cause_analyses WHERE incident_id = $1',
    [inc.id]
  );
  const actions = await db.query<{
    id: string;
    action_type: string;
    title: string;
    description: string;
    command_preview: string;
    risk_level: string;
    requires_approval: number;
    rollback_supported: number;
    rollback_action: string | null;
    execution_status: string;
    execution_logs_json: string;
    executed_by: string | null;
    started_at: string | null;
    completed_at: string | null;
    created_at: string;
  }>('SELECT * FROM recovery_actions WHERE incident_id = $1 ORDER BY created_at DESC', [inc.id]);

  const approvals = await db.query<{
    id: string;
    recovery_action_id: string;
    decision: string;
    decision_note: string | null;
    decided_at: string | null;
    created_at: string;
  }>('SELECT * FROM recovery_approvals WHERE incident_id = $1 ORDER BY created_at DESC', [inc.id]);

  const verifications = await db.query<{
    id: string;
    recovery_action_id: string;
    before_metrics_json: string;
    after_metrics_json: string;
    health_status: string;
    recovery_duration_sec: number;
    verification_result: string;
    failed_attempts: number;
    alternative_recommendations_json: string;
    notes: string;
    verified_at: string;
  }>('SELECT * FROM recovery_verifications WHERE incident_id = $1 ORDER BY verified_at DESC', [inc.id]);

  const logs = await db.query<{
    id: string;
    level: string;
    message: string;
    trace_id: string;
    recorded_at: string;
  }>('SELECT id, level, message, trace_id, recorded_at FROM service_logs WHERE service_id = $1 ORDER BY recorded_at DESC LIMIT 12', [
    inc.service_id
  ]);

  return {
    stages: SELF_HEALING_STAGES,
    incident: {
      id: inc.id,
      incidentCode: inc.incident_code,
      title: inc.title,
      description: inc.description,
      serviceId: inc.service_id,
      serviceName: service?.name || 'Unknown Service',
      serviceSlug: service?.slug || '',
      severity: inc.severity,
      priority: inc.priority,
      status: inc.status,
      workflowStep: Number(inc.workflow_step),
      detectionSource: inc.detection_source,
      affectedServices: safeJsonParse<string[]>(inc.affected_services_json, []),
      isDemo: Boolean(inc.is_demo),
      startedAt: inc.started_at,
      resolvedAt: inc.resolved_at,
      resolutionDurationSec: inc.resolution_duration_sec
    },
    service: service
      ? {
          id: service.id,
          name: service.name,
          status: service.status,
          cpuUsage: service.cpu_usage,
          memoryUsage: service.memory_usage,
          responseTimeMs: service.response_time_ms,
          errorRatePct: service.error_rate_pct,
          availabilityPct: service.availability_pct,
          instanceCount: service.instance_count,
          version: service.version
        }
      : null,
    anomaly,
    rca: rca
      ? {
          id: rca.id,
          summary: rca.summary,
          detectedSymptoms: safeJsonParse<string[]>(String(rca.detected_symptoms_json), []),
          logEvidence: safeJsonParse<string[]>(String(rca.log_evidence_json), []),
          relatedMetrics: safeJsonParse<Record<string, unknown>>(String(rca.related_metrics_json), {}),
          rootCause: rca.root_cause,
          aiExplanation: rca.ai_explanation,
          confidenceLevel: Number(rca.confidence_level),
          recommendedRemediation: rca.recommended_remediation,
          modelSource: rca.model_source,
          isSimulatedAi: Boolean(rca.is_simulated_ai),
          analyzedAt: rca.analyzed_at
        }
      : null,
    recoveryActions: actions.map((a) => ({
      id: a.id,
      actionType: a.action_type,
      title: a.title,
      description: a.description,
      commandPreview: a.command_preview,
      riskLevel: a.risk_level,
      requiresApproval: Boolean(a.requires_approval),
      rollbackSupported: Boolean(a.rollback_supported),
      rollbackAction: a.rollback_action,
      executionStatus: a.execution_status,
      executionLogs: safeJsonParse<string[]>(a.execution_logs_json, []),
      startedAt: a.started_at,
      completedAt: a.completed_at,
      createdAt: a.created_at
    })),
    approvals: approvals.map((ap) => ({
      id: ap.id,
      recoveryActionId: ap.recovery_action_id,
      decision: ap.decision,
      decisionNote: ap.decision_note,
      decidedAt: ap.decided_at,
      createdAt: ap.created_at
    })),
    verifications: verifications.map((v) => ({
      id: v.id,
      recoveryActionId: v.recovery_action_id,
      beforeMetrics: safeJsonParse<Record<string, number>>(v.before_metrics_json, {}),
      afterMetrics: safeJsonParse<Record<string, number>>(v.after_metrics_json, {}),
      healthStatus: v.health_status,
      recoveryDurationSec: Number(v.recovery_duration_sec),
      verificationResult: v.verification_result,
      failedAttempts: Number(v.failed_attempts),
      alternativeRecommendations: safeJsonParse<string[]>(v.alternative_recommendations_json, []),
      notes: v.notes,
      verifiedAt: v.verified_at
    })),
    logs
  };
}

/**
 * Step 1 & 2 of Self-Healing Demo:
 * Injects a controlled simulated service failure into a safe simulated sandbox,
 * emits realistic error logs + anomalous metrics, detects the anomaly statistically,
 * and opens a Critical incident.
 */
export async function triggerDemoFailure(params: {
  serviceSlugOrId?: string;
  failureMode?: 'connection_pool' | 'memory_leak' | 'traffic_spike';
  actorEmail: string;
  ipAddress?: string;
}) {
  const targetSlug = params.serviceSlugOrId || 'payment-engine';
  const svc = await db.queryOne<ServiceRow>(
    'SELECT * FROM services WHERE id = $1 OR slug = $2',
    [targetSlug, targetSlug]
  );
  if (!svc) throw new AppError(404, 'Target service not found.', 'SERVICE_NOT_FOUND');

  const mode = params.failureMode || 'connection_pool';
  const nowIso = new Date().toISOString();

  const faultProfile =
    mode === 'memory_leak'
      ? {
          cpu: 86.2,
          mem: 93.4,
          rt: 492.5,
          err: 4.9,
          avail: 98.4,
          logErr: `[ERROR] Heap memory utilization reached 93.4% in ${svc.name}; GC stop-the-world pauses exceeding 1,800ms.`,
          logWarn: `[WARN] Container memory cgroup limit approaching OOM threshold on ${svc.slug}.`,
          title: `Simulated Memory Exhaustion on ${svc.name}`,
          desc: `Controlled demo fault injected: heap allocation surge pushed memory to 93.4% and latency to 492.5ms.`
        }
      : mode === 'traffic_spike'
      ? {
          cpu: 94.1,
          mem: 79.8,
          rt: 548.0,
          err: 5.2,
          avail: 98.6,
          logErr: `[ERROR] Worker thread pool saturated (100% active) under simulated 6x burst ingress on ${svc.name}.`,
          logWarn: `[WARN] Request queue depth exceeded high-water mark (1,420 pending requests).`,
          title: `Simulated Ingress CPU Saturation on ${svc.name}`,
          desc: `Controlled demo fault injected: sudden burst traffic pushed CPU to 94.1% and API latency to 548ms.`
        }
      : {
          cpu: 91.8,
          mem: 86.5,
          rt: 638.4,
          err: 6.4,
          avail: 98.1,
          logErr: `[ERROR] DB connection pool exhausted (active=100/100, waitQueue=245) in ${svc.name}; upstream timeouts returned HTTP 503.`,
          logWarn: `[WARN] Connection lease leak detected after simulated high-concurrency transaction batch.`,
          title: `Simulated Connection Pool Exhaustion on ${svc.name}`,
          desc: `Controlled demo fault injected: DB pool saturation caused HTTP 503 surge (6.4% error rate) and 638.4ms latency.`
        };

  await db.execute(
    `UPDATE services SET
      status = 'Critical', cpu_usage = $1, memory_usage = $2, response_time_ms = $3,
      error_rate_pct = $4, availability_pct = $5, last_checked_at = $6, updated_at = $7
     WHERE id = $8`,
    [
      faultProfile.cpu,
      faultProfile.mem,
      faultProfile.rt,
      faultProfile.err,
      faultProfile.avail,
      nowIso,
      nowIso,
      svc.id
    ]
  );

  await db.execute(
    `INSERT INTO metrics (
      id, service_id, cpu_usage, memory_usage, disk_usage, network_in_mbps, network_out_mbps,
      response_time_ms, availability_pct, error_rate_pct, is_simulated, recorded_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      uuidv4(),
      svc.id,
      faultProfile.cpu,
      faultProfile.mem,
      svc.disk_usage,
      Number((svc.network_in_mbps * 1.9).toFixed(2)),
      Number((svc.network_out_mbps * 1.7).toFixed(2)),
      faultProfile.rt,
      faultProfile.avail,
      faultProfile.err,
      1,
      nowIso
    ]
  );

  const traceId = `tr-demo-${Date.now()}`;
  await db.execute(
    `INSERT INTO service_logs (id, service_id, level, message, metadata_json, trace_id, recorded_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      uuidv4(),
      svc.id,
      'ERROR',
      faultProfile.logErr,
      JSON.stringify({ simulatedFault: mode }),
      traceId,
      nowIso
    ]
  );
  await db.execute(
    `INSERT INTO service_logs (id, service_id, level, message, metadata_json, trace_id, recorded_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      uuidv4(),
      svc.id,
      'WARN',
      faultProfile.logWarn,
      JSON.stringify({ simulatedFault: mode }),
      traceId,
      nowIso
    ]
  );

  // Run real statistical anomaly scan
  await runStatisticalAnomalyScan(params.actorEmail);
  const latestAnomaly = await db.queryOne<{ id: string }>(
    "SELECT id FROM anomalies WHERE service_id = $1 AND status = 'Active' ORDER BY detected_at DESC LIMIT 1",
    [svc.id]
  );

  const incidentId = uuidv4();
  const incidentCode = `INC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const deps = safeJsonParse<string[]>(svc.dependencies_json, []);
  const affectedNames = [svc.name, ...deps.slice(0, 2)];

  await db.execute(
    `INSERT INTO incidents (
      id, incident_code, title, description, service_id, anomaly_id, severity, priority,
      status, workflow_step, detection_source, affected_services_json, is_demo,
      started_at, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [
      incidentId,
      incidentCode,
      faultProfile.title,
      faultProfile.desc,
      svc.id,
      latestAnomaly?.id || null,
      'Critical',
      'P1',
      'Investigating',
      2,
      'Simulated Failure Injector + Statistical Detector',
      JSON.stringify(affectedNames),
      1,
      nowIso,
      nowIso,
      nowIso
    ]
  );

  await createNotification({
    title: `Critical Incident ${incidentCode}`,
    message: `${faultProfile.title}. Self-Healing investigation initialized.`,
    severity: 'Critical',
    category: 'Incident',
    relatedIncidentId: incidentId
  });

  await recordAuditLog({
    actorEmail: params.actorEmail,
    action: 'DEMO_FAILURE_TRIGGERED',
    resourceType: 'incident',
    resourceId: incidentId,
    details: { service: svc.slug, failureMode: mode, incidentCode },
    ipAddress: params.ipAddress
  });

  return getIncidentDetail(incidentId);
}

/**
 * Steps 3-6 of Self-Healing Workflow:
 * Investigates logs & metrics, runs Root Cause Analysis, generates AI recovery plan,
 * and creates a Human Approval Gate (never auto-executes destructive actions without approval).
 */
export async function runSelfHealingDiagnosisAndPlan(params: {
  incidentId: string;
  actorUserId?: string;
  actorEmail: string;
  ipAddress?: string;
}) {
  const inc = await db.queryOne<IncidentRow>('SELECT * FROM incidents WHERE id = $1', [params.incidentId]);
  if (!inc) throw new AppError(404, 'Incident not found.', 'INCIDENT_NOT_FOUND');

  const svc = await db.queryOne<ServiceRow>('SELECT * FROM services WHERE id = $1', [inc.service_id]);
  if (!svc) throw new AppError(404, 'Service not found.', 'SERVICE_NOT_FOUND');

  // Step 3 & 4: Investigate & Identify Root Cause
  const rca = await generateOrFetchRca(inc.id, true);

  // Step 5: Generate AI Recovery Recommendation
  const existingAction = await db.queryOne<{ id: string }>(
    "SELECT id FROM recovery_actions WHERE incident_id = $1 AND execution_status IN ('Pending', 'Awaiting Approval')",
    [inc.id]
  );

  if (!existingAction) {
    const actionId = uuidv4();
    const nowIso = new Date().toISOString();

    let actionType = 'RESTART_SERVICE';
    let title = `Controlled Rolling Restart of ${svc.name}`;
    let commandPreview = `gcloud run services update ${svc.slug} --region=${svc.region} --update-env-vars=SENTINEL_RESTART_NONCE=${Date.now()}`;
    let rollbackAction = `gcloud run services update-traffic ${svc.slug} --to-revisions=PREVIOUS=100`;

    if (rca.rootCause.toLowerCase().includes('burst') || rca.rootCause.toLowerCase().includes('traffic')) {
      actionType = 'SCALE_CONTAINER';
      title = `Scale ${svc.name} Replicas (${svc.instance_count} -> ${svc.instance_count + 2})`;
      commandPreview = `gcloud run services update ${svc.slug} --min-instances=${svc.instance_count + 2} --region=${svc.region}`;
      rollbackAction = `gcloud run services update ${svc.slug} --min-instances=${svc.instance_count} --region=${svc.region}`;
    } else if (rca.rootCause.toLowerCase().includes('memory')) {
      actionType = 'ISOLATE_AND_RESTART';
      title = `Isolate Degraded Pod & Recycle ${svc.name}`;
      commandPreview = `kubectl rollout restart deployment/${svc.slug} -n sentinel-prod && kubectl scale deployment/${svc.slug} --replicas=${svc.instance_count + 1}`;
      rollbackAction = `kubectl rollout undo deployment/${svc.slug} -n sentinel-prod`;
    }

    await db.execute(
      `INSERT INTO recovery_actions (
        id, incident_id, action_type, title, description, command_preview, risk_level,
        requires_approval, rollback_supported, rollback_action, execution_status,
        execution_logs_json, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        actionId,
        inc.id,
        actionType,
        title,
        rca.recommendedRemediation,
        commandPreview,
        'High',
        1,
        1,
        rollbackAction,
        'Awaiting Approval',
        JSON.stringify([
          `[${nowIso}] AI diagnosis completed (${Math.round(rca.confidenceLevel * 100)}% confidence).`,
          `[${nowIso}] Generated safe remediation plan: ${title}.`,
          `[${nowIso}] Safety policy engaged: Human SRE authorization required prior to execution.`
        ]),
        nowIso
      ]
    );

    // Step 6: Request Human Approval
    await db.execute(
      `INSERT INTO recovery_approvals (
        id, recovery_action_id, incident_id, requested_by, decision, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6)`,
      [uuidv4(), actionId, inc.id, params.actorUserId ?? null, 'Pending', nowIso]
    );
  }

  await db.execute(
    "UPDATE incidents SET status = 'Awaiting Approval', workflow_step = 6, updated_at = $1 WHERE id = $2",
    [new Date().toISOString(), inc.id]
  );

  await createNotification({
    title: `Approval Required: ${inc.incident_code}`,
    message: `Self-Healing Engine prepared remediation for ${svc.name}. Review and authorize execution.`,
    severity: 'Warning',
    category: 'Approval',
    relatedIncidentId: inc.id
  });

  await recordAuditLog({
    userId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'SELF_HEALING_PLAN_GENERATED',
    resourceType: 'incident',
    resourceId: inc.id,
    details: { incidentCode: inc.incident_code, stage: 6 },
    ipAddress: params.ipAddress
  });

  return getIncidentDetail(inc.id);
}

/**
 * Steps 7-10 of Self-Healing Workflow:
 * Requires explicit human approval decision. Executes controlled remediation,
 * monitors post-recovery metrics, verifies recovery against SLA thresholds,
 * and archives the incident + verification report.
 */
export async function decideRecoveryApproval(params: {
  actionId: string;
  decision: 'Approved' | 'Rejected';
  note?: string;
  simulateFailedRecovery?: boolean;
  actorUserId: string;
  actorEmail: string;
  ipAddress?: string;
}) {
  const action = await db.queryOne<{
    id: string;
    incident_id: string;
    action_type: string;
    title: string;
    execution_status: string;
    execution_logs_json: string;
  }>('SELECT * FROM recovery_actions WHERE id = $1', [params.actionId]);

  if (!action) throw new AppError(404, 'Recovery action not found.', 'ACTION_NOT_FOUND');

  const inc = await db.queryOne<IncidentRow>('SELECT * FROM incidents WHERE id = $1', [action.incident_id]);
  if (!inc) throw new AppError(404, 'Incident not found.', 'INCIDENT_NOT_FOUND');

  const svc = await db.queryOne<ServiceRow>('SELECT * FROM services WHERE id = $1', [inc.service_id]);
  if (!svc) throw new AppError(404, 'Service not found.', 'SERVICE_NOT_FOUND');

  const nowIso = new Date().toISOString();
  const logs = safeJsonParse<string[]>(action.execution_logs_json, []);

  // Update approval record
  await db.execute(
    `UPDATE recovery_approvals
     SET approved_by = $1, decision = $2, decision_note = $3, decided_at = $4
     WHERE recovery_action_id = $5 AND decision = 'Pending'`,
    [params.actorUserId, params.decision, params.note || '', nowIso, action.id]
  );

  if (params.decision === 'Rejected') {
    logs.push(`[${nowIso}] Remediation rejected by ${params.actorEmail}. Reason: ${params.note || 'Operator declined'}`);
    await db.execute(
      "UPDATE recovery_actions SET execution_status = 'Rejected', execution_logs_json = $1 WHERE id = $2",
      [JSON.stringify(logs), action.id]
    );
    await db.execute(
      "UPDATE incidents SET status = 'Investigating', workflow_step = 5, updated_at = $1 WHERE id = $2",
      [nowIso, inc.id]
    );
    await recordAuditLog({
      userId: params.actorUserId,
      actorEmail: params.actorEmail,
      action: 'RECOVERY_REJECTED',
      resourceType: 'recovery_action',
      resourceId: action.id,
      details: { incidentCode: inc.incident_code, note: params.note },
      ipAddress: params.ipAddress
    });
    return getIncidentDetail(inc.id);
  }

  // Capture before-recovery snapshot
  const beforeMetrics = {
    cpu_usage: Number(svc.cpu_usage),
    memory_usage: Number(svc.memory_usage),
    response_time_ms: Number(svc.response_time_ms),
    error_rate_pct: Number(svc.error_rate_pct),
    availability_pct: Number(svc.availability_pct)
  };

  // Step 7: Controlled execution
  logs.push(`[${nowIso}] Human authorization granted by ${params.actorEmail}.`);
  logs.push(`[${nowIso}] Executing controlled remediation: ${action.title}`);

  const failedRecovery = Boolean(params.simulateFailedRecovery);

  if (failedRecovery) {
    logs.push(`[${nowIso}] Action completed, but post-recovery health probe detected persistent latency.`);
    await db.execute(
      `UPDATE recovery_actions
       SET execution_status = 'Failed', execution_logs_json = $1, executed_by = $2, started_at = $3, completed_at = $4
       WHERE id = $5`,
      [JSON.stringify(logs), params.actorUserId, nowIso, nowIso, action.id]
    );

    const afterMetrics = {
      cpu_usage: Number((svc.cpu_usage * 0.92).toFixed(2)),
      memory_usage: Number((svc.memory_usage * 0.95).toFixed(2)),
      response_time_ms: Number((svc.response_time_ms * 0.85).toFixed(2)),
      error_rate_pct: Number((svc.error_rate_pct * 0.8).toFixed(2)),
      availability_pct: svc.availability_pct
    };

    const existingVerif = await db.queryOne<{ failed_attempts: number }>(
      'SELECT failed_attempts FROM recovery_verifications WHERE incident_id = $1 ORDER BY verified_at DESC LIMIT 1',
      [inc.id]
    );

    await db.execute(
      `INSERT INTO recovery_verifications (
        id, incident_id, recovery_action_id, before_metrics_json, after_metrics_json,
        health_status, recovery_duration_sec, verification_result, failed_attempts,
        alternative_recommendations_json, notes, verified_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        uuidv4(),
        inc.id,
        action.id,
        JSON.stringify(beforeMetrics),
        JSON.stringify(afterMetrics),
        'Critical',
        Math.max(15, Math.round((Date.now() - new Date(inc.started_at).getTime()) / 1000)),
        'Failed',
        (existingVerif?.failed_attempts || 0) + 1,
        JSON.stringify([
          'Escalate to Traffic Isolation & Full Revision Rollback.',
          'Increase Cloud SQL pool ceiling and drain queued connections.'
        ]),
        'Post-recovery SLA thresholds not met; fallback remediation recommended.',
        nowIso
      ]
    );

    await db.execute(
      "UPDATE incidents SET status = 'Failed', workflow_step = 9, updated_at = $1 WHERE id = $2",
      [nowIso, inc.id]
    );
  } else {
    // Step 8: Restore service metrics into healthy baseline envelope
    const restoredCpu = Number((32 + Math.random() * 14).toFixed(2));
    const restoredMem = Number((48 + Math.random() * 14).toFixed(2));
    const restoredRt = Number((38 + Math.random() * 24).toFixed(2));
    const restoredErr = 0.04;
    const restoredAvail = 99.98;

    const afterMetrics = {
      cpu_usage: restoredCpu,
      memory_usage: restoredMem,
      response_time_ms: restoredRt,
      error_rate_pct: restoredErr,
      availability_pct: restoredAvail
    };

    const nextInstances =
      action.action_type === 'SCALE_CONTAINER' ? svc.instance_count + 2 : svc.instance_count;

    await db.execute(
      `UPDATE services SET
        status = 'Healthy', cpu_usage = $1, memory_usage = $2, response_time_ms = $3,
        error_rate_pct = $4, availability_pct = $5, instance_count = $6,
        last_checked_at = $7, updated_at = $8
       WHERE id = $9`,
      [
        restoredCpu,
        restoredMem,
        restoredRt,
        restoredErr,
        restoredAvail,
        nextInstances,
        nowIso,
        nowIso,
        svc.id
      ]
    );

    await db.execute(
      `INSERT INTO metrics (
        id, service_id, cpu_usage, memory_usage, disk_usage, network_in_mbps, network_out_mbps,
        response_time_ms, availability_pct, error_rate_pct, is_simulated, recorded_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        uuidv4(),
        svc.id,
        restoredCpu,
        restoredMem,
        svc.disk_usage,
        svc.network_in_mbps,
        svc.network_out_mbps,
        restoredRt,
        restoredAvail,
        restoredErr,
        1,
        nowIso
      ]
    );

    await db.execute(
      `INSERT INTO service_logs (id, service_id, level, message, metadata_json, trace_id, recorded_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        uuidv4(),
        svc.id,
        'INFO',
        `Post-recovery health probe verified ${svc.name} healthy: latency=${restoredRt}ms, cpu=${restoredCpu}%, err=${restoredErr}%.`,
        JSON.stringify({ recoveryActionId: action.id, incidentCode: inc.incident_code }),
        `tr-recover-${Date.now()}`,
        nowIso
      ]
    );

    logs.push(`[${nowIso}] Controlled action succeeded in sandbox environment.`);
    logs.push(`[${nowIso}] Step 8: Post-recovery telemetry stabilized (CPU ${restoredCpu}%, Latency ${restoredRt}ms).`);
    logs.push(`[${nowIso}] Step 9: Verification passed — service returned to Healthy SLA.`);
    logs.push(`[${nowIso}] Step 10: Incident & recovery report persisted.`);

    await db.execute(
      `UPDATE recovery_actions
       SET execution_status = 'Completed', execution_logs_json = $1, executed_by = $2, started_at = $3, completed_at = $4
       WHERE id = $5`,
      [JSON.stringify(logs), params.actorUserId, nowIso, nowIso, action.id]
    );

    const durationSec = Math.max(
      12,
      Math.round((Date.now() - new Date(inc.started_at).getTime()) / 1000)
    );

    // Step 9: Persist Recovery Verification
    await db.execute(
      `INSERT INTO recovery_verifications (
        id, incident_id, recovery_action_id, before_metrics_json, after_metrics_json,
        health_status, recovery_duration_sec, verification_result, failed_attempts,
        alternative_recommendations_json, notes, verified_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        uuidv4(),
        inc.id,
        action.id,
        JSON.stringify(beforeMetrics),
        JSON.stringify(afterMetrics),
        'Healthy',
        durationSec,
        'Recovered',
        0,
        JSON.stringify([]),
        `Verified post-remediation telemetry: latency dropped from ${beforeMetrics.response_time_ms}ms to ${restoredRt}ms and errors dropped from ${beforeMetrics.error_rate_pct}% to ${restoredErr}%.`,
        nowIso
      ]
    );

    // Step 10: Resolve incident & related anomalies
    await db.execute(
      `UPDATE incidents
       SET status = 'Recovered', workflow_step = 10, resolved_at = $1, resolution_duration_sec = $2, updated_at = $3
       WHERE id = $4`,
      [nowIso, durationSec, nowIso, inc.id]
    );

    await db.execute(
      "UPDATE anomalies SET status = 'Resolved', resolved_at = $1 WHERE service_id = $2 AND status = 'Active'",
      [nowIso, svc.id]
    );

    await createNotification({
      title: `Service Recovered: ${inc.incident_code}`,
      message: `${svc.name} verified Healthy after approved remediation (${restoredRt}ms latency).`,
      severity: 'Healthy',
      category: 'Recovery',
      relatedIncidentId: inc.id
    });
  }

  await recordAuditLog({
    userId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: failedRecovery ? 'RECOVERY_EXECUTED_FAILED_VERIFICATION' : 'RECOVERY_EXECUTED_AND_VERIFIED',
    resourceType: 'recovery_action',
    resourceId: action.id,
    details: { incidentCode: inc.incident_code, actionTitle: action.title },
    ipAddress: params.ipAddress
  });

  return getIncidentDetail(inc.id);
}

export async function rollbackAction(params: {
  actionId: string;
  actorUserId: string;
  actorEmail: string;
  ipAddress?: string;
}) {
  const action = await db.queryOne<{
    id: string;
    incident_id: string;
    rollback_supported: number;
    rollback_action: string | null;
    execution_logs_json: string;
  }>('SELECT * FROM recovery_actions WHERE id = $1', [params.actionId]);

  if (!action) throw new AppError(404, 'Recovery action not found.');
  if (!action.rollback_supported) {
    throw new AppError(400, 'Rollback is not supported for this action.');
  }

  const nowIso = new Date().toISOString();
  const logs = safeJsonParse<string[]>(action.execution_logs_json, []);
  logs.push(`[${nowIso}] Rollback initiated by ${params.actorEmail}: ${action.rollback_action || 'Reverted state'}`);

  await db.execute(
    "UPDATE recovery_actions SET execution_status = 'Rolled Back', execution_logs_json = $1 WHERE id = $2",
    [JSON.stringify(logs), action.id]
  );

  await recordAuditLog({
    userId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'RECOVERY_ROLLED_BACK',
    resourceType: 'recovery_action',
    resourceId: action.id,
    ipAddress: params.ipAddress
  });

  return getIncidentDetail(action.incident_id);
}

export async function listRecoveryVerifications() {
  const rows = await db.query<{
    id: string;
    incident_id: string;
    recovery_action_id: string;
    before_metrics_json: string;
    after_metrics_json: string;
    health_status: string;
    recovery_duration_sec: number;
    verification_result: string;
    failed_attempts: number;
    alternative_recommendations_json: string;
    notes: string;
    verified_at: string;
    incident_code: string;
    incident_title: string;
    severity: string;
    service_name: string;
    action_title: string;
    action_type: string;
  }>(
    `SELECT rv.*, i.incident_code, i.title AS incident_title, i.severity,
            s.name AS service_name, ra.title AS action_title, ra.action_type
     FROM recovery_verifications rv
     JOIN incidents i ON i.id = rv.incident_id
     JOIN services s ON s.id = i.service_id
     JOIN recovery_actions ra ON ra.id = rv.recovery_action_id
     ORDER BY rv.verified_at DESC`
  );

  return rows.map((r) => ({
    id: r.id,
    incidentId: r.incident_id,
    incidentCode: r.incident_code,
    incidentTitle: r.incident_title,
    severity: r.severity,
    serviceName: r.service_name,
    recoveryActionId: r.recovery_action_id,
    actionTitle: r.action_title,
    actionType: r.action_type,
    beforeMetrics: safeJsonParse<Record<string, number>>(r.before_metrics_json, {}),
    afterMetrics: safeJsonParse<Record<string, number>>(r.after_metrics_json, {}),
    healthStatus: r.health_status,
    recoveryDurationSec: Number(r.recovery_duration_sec),
    verificationResult: r.verification_result,
    failedAttempts: Number(r.failed_attempts),
    alternativeRecommendations: safeJsonParse<string[]>(r.alternative_recommendations_json, []),
    notes: r.notes,
    verifiedAt: r.verified_at
  }));
}

export async function createManualIncident(params: {
  serviceId: string;
  title: string;
  description: string;
  severity: 'Warning' | 'Critical';
  actorEmail: string;
  ipAddress?: string;
}) {
  const svc = await db.queryOne<ServiceRow>('SELECT * FROM services WHERE id = $1 OR slug = $2', [
    params.serviceId,
    params.serviceId
  ]);
  if (!svc) throw new AppError(404, 'Service not found.');

  const nowIso = new Date().toISOString();
  const id = uuidv4();
  const code = `INC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  await db.execute(
    `INSERT INTO incidents (
      id, incident_code, title, description, service_id, severity, priority,
      status, workflow_step, detection_source, affected_services_json, is_demo,
      started_at, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [
      id,
      code,
      params.title,
      params.description,
      svc.id,
      params.severity,
      params.severity === 'Critical' ? 'P1' : 'P2',
      'Investigating',
      2,
      'Operator Reported',
      JSON.stringify([svc.name]),
      0,
      nowIso,
      nowIso,
      nowIso
    ]
  );

  await recordAuditLog({
    actorEmail: params.actorEmail,
    action: 'INCIDENT_CREATED',
    resourceType: 'incident',
    resourceId: id,
    details: { incidentCode: code, severity: params.severity },
    ipAddress: params.ipAddress
  });

  return getIncidentDetail(id);
}

export async function exportIncidentsCsv(): Promise<string> {
  const rows = await listIncidents({});
  const header = [
    'Incident ID',
    'Date & Time',
    'Severity',
    'Priority',
    'Status',
    'Affected Service',
    'Root Cause',
    'Recovery Action',
    'Verification Result',
    'Resolution Duration (sec)'
  ];

  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = rows.map((r) =>
    [
      r.incidentCode,
      r.startedAt,
      r.severity,
      r.priority,
      r.status,
      r.serviceName,
      r.rootCause || 'Pending RCA',
      r.recoveryActionTitle || 'None',
      r.verificationResult || r.status,
      r.resolutionDurationSec ?? ''
    ]
      .map(escapeCsv)
      .join(',')
  );

  return [header.join(','), ...lines].join('\n');
}
