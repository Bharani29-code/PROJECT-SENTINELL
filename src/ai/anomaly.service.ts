import { v4 as uuidv4 } from 'uuid';
import { db } from '../database/client';
import type { MetricRow, ServiceRow } from '../monitoring/telemetry.service';
import { createNotification, recordAuditLog } from '../utilities/audit';
import { safeJsonParse } from '../utilities/errors';

interface MetricAnalysisSpec {
  key: 'cpu_usage' | 'memory_usage' | 'response_time_ms' | 'error_rate_pct';
  label: string;
  unit: string;
  warnThreshold: number;
  critThreshold: number;
  investigationHint: string;
}

const METRIC_SPECS: MetricAnalysisSpec[] = [
  {
    key: 'cpu_usage',
    label: 'CPU Utilization',
    unit: '%',
    warnThreshold: 72,
    critThreshold: 85,
    investigationHint: 'Inspect hot execution threads, autoscaling HPA limits, and burst request concurrency.'
  },
  {
    key: 'memory_usage',
    label: 'Memory Utilization',
    unit: '%',
    warnThreshold: 78,
    critThreshold: 88,
    investigationHint: 'Check heap allocation growth, unclosed buffers/caches, and container OOMKill proximity.'
  },
  {
    key: 'response_time_ms',
    label: 'API Response Time',
    unit: 'ms',
    warnThreshold: 140,
    critThreshold: 320,
    investigationHint: 'Profile upstream database queries, connection pool saturation, and downstream timeouts.'
  },
  {
    key: 'error_rate_pct',
    label: 'Error Rate',
    unit: '%',
    warnThreshold: 0.4,
    critThreshold: 2.0,
    investigationHint: 'Inspect HTTP 5xx error signatures, recent deployments, and dependency health checks.'
  }
];

function computeStats(values: number[]): { mean: number; stdDev: number } {
  if (values.length === 0) return { mean: 0, stdDev: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return { mean, stdDev: Math.sqrt(variance) };
}

/**
 * Evaluates rolling Z-score + SLA thresholds on recent telemetry metrics.
 * Never produces random alerts — every anomaly carries real baseline, observed value, and z-score.
 */
export async function runStatisticalAnomalyScan(actorEmail = 'sentinel-anomaly-engine') {
  const services = await db.query<ServiceRow>('SELECT * FROM services');
  const createdAnomalies: Record<string, unknown>[] = [];
  const nowIso = new Date().toISOString();

  for (const svc of services) {
    const history = await db.query<MetricRow>(
      'SELECT * FROM metrics WHERE service_id = $1 ORDER BY recorded_at DESC LIMIT 25',
      [svc.id]
    );
    if (history.length < 4) continue;

    // Baseline uses prior points (excluding latest point)
    const baselineSlice = history.slice(1);

    for (const spec of METRIC_SPECS) {
      const currentVal = Number(svc[spec.key]);
      const baselineVals = baselineSlice.map((m) => Number(m[spec.key]));
      const { mean, stdDev } = computeStats(baselineVals);
      const effectiveStd = Math.max(stdDev, spec.key === 'error_rate_pct' ? 0.15 : 2.5);
      const zScore = Number(((currentVal - mean) / effectiveStd).toFixed(2));

      const isCritical = currentVal >= spec.critThreshold || zScore >= 3.2;
      const isWarning = !isCritical && (currentVal >= spec.warnThreshold || zScore >= 2.2);
      if (!isCritical && !isWarning) continue;

      // Avoid duplicating an already Active anomaly on the same service + metric
      const existingActive = await db.queryOne<{ id: string }>(
        "SELECT id FROM anomalies WHERE service_id = $1 AND metric_type = $2 AND status = 'Active'",
        [svc.id, spec.key]
      );
      if (existingActive) continue;

      const severity = isCritical ? 'Critical' : 'Warning';
      const confidence = Number(Math.min(0.99, Math.max(0.62, 1 - Math.exp(-0.45 * Math.abs(zScore)))).toFixed(2));
      const code = `ANM-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const id = uuidv4();

      const title = `${severity} ${spec.label} Deviation on ${svc.name}`;
      const description = `${spec.label} observed at ${currentVal}${spec.unit} vs rolling baseline ${mean.toFixed(
        2
      )}${spec.unit} (z-score ${zScore}).`;

      await db.execute(
        `INSERT INTO anomalies (
          id, anomaly_code, service_id, metric_type, severity, title, description,
          baseline_value, observed_value, z_score, confidence_score, supporting_metrics_json,
          suggested_investigation, status, detected_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          id,
          code,
          svc.id,
          spec.key,
          severity,
          title,
          description,
          Number(mean.toFixed(2)),
          currentVal,
          zScore,
          confidence,
          JSON.stringify({
            cpu_usage: svc.cpu_usage,
            memory_usage: svc.memory_usage,
            response_time_ms: svc.response_time_ms,
            error_rate_pct: svc.error_rate_pct
          }),
          spec.investigationHint,
          'Active',
          nowIso
        ]
      );

      await createNotification({
        title,
        message: description,
        severity,
        category: 'Anomaly'
      });

      createdAnomalies.push({ id, anomalyCode: code, serviceName: svc.name, severity, zScore, confidence });
    }
  }

  if (createdAnomalies.length > 0) {
    await recordAuditLog({
      actorEmail,
      action: 'ANOMALY_SCAN_DETECTED',
      resourceType: 'anomaly',
      details: { count: createdAnomalies.length }
    });
  }

  return createdAnomalies;
}

export async function listAnomalies(filters: { severity?: string; status?: string; search?: string }) {
  const rows = await db.query<{
    id: string;
    anomaly_code: string;
    service_id: string;
    metric_type: string;
    severity: string;
    title: string;
    description: string;
    baseline_value: number;
    observed_value: number;
    z_score: number;
    confidence_score: number;
    supporting_metrics_json: string;
    suggested_investigation: string;
    status: string;
    detected_at: string;
    resolved_at: string | null;
    service_name: string;
    service_slug: string;
  }>(
    `SELECT a.*, s.name AS service_name, s.slug AS service_slug
     FROM anomalies a
     JOIN services s ON s.id = a.service_id
     ORDER BY a.detected_at DESC`
  );

  return rows
    .map((r) => ({
      id: r.id,
      anomalyCode: r.anomaly_code,
      serviceId: r.service_id,
      serviceName: r.service_name,
      serviceSlug: r.service_slug,
      metricType: r.metric_type,
      severity: r.severity,
      title: r.title,
      description: r.description,
      baselineValue: Number(r.baseline_value),
      observedValue: Number(r.observed_value),
      zScore: Number(r.z_score),
      confidenceScore: Number(r.confidence_score),
      supportingMetrics: safeJsonParse<Record<string, number>>(r.supporting_metrics_json, {}),
      suggestedInvestigation: r.suggested_investigation,
      status: r.status,
      detectedAt: r.detected_at,
      resolvedAt: r.resolved_at
    }))
    .filter((a) => {
      if (filters.severity && filters.severity !== 'All' && a.severity !== filters.severity) return false;
      if (filters.status && filters.status !== 'All' && a.status !== filters.status) return false;
      if (filters.search) {
        const q = filters.search.toLowerCase();
        return (
          a.anomalyCode.toLowerCase().includes(q) ||
          a.serviceName.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
}
