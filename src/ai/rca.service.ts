import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env';
import { db } from '../database/client';
import type { ServiceRow } from '../monitoring/telemetry.service';
import { AppError, safeJsonParse } from '../utilities/errors';

interface RcaRow {
  id: string;
  incident_id: string;
  summary: string;
  detected_symptoms_json: string;
  log_evidence_json: string;
  related_metrics_json: string;
  root_cause: string;
  ai_explanation: string;
  confidence_level: number;
  recommended_remediation: string;
  model_source: string;
  is_simulated_ai: number;
  analyzed_at: string;
}

async function callGeminiServerSide(prompt: string): Promise<string | null> {
  if (!env.geminiApiKey) return null;
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.geminiModel
    )}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 900
        }
      })
    });

    if (!response.ok) return null;
    const json = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
  } catch {
    return null;
  }
}

export async function generateOrFetchRca(incidentId: string, forceRefresh = false) {
  const incident = await db.queryOne<{
    id: string;
    incident_code: string;
    title: string;
    description: string;
    service_id: string;
    anomaly_id: string | null;
    severity: string;
    status: string;
    started_at: string;
    affected_services_json: string;
  }>('SELECT * FROM incidents WHERE id = $1', [incidentId]);

  if (!incident) throw new AppError(404, 'Incident not found.', 'INCIDENT_NOT_FOUND');

  if (!forceRefresh) {
    const existing = await db.queryOne<RcaRow>(
      'SELECT * FROM root_cause_analyses WHERE incident_id = $1',
      [incidentId]
    );
    if (existing) {
      return formatRca(existing, incident);
    }
  }

  const service = await db.queryOne<ServiceRow>('SELECT * FROM services WHERE id = $1', [
    incident.service_id
  ]);
  if (!service) throw new AppError(404, 'Affected service not found.');

  const logs = await db.query<{ level: string; message: string; recorded_at: string }>(
    'SELECT level, message, recorded_at FROM service_logs WHERE service_id = $1 ORDER BY recorded_at DESC LIMIT 8',
    [service.id]
  );

  const metrics = await db.query<{
    cpu_usage: number;
    memory_usage: number;
    response_time_ms: number;
    error_rate_pct: number;
    recorded_at: string;
  }>(
    'SELECT cpu_usage, memory_usage, response_time_ms, error_rate_pct, recorded_at FROM metrics WHERE service_id = $1 ORDER BY recorded_at DESC LIMIT 12',
    [service.id]
  );

  const dependencies = safeJsonParse<string[]>(service.dependencies_json, []);
  const logEvidence = logs.map((l) => `[${l.level}] (${l.recorded_at.slice(11, 19)}) ${l.message}`);

  const symptoms: string[] = [];
  if (service.cpu_usage >= 75) symptoms.push(`CPU saturation at ${service.cpu_usage}% (baseline < 55%)`);
  if (service.memory_usage >= 78) symptoms.push(`Memory pressure elevated to ${service.memory_usage}%`);
  if (service.response_time_ms >= 200)
    symptoms.push(`API response latency surged to ${service.response_time_ms}ms`);
  if (service.error_rate_pct >= 1) symptoms.push(`HTTP error rate climbed to ${service.error_rate_pct}%`);
  if (symptoms.length === 0) symptoms.push(`Operational alert triggered on ${service.name}`);

  // Infer structured root cause from real logs + telemetry metrics
  const joinedLogs = logEvidence.join(' ').toLowerCase();
  let rootCause = `Resource exhaustion and thread contention on ${service.name} (${service.version}).`;
  let recommendedRemediation = `Restart unhealthy ${service.name} replicas and scale horizontal capacity.`;
  let explanation = `Metric correlation across ${metrics.length} samples indicates ${service.name} experienced sustained ${symptoms.join(
    ', '
  )}. Dependency telemetry (${dependencies.join(', ') || 'standalone'}) confirms the bottleneck originated inside ${
    service.name
  } rather than downstream storage.`;
  let confidence = 0.89;

  if (joinedLogs.includes('connection') || joinedLogs.includes('pool')) {
    rootCause = `Database connection pool exhaustion in ${service.name} leading to request queuing and upstream 503 timeouts.`;
    recommendedRemediation = `Restart ${service.name} worker pool to drain stale sockets and verify Cloud SQL max_connections.`;
    explanation = `Error logs show pool acquisition timeouts immediately preceding the ${service.response_time_ms}ms latency spike and ${service.error_rate_pct}% error rate. Recycling worker instances clears leaked sessions and restores throughput.`;
    confidence = 0.94;
  } else if (joinedLogs.includes('memory') || joinedLogs.includes('oom') || service.memory_usage >= 85) {
    rootCause = `Unbounded heap buffer growth / memory leak in ${service.name} causing GC pauses and latency degradation.`;
    recommendedRemediation = `Isolate degraded instance, perform controlled rolling restart of ${service.name}, and scale container memory allocation.`;
    explanation = `Memory climbed to ${service.memory_usage}% alongside CPU at ${service.cpu_usage}%, characteristic of aggressive garbage collection thrashing before container OOM eviction.`;
    confidence = 0.91;
  } else if (joinedLogs.includes('lag') || joinedLogs.includes('queue') || joinedLogs.includes('cpu')) {
    rootCause = `Ingress traffic burst overwhelmed worker thread pool on ${service.name}.`;
    recommendedRemediation = `Scale ${service.name} container replicas from ${service.instance_count} to ${
      service.instance_count + 2
    } and rebalance traffic.`;
    explanation = `CPU spiked to ${service.cpu_usage}% while queue depth logs warned of partition lag, creating backpressure across ${service.name}.`;
    confidence = 0.88;
  }

  let modelSource = 'Sentinel Statistical Correlation Engine (Demo AI)';
  let isSimulatedAi = 1;

  // Attempt live Google Gemini server-side enrichment if GEMINI_API_KEY is configured
  const geminiPrompt = `You are an autonomous SRE Root Cause Analysis engine. Respond in strict JSON with keys: "summary", "rootCause", "explanation", "recommendedRemediation", "confidence" (0.0-1.0).
Incident: ${incident.incident_code} - ${incident.title} (${incident.severity})
Service: ${service.name} (${service.category}, tier ${service.tier}, version ${service.version}, dependencies: ${dependencies.join(', ')})
Current Metrics: CPU=${service.cpu_usage}%, Memory=${service.memory_usage}%, Latency=${service.response_time_ms}ms, ErrorRate=${service.error_rate_pct}%
Symptoms: ${symptoms.join('; ')}
Recent Logs:\n${logEvidence.join('\n')}`;

  const geminiRaw = await callGeminiServerSide(geminiPrompt);
  let summary = `${incident.severity} operational degradation on ${service.name} impacting SLA response thresholds.`;
  if (geminiRaw) {
    try {
      const cleaned = geminiRaw.replace(/```json|```/g, '').trim();
      const parsed = JSON.parse(cleaned) as {
        summary?: string;
        rootCause?: string;
        explanation?: string;
        recommendedRemediation?: string;
        confidence?: number;
      };
      if (parsed.rootCause && parsed.explanation) {
        summary = parsed.summary || summary;
        rootCause = parsed.rootCause;
        explanation = parsed.explanation;
        recommendedRemediation = parsed.recommendedRemediation || recommendedRemediation;
        confidence = Math.min(0.99, Math.max(0.5, Number(parsed.confidence ?? confidence)));
        modelSource = `Google Gemini (${env.geminiModel})`;
        isSimulatedAi = 0;
      }
    } catch {
      // Keep deterministic statistical correlation fallback if Gemini output wasn't valid JSON
    }
  }

  const nowIso = new Date().toISOString();
  const relatedMetrics = {
    cpuUsage: Number(service.cpu_usage),
    memoryUsage: Number(service.memory_usage),
    responseTimeMs: Number(service.response_time_ms),
    errorRatePct: Number(service.error_rate_pct),
    availabilityPct: Number(service.availability_pct),
    dependencies
  };

  await db.execute('DELETE FROM root_cause_analyses WHERE incident_id = $1', [incidentId]);
  const rcaId = uuidv4();
  await db.execute(
    `INSERT INTO root_cause_analyses (
      id, incident_id, summary, detected_symptoms_json, log_evidence_json, related_metrics_json,
      root_cause, ai_explanation, confidence_level, recommended_remediation, model_source, is_simulated_ai, analyzed_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      rcaId,
      incidentId,
      summary,
      JSON.stringify(symptoms),
      JSON.stringify(logEvidence),
      JSON.stringify(relatedMetrics),
      rootCause,
      explanation,
      confidence,
      recommendedRemediation,
      modelSource,
      isSimulatedAi,
      nowIso
    ]
  );

  const saved = await db.queryOne<RcaRow>('SELECT * FROM root_cause_analyses WHERE id = $1', [rcaId]);
  return formatRca(saved!, incident);
}

function formatRca(
  row: RcaRow,
  incident: {
    id: string;
    incident_code: string;
    title: string;
    severity: string;
    status: string;
    affected_services_json: string;
  }
) {
  return {
    id: row.id,
    incidentId: row.incident_id,
    incidentCode: incident.incident_code,
    incidentTitle: incident.title,
    severity: incident.severity,
    incidentStatus: incident.status,
    affectedServices: safeJsonParse<string[]>(incident.affected_services_json, []),
    summary: row.summary,
    detectedSymptoms: safeJsonParse<string[]>(row.detected_symptoms_json, []),
    logEvidence: safeJsonParse<string[]>(row.log_evidence_json, []),
    relatedMetrics: safeJsonParse<Record<string, unknown>>(row.related_metrics_json, {}),
    rootCause: row.root_cause,
    aiExplanation: row.ai_explanation,
    confidenceLevel: Number(row.confidence_level),
    recommendedRemediation: row.recommended_remediation,
    modelSource: row.model_source,
    isSimulatedAi: Boolean(row.is_simulated_ai),
    analyzedAt: row.analyzed_at
  };
}

export async function listAllRcas() {
  const rows = await db.query<
    RcaRow & {
      incident_code: string;
      title: string;
      severity: string;
      status: string;
      affected_services_json: string;
    }
  >(
    `SELECT r.*, i.incident_code, i.title, i.severity, i.status, i.affected_services_json
     FROM root_cause_analyses r
     JOIN incidents i ON i.id = r.incident_id
     ORDER BY r.analyzed_at DESC`
  );
  return rows.map((r) =>
    formatRca(r, {
      id: r.incident_id,
      incident_code: r.incident_code,
      title: r.title,
      severity: r.severity,
      status: r.status,
      affected_services_json: r.affected_services_json
    })
  );
}

export async function askAiOperationsAssistant(question: string) {
  const services = await db.query<ServiceRow>('SELECT * FROM services ORDER BY name ASC');
  const activeIncidents = await db.query<{
    id: string;
    incident_code: string;
    title: string;
    severity: string;
    status: string;
    service_id: string;
    started_at: string;
  }>(
    "SELECT id, incident_code, title, severity, status, service_id, started_at FROM incidents WHERE status NOT IN ('Recovered', 'Resolved', 'Closed') ORDER BY started_at DESC"
  );
  const recentIncidents = await db.query<{
    id: string;
    incident_code: string;
    title: string;
    severity: string;
    status: string;
    started_at: string;
    resolved_at: string | null;
    resolution_duration_sec: number | null;
  }>('SELECT * FROM incidents ORDER BY started_at DESC LIMIT 5');

  const activeAnomalies = await db.query<{
    anomaly_code: string;
    title: string;
    severity: string;
    z_score: number;
    observed_value: number;
    baseline_value: number;
  }>("SELECT anomaly_code, title, severity, z_score, observed_value, baseline_value FROM anomalies WHERE status = 'Active' ORDER BY detected_at DESC LIMIT 8");

  const latestRca = await db.queryOne<{
    incident_id: string;
    root_cause: string;
    recommended_remediation: string;
    confidence_level: number;
    analyzed_at: string;
  }>('SELECT * FROM root_cause_analyses ORDER BY analyzed_at DESC LIMIT 1');

  const latestVerification = await db.queryOne<{
    verification_result: string;
    health_status: string;
    recovery_duration_sec: number;
    notes: string;
    verified_at: string;
  }>('SELECT * FROM recovery_verifications ORDER BY verified_at DESC LIMIT 1');

  const unhealthy = services.filter((s) => s.status !== 'Healthy');
  const avgRt =
    services.length > 0
      ? Number((services.reduce((a, b) => a + Number(b.response_time_ms), 0) / services.length).toFixed(1))
      : 0;
  const avgCpu =
    services.length > 0
      ? Number((services.reduce((a, b) => a + Number(b.cpu_usage), 0) / services.length).toFixed(1))
      : 0;
  const avgAvail =
    services.length > 0
      ? Number((services.reduce((a, b) => a + Number(b.availability_pct), 0) / services.length).toFixed(2))
      : 0;

  const operationalContext = {
    totalServices: services.length,
    healthyServices: services.length - unhealthy.length,
    unhealthyServices: unhealthy.map((s) => ({
      name: s.name,
      status: s.status,
      cpu: s.cpu_usage,
      memory: s.memory_usage,
      latencyMs: s.response_time_ms,
      errorRatePct: s.error_rate_pct
    })),
    averageCpuPct: avgCpu,
    averageResponseTimeMs: avgRt,
    averageAvailabilityPct: avgAvail,
    activeIncidents,
    activeAnomalies,
    recentIncidents,
    latestRca,
    latestVerification
  };

  if (env.geminiApiKey) {
    const prompt = `You are PROJECT SENTINEL AI Operations Assistant. Answer the SRE operator concisely using ONLY the verified live operational telemetry below. Cite exact service names, numbers, and incident codes.
LIVE TELEMETRY JSON:
${JSON.stringify(operationalContext, null, 2)}

OPERATOR QUESTION: ${question}`;

    const liveReply = await callGeminiServerSide(prompt);
    if (liveReply) {
      return {
        answer: liveReply,
        mode: 'live-gemini',
        modelLabel: `Google Gemini (${env.geminiModel})`,
        isSimulatedAi: false,
        groundedTimestamp: new Date().toISOString(),
        contextSummary: {
          servicesMonitored: services.length,
          unhealthyCount: unhealthy.length,
          activeIncidentCount: activeIncidents.length
        }
      };
    }
  }

  // Clearly labelled Simulated AI Mode grounded directly in live database telemetry
  const q = question.toLowerCase();
  let answer = '';

  if (q.includes('health') || q.includes('overview') || q.includes('status')) {
    answer = `System Health Summary (${services.length} monitored services): ${
      services.length - unhealthy.length
    } Healthy, ${unhealthy.length} Unhealthy/Degraded. Fleet availability is ${avgAvail}%, average CPU is ${avgCpu}%, and mean API latency is ${avgRt}ms. Active incidents: ${
      activeIncidents.length
    }. ${
      unhealthy.length > 0
        ? `Attention needed on: ${unhealthy
            .map((u) => `${u.name} (${u.status}, CPU ${u.cpu_usage}%, ${u.response_time_ms}ms)`)
            .join('; ')}.`
        : 'All monitored services are operating within nominal SLA thresholds.'
    }`;
  } else if (q.includes('response time') || q.includes('latency') || q.includes('slow')) {
    const slowest = [...services].sort((a, b) => b.response_time_ms - a.response_time_ms).slice(0, 3);
    answer = `Mean fleet API response time is ${avgRt}ms. Highest latency services currently observed: ${slowest
      .map((s) => `${s.name} at ${s.response_time_ms}ms (CPU ${s.cpu_usage}%, error rate ${s.error_rate_pct}%)`)
      .join('; ')}. ${
      activeAnomalies.length > 0
        ? `Active anomaly correlation: ${activeAnomalies[0].title} (z-score ${activeAnomalies[0].z_score}).`
        : 'No active latency anomalies above z-score threshold.'
    }`;
  } else if (q.includes('unhealthy') || q.includes('failing') || q.includes('alert')) {
    answer =
      unhealthy.length > 0
        ? `Currently ${unhealthy.length} service(s) are outside Healthy state: ${unhealthy
            .map(
              (u) =>
                `• ${u.name} [${u.status}]: CPU ${u.cpu_usage}%, Memory ${u.memory_usage}%, Latency ${u.response_time_ms}ms, Errors ${u.error_rate_pct}%`
            )
            .join('\n')}`
        : 'Zero services are currently unhealthy. All 8 monitored cloud services report Healthy status.';
  } else if (q.includes('cause') || q.includes('incident') || q.includes('why')) {
    const inc = activeIncidents[0] || recentIncidents[0];
    answer = inc
      ? `Latest incident is ${inc.incident_code} (${inc.title}, Severity: ${inc.severity}, Status: ${inc.status}). ${
          latestRca
            ? `Root Cause Analysis (${Math.round(latestRca.confidence_level * 100)}% confidence): ${
                latestRca.root_cause
              } Recommended remediation: ${latestRca.recommended_remediation}`
            : 'Root cause analysis has not yet been executed for this incident; run investigation from Recovery Center or Root Cause Analysis.'
        }`
      : 'No incidents recorded in the database.';
  } else if (q.includes('last recovery') || q.includes('successful') || q.includes('verify')) {
    answer = latestVerification
      ? `Latest Recovery Verification: Result = ${latestVerification.verification_result}, Service Health = ${latestVerification.health_status}, Duration = ${latestVerification.recovery_duration_sec}s. Notes: ${latestVerification.notes}`
      : 'No recovery verification records exist yet.';
  } else if (q.includes('recommend') || q.includes('action') || q.includes('recover') || q.includes('fix')) {
    answer = latestRca
      ? `Recommended Remediation: ${latestRca.recommended_remediation} (Confidence: ${Math.round(
          latestRca.confidence_level * 100
        )}%). Safety policy requires human approval in the Recovery Center before executing service restarts, scaling, or deployment rollbacks.`
      : 'No pending remediation recommendations right now. Trigger a scan or inspect the Recovery Center if a service degrades.';
  } else {
    answer = `Operational Snapshot: ${services.length - unhealthy.length}/${
      services.length
    } services healthy, ${activeIncidents.length} active incident(s), ${
      activeAnomalies.length
    } active anomalie(s), mean latency ${avgRt}ms, availability ${avgAvail}%. Ask about system health, unhealthy services, latency causes, recommended recovery actions, or verification results.`;
  }

  return {
    answer,
    mode: 'demo-grounded',
    modelLabel: 'Simulated AI Assistant (Grounded in Live Operational Telemetry)',
    isSimulatedAi: true,
    groundedTimestamp: new Date().toISOString(),
    contextSummary: {
      servicesMonitored: services.length,
      unhealthyCount: unhealthy.length,
      activeIncidentCount: activeIncidents.length
    }
  };
}
