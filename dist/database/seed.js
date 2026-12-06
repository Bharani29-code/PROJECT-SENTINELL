"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedDatabase = seedDatabase;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const uuid_1 = require("uuid");
const client_1 = require("./client");
const SEED_SERVICES = [
    {
        slug: 'api-gateway',
        name: 'Edge API Gateway',
        category: 'Ingress & Routing',
        tier: 'Tier-0 Critical',
        region: 'us-central1',
        endpointUrl: 'https://gateway.sentinel.internal/health',
        status: 'Healthy',
        cpu: 38.4,
        memory: 54.2,
        disk: 31.0,
        netIn: 142.5,
        netOut: 196.8,
        rt: 42.3,
        avail: 99.99,
        errRate: 0.04,
        instances: 6,
        version: 'v3.14.2',
        deps: ['auth-service', 'payment-engine', 'telemetry-ingestor']
    },
    {
        slug: 'auth-service',
        name: 'Identity & Auth Service',
        category: 'Security & IAM',
        tier: 'Tier-0 Critical',
        region: 'us-central1',
        endpointUrl: 'https://iam.sentinel.internal/health',
        status: 'Healthy',
        cpu: 24.1,
        memory: 46.8,
        disk: 22.5,
        netIn: 48.2,
        netOut: 52.1,
        rt: 28.6,
        avail: 99.99,
        errRate: 0.01,
        instances: 4,
        version: 'v2.9.0',
        deps: ['primary-postgres']
    },
    {
        slug: 'payment-engine',
        name: 'Transaction & Billing Engine',
        category: 'Core Compute',
        tier: 'Tier-0 Critical',
        region: 'us-east1',
        endpointUrl: 'https://billing.sentinel.internal/health',
        status: 'Healthy',
        cpu: 44.7,
        memory: 61.3,
        disk: 44.2,
        netIn: 76.4,
        netOut: 69.2,
        rt: 64.8,
        avail: 99.97,
        errRate: 0.08,
        instances: 5,
        version: 'v4.2.1',
        deps: ['primary-postgres', 'redis-cache', 'event-pubsub']
    },
    {
        slug: 'telemetry-ingestor',
        name: 'Cloud Telemetry Ingestor',
        category: 'Observability Pipeline',
        tier: 'Tier-1 Core',
        region: 'us-central1',
        endpointUrl: 'https://telemetry.sentinel.internal/health',
        status: 'Warning',
        cpu: 72.6,
        memory: 74.1,
        disk: 58.3,
        netIn: 215.0,
        netOut: 118.4,
        rt: 138.4,
        avail: 99.91,
        errRate: 0.42,
        instances: 4,
        version: 'v1.18.4',
        deps: ['event-pubsub', 'analytics-worker']
    },
    {
        slug: 'analytics-worker',
        name: 'AI Inference & Analytics Worker',
        category: 'AI / ML Compute',
        tier: 'Tier-1 Core',
        region: 'us-central1',
        endpointUrl: 'https://inference.sentinel.internal/health',
        status: 'Healthy',
        cpu: 56.2,
        memory: 66.5,
        disk: 48.7,
        netIn: 62.1,
        netOut: 44.8,
        rt: 112.0,
        avail: 99.95,
        errRate: 0.12,
        instances: 3,
        version: 'v2.4.7',
        deps: ['primary-postgres', 'redis-cache']
    },
    {
        slug: 'primary-postgres',
        name: 'Cloud SQL Primary Cluster',
        category: 'Managed Database',
        tier: 'Tier-0 Critical',
        region: 'us-central1',
        endpointUrl: 'postgres://cloudsql-primary.sentinel.internal:5432',
        status: 'Healthy',
        cpu: 41.9,
        memory: 68.4,
        disk: 62.1,
        netIn: 110.3,
        netOut: 145.6,
        rt: 14.2,
        avail: 99.99,
        errRate: 0.0,
        instances: 2,
        version: 'PostgreSQL 16.4',
        deps: []
    },
    {
        slug: 'redis-cache',
        name: 'Distributed Cache Mesh',
        category: 'In-Memory Store',
        tier: 'Tier-1 Core',
        region: 'us-central1',
        endpointUrl: 'redis://cache.sentinel.internal:6379',
        status: 'Healthy',
        cpu: 19.5,
        memory: 52.0,
        disk: 15.2,
        netIn: 94.7,
        netOut: 112.9,
        rt: 3.4,
        avail: 100.0,
        errRate: 0.0,
        instances: 3,
        version: 'Redis 7.2',
        deps: []
    },
    {
        slug: 'event-pubsub',
        name: 'Cloud Pub/Sub Event Bus',
        category: 'Messaging & Async',
        tier: 'Tier-1 Core',
        region: 'global',
        endpointUrl: 'pubsub://projects/sentinel-prod/topics/events',
        status: 'Healthy',
        cpu: 29.8,
        memory: 43.2,
        disk: 19.8,
        netIn: 164.2,
        netOut: 168.1,
        rt: 21.5,
        avail: 99.99,
        errRate: 0.02,
        instances: 4,
        version: 'GCP-Managed',
        deps: []
    }
];
async function seedDatabase() {
    const now = new Date();
    const nowIso = now.toISOString();
    // 1. Seed default operator user if users table is empty
    const userCount = await client_1.db.queryOne('SELECT COUNT(*) AS count FROM users');
    let demoUserId = '';
    if (!userCount || Number(userCount.count) === 0) {
        demoUserId = (0, uuid_1.v4)();
        const passwordHash = await bcryptjs_1.default.hash('Sentinel@2026', 10);
        await client_1.db.execute(`INSERT INTO users (id, email, name, password_hash, role, department, job_title, remember_preference, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [
            demoUserId,
            'operator@sentinel.cloud',
            'Alex Mercer (Lead SRE)',
            passwordHash,
            'ADMIN',
            'Autonomous Operations',
            'Principal Site Reliability Engineer',
            1,
            nowIso,
            nowIso
        ]);
    }
    else {
        const firstUser = await client_1.db.queryOne('SELECT id FROM users LIMIT 1');
        demoUserId = firstUser?.id || '';
    }
    // 2. Seed services if empty
    const serviceCount = await client_1.db.queryOne('SELECT COUNT(*) AS count FROM services');
    const serviceIdBySlug = {};
    if (!serviceCount || Number(serviceCount.count) === 0) {
        for (const svc of SEED_SERVICES) {
            const id = (0, uuid_1.v4)();
            serviceIdBySlug[svc.slug] = id;
            await client_1.db.execute(`INSERT INTO services (
          id, slug, name, category, tier, region, endpoint_url, status,
          cpu_usage, memory_usage, disk_usage, network_in_mbps, network_out_mbps,
          response_time_ms, availability_pct, error_rate_pct, instance_count, version,
          dependencies_json, last_checked_at, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`, [
                id,
                svc.slug,
                svc.name,
                svc.category,
                svc.tier,
                svc.region,
                svc.endpointUrl,
                svc.status,
                svc.cpu,
                svc.memory,
                svc.disk,
                svc.netIn,
                svc.netOut,
                svc.rt,
                svc.avail,
                svc.errRate,
                svc.instances,
                svc.version,
                JSON.stringify(svc.deps),
                nowIso,
                nowIso,
                nowIso
            ]);
            // Seed 24 historical metric points (every 5 minutes over past 2 hours)
            for (let i = 24; i >= 1; i--) {
                const ts = new Date(now.getTime() - i * 5 * 60 * 1000).toISOString();
                const wave = Math.sin(i * 0.45) * 4;
                const cpuVal = Math.max(5, Math.min(95, Number((svc.cpu + wave).toFixed(2))));
                const memVal = Math.max(10, Math.min(95, Number((svc.memory + wave * 0.6).toFixed(2))));
                const rtVal = Math.max(2, Number((svc.rt + wave * 1.4).toFixed(2)));
                await client_1.db.execute(`INSERT INTO metrics (
            id, service_id, cpu_usage, memory_usage, disk_usage, network_in_mbps, network_out_mbps,
            response_time_ms, availability_pct, error_rate_pct, is_simulated, recorded_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [
                    (0, uuid_1.v4)(),
                    id,
                    cpuVal,
                    memVal,
                    svc.disk,
                    Number((svc.netIn + wave * 2).toFixed(2)),
                    Number((svc.netOut + wave * 2.1).toFixed(2)),
                    rtVal,
                    svc.avail,
                    svc.errRate,
                    1,
                    ts
                ]);
            }
            // Seed baseline logs
            await client_1.db.execute(`INSERT INTO service_logs (id, service_id, level, message, metadata_json, trace_id, recorded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`, [
                (0, uuid_1.v4)(),
                id,
                svc.status === 'Warning' ? 'WARN' : 'INFO',
                svc.status === 'Warning'
                    ? 'Consumer lag detected on telemetry partition-3; queue depth elevated above baseline.'
                    : `Health probe passed for ${svc.name} across ${svc.instances} active instances.`,
                JSON.stringify({ region: svc.region, version: svc.version, simulated: true }),
                `tr-${svc.slug}-init`,
                nowIso
            ]);
        }
        // 3. Seed one historical resolved incident + RCA + verification, and one active warning anomaly
        const paymentId = serviceIdBySlug['payment-engine'];
        const ingestorId = serviceIdBySlug['telemetry-ingestor'];
        const histAnomalyId = (0, uuid_1.v4)();
        const histIncidentId = (0, uuid_1.v4)();
        const histActionId = (0, uuid_1.v4)();
        const twoHoursAgo = new Date(now.getTime() - 120 * 60 * 1000).toISOString();
        const resolvedAt = new Date(now.getTime() - 104 * 60 * 1000).toISOString();
        await client_1.db.execute(`INSERT INTO anomalies (
        id, anomaly_code, service_id, metric_type, severity, title, description,
        baseline_value, observed_value, z_score, confidence_score, supporting_metrics_json,
        suggested_investigation, status, detected_at, resolved_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`, [
            histAnomalyId,
            'ANM-2026-0101',
            paymentId,
            'response_time_ms',
            'Critical',
            'Sustained API Latency Spike on Transaction & Billing Engine',
            'P95 response latency deviated 4.82 standard deviations above rolling 60-minute baseline due to connection pool saturation.',
            62.4,
            486.2,
            4.82,
            0.94,
            JSON.stringify({ cpu_usage: 89.4, memory_usage: 84.1, error_rate_pct: 3.85 }),
            'Inspect PostgreSQL connection pool wait queue and recent deployment v4.2.0.',
            'Resolved',
            twoHoursAgo,
            resolvedAt
        ]);
        await client_1.db.execute(`INSERT INTO incidents (
        id, incident_code, title, description, service_id, anomaly_id, severity, priority,
        status, workflow_step, detection_source, affected_services_json, is_demo,
        started_at, resolved_at, resolution_duration_sec, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`, [
            histIncidentId,
            'INC-2026-0411',
            'Transaction Engine Connection Pool Exhaustion',
            'Elevated API latency and 503 responses triggered after deployment v4.2.0 leaked idle database connections.',
            paymentId,
            histAnomalyId,
            'Critical',
            'P1',
            'Recovered',
            10,
            'Statistical Z-Score Anomaly Engine',
            JSON.stringify(['Transaction & Billing Engine', 'Edge API Gateway']),
            0,
            twoHoursAgo,
            resolvedAt,
            960,
            twoHoursAgo,
            resolvedAt
        ]);
        await client_1.db.execute(`INSERT INTO root_cause_analyses (
        id, incident_id, summary, detected_symptoms_json, log_evidence_json, related_metrics_json,
        root_cause, ai_explanation, confidence_level, recommended_remediation, model_source, is_simulated_ai, analyzed_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [
            (0, uuid_1.v4)(),
            histIncidentId,
            'Connection pool exhaustion in Transaction & Billing Engine caused cascading gateway timeouts.',
            JSON.stringify([
                'API latency jumped from 62ms to 486ms (+679%)',
                'Error rate climbed from 0.08% to 3.85%',
                'CPU saturation reached 89.4% from retry storms'
            ]),
            JSON.stringify([
                '[ERROR] HikariPool-1 - Connection is not available, request timed out after 30000ms.',
                '[WARN] Edge API Gateway - Upstream billing-engine responded 503 Service Unavailable.'
            ]),
            JSON.stringify({ baselineLatencyMs: 62.4, peakLatencyMs: 486.2, peakCpuPct: 89.4 }),
            'Unclosed transactional DB sessions introduced in release v4.2.0 exhausted Cloud SQL pool slots.',
            'Correlating telemetry spikes with log signatures shows DB pool wait timeouts preceded HTTP 503 errors by 42 seconds. Rolling back to v4.1.9 and recycling worker pods drains leaked connections.',
            0.93,
            'Roll back deployment to v4.2.1 patched image and recycle unhealthy pods.',
            'Sentinel Correlation Engine (Demo Baseline)',
            1,
            twoHoursAgo
        ]);
        await client_1.db.execute(`INSERT INTO recovery_actions (
        id, incident_id, action_type, title, description, command_preview, risk_level,
        requires_approval, rollback_supported, rollback_action, execution_status,
        execution_logs_json, executed_by, started_at, completed_at, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`, [
            histActionId,
            histIncidentId,
            'ROLLBACK_DEPLOYMENT',
            'Deploy Patched Release v4.2.1 & Recycle Pool',
            'Safely drain active connections and roll deployment to patched build v4.2.1 with strict pool timeout.',
            'gcloud run services update payment-engine --image=gcr.io/sentinel/payment:v4.2.1 --region=us-east1',
            'High',
            1,
            1,
            'gcloud run services update-traffic payment-engine --to-revisions=PREVIOUS=100',
            'Completed',
            JSON.stringify([
                'Approved by SRE operator.',
                'Drained 128 stale pool connections cleanly.',
                'Shifted 100% traffic to revision v4.2.1.',
                'Post-deployment readiness probe returned HTTP 200.'
            ]),
            demoUserId || null,
            twoHoursAgo,
            resolvedAt,
            twoHoursAgo
        ]);
        await client_1.db.execute(`INSERT INTO recovery_approvals (
        id, recovery_action_id, incident_id, requested_by, approved_by, decision, decision_note, decided_at, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
            (0, uuid_1.v4)(),
            histActionId,
            histIncidentId,
            demoUserId || null,
            demoUserId || null,
            'Approved',
            'Verified connection leak signature; authorized controlled rollout.',
            twoHoursAgo,
            twoHoursAgo
        ]);
        await client_1.db.execute(`INSERT INTO recovery_verifications (
        id, incident_id, recovery_action_id, before_metrics_json, after_metrics_json,
        health_status, recovery_duration_sec, verification_result, failed_attempts,
        alternative_recommendations_json, notes, verified_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [
            (0, uuid_1.v4)(),
            histIncidentId,
            histActionId,
            JSON.stringify({ cpu_usage: 89.4, memory_usage: 84.1, response_time_ms: 486.2, error_rate_pct: 3.85 }),
            JSON.stringify({ cpu_usage: 44.7, memory_usage: 61.3, response_time_ms: 64.8, error_rate_pct: 0.08 }),
            'Healthy',
            960,
            'Recovered',
            0,
            JSON.stringify(['Increase max_connections quota on Cloud SQL if traffic continues growing.']),
            'All SLA thresholds verified within nominal envelope for 5 consecutive health intervals.',
            resolvedAt
        ]);
        // Active warning anomaly on telemetry-ingestor
        await client_1.db.execute(`INSERT INTO anomalies (
        id, anomaly_code, service_id, metric_type, severity, title, description,
        baseline_value, observed_value, z_score, confidence_score, supporting_metrics_json,
        suggested_investigation, status, detected_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`, [
            (0, uuid_1.v4)(),
            'ANM-2026-0102',
            ingestorId,
            'cpu_usage',
            'Warning',
            'Elevated CPU Pressure on Cloud Telemetry Ingestor',
            'CPU utilization sustained 2.65 standard deviations above baseline during burst metric ingestion.',
            48.0,
            72.6,
            2.65,
            0.86,
            JSON.stringify({ cpu_usage: 72.6, memory_usage: 74.1, response_time_ms: 138.4 }),
            'Inspect Pub/Sub subscriber batch size and consider horizontal scale-out from 4 to 6 replicas.',
            'Active',
            new Date(now.getTime() - 12 * 60 * 1000).toISOString()
        ]);
        // Seed initial notifications
        await client_1.db.execute(`INSERT INTO notifications (id, user_id, title, message, severity, category, is_read, related_incident_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
            (0, uuid_1.v4)(),
            null,
            'Telemetry Ingestor CPU Elevated',
            'Cloud Telemetry Ingestor reached 72.6% CPU (z-score 2.65). Monitoring for auto-scaling threshold.',
            'Warning',
            'Anomaly',
            0,
            null,
            new Date(now.getTime() - 10 * 60 * 1000).toISOString()
        ]);
        await client_1.db.execute(`INSERT INTO notifications (id, user_id, title, message, severity, category, is_read, related_incident_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
            (0, uuid_1.v4)(),
            null,
            'Incident INC-2026-0411 Verified Recovered',
            'Transaction & Billing Engine latency returned to 64.8ms after controlled rollout of v4.2.1.',
            'Healthy',
            'Recovery',
            1,
            histIncidentId,
            resolvedAt
        ]);
        await client_1.db.execute(`INSERT INTO audit_logs (id, user_id, actor_email, action, resource_type, resource_id, details_json, ip_address, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
            (0, uuid_1.v4)(),
            demoUserId || null,
            'operator@sentinel.cloud',
            'SYSTEM_BOOTSTRAP',
            'platform',
            'sentinel-core',
            JSON.stringify({ servicesSeeded: SEED_SERVICES.length, telemetryMode: 'Simulated' }),
            '127.0.0.1',
            nowIso
        ]);
    }
}
//# sourceMappingURL=seed.js.map