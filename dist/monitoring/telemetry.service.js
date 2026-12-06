"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatService = formatService;
exports.tickTelemetry = tickTelemetry;
exports.listServices = listServices;
exports.getServiceDetail = getServiceDetail;
exports.runManualHealthCheck = runManualHealthCheck;
exports.getDashboardOverview = getDashboardOverview;
const uuid_1 = require("uuid");
const env_1 = require("../config/env");
const client_1 = require("../database/client");
const audit_1 = require("../utilities/audit");
const errors_1 = require("../utilities/errors");
function clamp(val, min, max) {
    return Math.max(min, Math.min(max, Number(val.toFixed(2))));
}
function deriveStatus(cpu, mem, rt, errRate) {
    if (cpu >= 85 || mem >= 88 || rt >= 350 || errRate >= 2.5)
        return 'Critical';
    if (cpu >= 68 || mem >= 75 || rt >= 130 || errRate >= 0.35)
        return 'Warning';
    return 'Healthy';
}
function formatService(row) {
    return {
        id: row.id,
        slug: row.slug,
        name: row.name,
        category: row.category,
        tier: row.tier,
        region: row.region,
        endpointUrl: row.endpoint_url,
        status: row.status,
        cpuUsage: Number(row.cpu_usage),
        memoryUsage: Number(row.memory_usage),
        diskUsage: Number(row.disk_usage),
        networkInMbps: Number(row.network_in_mbps),
        networkOutMbps: Number(row.network_out_mbps),
        responseTimeMs: Number(row.response_time_ms),
        availabilityPct: Number(row.availability_pct),
        errorRatePct: Number(row.error_rate_pct),
        instanceCount: Number(row.instance_count),
        version: row.version,
        dependencies: (0, errors_1.safeJsonParse)(row.dependencies_json, []),
        lastCheckedAt: row.last_checked_at
    };
}
/**
 * Generates a fresh telemetry sample for all services.
 * Services experiencing an open incident stay elevated until remediated.
 */
async function tickTelemetry() {
    const services = await client_1.db.query('SELECT * FROM services');
    const openIncidents = await client_1.db.query("SELECT service_id FROM incidents WHERE status NOT IN ('Recovered', 'Resolved', 'Closed')");
    const impactedIds = new Set(openIncidents.map((i) => i.service_id));
    const nowIso = new Date().toISOString();
    for (const svc of services) {
        const isImpacted = impactedIds.has(svc.id);
        const delta = () => (Math.random() - 0.48) * 3.2;
        const nextCpu = isImpacted
            ? clamp(svc.cpu_usage + (Math.random() - 0.4) * 2.5, 78, 96)
            : clamp(svc.cpu_usage + delta(), 12, svc.status === 'Warning' ? 79 : 66);
        const nextMem = isImpacted
            ? clamp(svc.memory_usage + (Math.random() - 0.4) * 1.8, 76, 94)
            : clamp(svc.memory_usage + delta() * 0.5, 25, svc.status === 'Warning' ? 80 : 73);
        const nextDisk = clamp(svc.disk_usage + (Math.random() - 0.5) * 0.2, 10, 88);
        const nextNetIn = clamp(svc.network_in_mbps + delta() * 3.5, 15, 420);
        const nextNetOut = clamp(svc.network_out_mbps + delta() * 3.2, 15, 450);
        const nextRt = isImpacted
            ? clamp(svc.response_time_ms + (Math.random() - 0.45) * 24, 340, 850)
            : clamp(svc.response_time_ms + delta() * 2.2, 2.5, svc.status === 'Warning' ? 165 : 120);
        const nextErr = isImpacted
            ? clamp(svc.error_rate_pct + (Math.random() - 0.45) * 0.6, 2.2, 12.0)
            : clamp(svc.error_rate_pct + (Math.random() - 0.5) * 0.04, 0, svc.status === 'Warning' ? 0.65 : 0.25);
        const nextAvail = isImpacted ? clamp(98.2 + Math.random() * 0.9, 95, 99.3) : svc.availability_pct;
        const nextStatus = isImpacted ? 'Critical' : deriveStatus(nextCpu, nextMem, nextRt, nextErr);
        await client_1.db.execute(`INSERT INTO metrics (
        id, service_id, cpu_usage, memory_usage, disk_usage, network_in_mbps, network_out_mbps,
        response_time_ms, availability_pct, error_rate_pct, is_simulated, recorded_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [
            (0, uuid_1.v4)(),
            svc.id,
            nextCpu,
            nextMem,
            nextDisk,
            nextNetIn,
            nextNetOut,
            nextRt,
            nextAvail,
            nextErr,
            env_1.env.gcpTelemetryEnabled ? 0 : 1,
            nowIso
        ]);
        await client_1.db.execute(`UPDATE services SET
        status = $1, cpu_usage = $2, memory_usage = $3, disk_usage = $4,
        network_in_mbps = $5, network_out_mbps = $6, response_time_ms = $7,
        availability_pct = $8, error_rate_pct = $9, last_checked_at = $10, updated_at = $11
       WHERE id = $12`, [
            nextStatus,
            nextCpu,
            nextMem,
            nextDisk,
            nextNetIn,
            nextNetOut,
            nextRt,
            nextAvail,
            nextErr,
            nowIso,
            nowIso,
            svc.id
        ]);
    }
}
async function listServices(filters) {
    const services = await client_1.db.query('SELECT * FROM services ORDER BY tier ASC, name ASC');
    return services
        .map(formatService)
        .filter((svc) => {
        if (filters.status && filters.status !== 'All' && svc.status !== filters.status)
            return false;
        if (filters.tier && filters.tier !== 'All' && svc.tier !== filters.tier)
            return false;
        if (filters.search) {
            const q = filters.search.toLowerCase();
            return (svc.name.toLowerCase().includes(q) ||
                svc.slug.toLowerCase().includes(q) ||
                svc.category.toLowerCase().includes(q) ||
                svc.region.toLowerCase().includes(q));
        }
        return true;
    });
}
async function getServiceDetail(idOrSlug) {
    const svc = await client_1.db.queryOne('SELECT * FROM services WHERE id = $1 OR slug = $2', [idOrSlug, idOrSlug]);
    if (!svc)
        throw new errors_1.AppError(404, 'Service not found.', 'SERVICE_NOT_FOUND');
    const metrics = await client_1.db.query('SELECT * FROM metrics WHERE service_id = $1 ORDER BY recorded_at DESC LIMIT 40', [svc.id]);
    const logs = await client_1.db.query('SELECT * FROM service_logs WHERE service_id = $1 ORDER BY recorded_at DESC LIMIT 30', [svc.id]);
    const anomalies = await client_1.db.query('SELECT * FROM anomalies WHERE service_id = $1 ORDER BY detected_at DESC LIMIT 10', [svc.id]);
    const incidents = await client_1.db.query('SELECT * FROM incidents WHERE service_id = $1 ORDER BY started_at DESC LIMIT 10', [svc.id]);
    return {
        service: formatService(svc),
        metrics: metrics.reverse().map((m) => ({
            timestamp: m.recorded_at,
            cpuUsage: Number(m.cpu_usage),
            memoryUsage: Number(m.memory_usage),
            diskUsage: Number(m.disk_usage),
            networkInMbps: Number(m.network_in_mbps),
            networkOutMbps: Number(m.network_out_mbps),
            responseTimeMs: Number(m.response_time_ms),
            availabilityPct: Number(m.availability_pct),
            errorRatePct: Number(m.error_rate_pct),
            isSimulated: Boolean(m.is_simulated)
        })),
        logs: logs.map((l) => ({
            id: l.id,
            level: l.level,
            message: l.message,
            metadata: (0, errors_1.safeJsonParse)(l.metadata_json, {}),
            traceId: l.trace_id,
            recordedAt: l.recorded_at
        })),
        anomalies,
        incidents
    };
}
async function runManualHealthCheck(idOrSlug, actorEmail, ipAddress) {
    const svc = await client_1.db.queryOne('SELECT * FROM services WHERE id = $1 OR slug = $2', [idOrSlug, idOrSlug]);
    if (!svc)
        throw new errors_1.AppError(404, 'Service not found.', 'SERVICE_NOT_FOUND');
    const nowIso = new Date().toISOString();
    await client_1.db.execute('UPDATE services SET last_checked_at = $1, updated_at = $2 WHERE id = $3', [
        nowIso,
        nowIso,
        svc.id
    ]);
    await client_1.db.execute(`INSERT INTO service_logs (id, service_id, level, message, metadata_json, trace_id, recorded_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`, [
        (0, uuid_1.v4)(),
        svc.id,
        svc.status === 'Critical' ? 'ERROR' : svc.status === 'Warning' ? 'WARN' : 'INFO',
        `Manual health probe executed by ${actorEmail}: status=${svc.status}, cpu=${svc.cpu_usage}%, mem=${svc.memory_usage}%, latency=${svc.response_time_ms}ms.`,
        JSON.stringify({ probeType: 'on-demand', simulated: !env_1.env.gcpTelemetryEnabled }),
        `probe-${Date.now()}`,
        nowIso
    ]);
    await (0, audit_1.recordAuditLog)({
        actorEmail,
        action: 'SERVICE_HEALTH_CHECK',
        resourceType: 'service',
        resourceId: svc.id,
        details: { serviceName: svc.name, status: svc.status },
        ipAddress
    });
    const refreshed = await client_1.db.queryOne('SELECT * FROM services WHERE id = $1', [svc.id]);
    return formatService(refreshed);
}
async function getDashboardOverview(params) {
    const rangeMinutes = params.rangeMinutes || 120;
    const cutoffIso = new Date(Date.now() - rangeMinutes * 60 * 1000).toISOString();
    const allServices = await client_1.db.query('SELECT * FROM services ORDER BY name ASC');
    const filteredServices = params.serviceId && params.serviceId !== 'all'
        ? allServices.filter((s) => s.id === params.serviceId || s.slug === params.serviceId)
        : allServices;
    const targetIds = filteredServices.map((s) => s.id);
    const totalServices = filteredServices.length;
    const healthyServices = filteredServices.filter((s) => s.status === 'Healthy').length;
    const warningServices = filteredServices.filter((s) => s.status === 'Warning').length;
    const criticalServices = filteredServices.filter((s) => s.status === 'Critical').length;
    const activeIncidentsRow = await client_1.db.queryOne("SELECT COUNT(*) AS count FROM incidents WHERE status NOT IN ('Recovered', 'Resolved', 'Closed')");
    const criticalAlertsRow = await client_1.db.queryOne("SELECT COUNT(*) AS count FROM anomalies WHERE status = 'Active' AND severity = 'Critical'");
    const avg = (nums) => nums.length === 0 ? 0 : Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
    const systemAvailability = avg(filteredServices.map((s) => Number(s.availability_pct)));
    const avgResponseTime = avg(filteredServices.map((s) => Number(s.response_time_ms)));
    const avgCpu = avg(filteredServices.map((s) => Number(s.cpu_usage)));
    const avgMemory = avg(filteredServices.map((s) => Number(s.memory_usage)));
    // Fetch recent metrics for time-series aggregation
    const rawMetrics = await client_1.db.query('SELECT * FROM metrics WHERE recorded_at >= $1 ORDER BY recorded_at ASC', [cutoffIso]);
    const scopedMetrics = rawMetrics.filter((m) => targetIds.includes(m.service_id));
    // Group into minute-level buckets so multi-service averages render smoothly
    const bucketMap = new Map();
    for (const m of scopedMetrics) {
        const key = m.recorded_at.slice(0, 16); // YYYY-MM-DDTHH:mm
        if (!bucketMap.has(key)) {
            bucketMap.set(key, { cpu: [], mem: [], netIn: [], netOut: [], rt: [], avail: [] });
        }
        const b = bucketMap.get(key);
        b.cpu.push(Number(m.cpu_usage));
        b.mem.push(Number(m.memory_usage));
        b.netIn.push(Number(m.network_in_mbps));
        b.netOut.push(Number(m.network_out_mbps));
        b.rt.push(Number(m.response_time_ms));
        b.avail.push(Number(m.availability_pct));
    }
    const timeSeries = Array.from(bucketMap.entries())
        .slice(-36)
        .map(([ts, b]) => ({
        timestamp: ts,
        label: ts.slice(11, 16),
        cpu: avg(b.cpu),
        memory: avg(b.mem),
        networkIn: Number(b.netIn.reduce((x, y) => x + y, 0).toFixed(1)),
        networkOut: Number(b.netOut.reduce((x, y) => x + y, 0).toFixed(1)),
        responseTime: avg(b.rt),
        availability: avg(b.avail)
    }));
    // Incident frequency chart (grouped by severity & status from real DB rows)
    const incidents = await client_1.db.query('SELECT id, incident_code, title, severity, status, started_at FROM incidents ORDER BY started_at DESC LIMIT 30');
    const freqMap = new Map();
    for (const inc of incidents) {
        const day = inc.started_at.slice(0, 10);
        if (!freqMap.has(day)) {
            freqMap.set(day, { bucket: day, critical: 0, warning: 0, resolved: 0 });
        }
        const entry = freqMap.get(day);
        if (inc.status === 'Recovered' || inc.status === 'Resolved')
            entry.resolved++;
        else if (inc.severity === 'Critical')
            entry.critical++;
        else
            entry.warning++;
    }
    const recentAudit = await client_1.db.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 12');
    const recentLogs = await client_1.db.query('SELECT * FROM service_logs ORDER BY recorded_at DESC LIMIT 25');
    const svcNameById = new Map(allServices.map((s) => [s.id, s.name]));
    return {
        telemetryMode: env_1.env.gcpTelemetryEnabled ? 'GCP Cloud Monitoring' : 'Simulated Telemetry (Demo Mode)',
        isSimulated: !env_1.env.gcpTelemetryEnabled,
        lastUpdated: new Date().toISOString(),
        kpis: {
            totalMonitoredServices: totalServices,
            healthyServices,
            activeIncidents: Number(activeIncidentsRow?.count ?? 0),
            criticalAlerts: Number(criticalAlertsRow?.count ?? 0),
            systemAvailability,
            averageResponseTimeMs: avgResponseTime,
            cpuUtilizationPct: avgCpu,
            memoryUtilizationPct: avgMemory
        },
        statusDistribution: [
            { name: 'Healthy', value: healthyServices, color: '#16A34A' },
            { name: 'Warning', value: warningServices, color: '#D97706' },
            { name: 'Critical', value: criticalServices, color: '#DC2626' }
        ],
        timeSeries,
        incidentFrequency: Array.from(freqMap.values()).reverse(),
        recentTimeline: recentAudit.map((a) => ({
            id: a.id,
            actor: a.actor_email,
            action: a.action,
            resourceType: a.resource_type,
            details: (0, errors_1.safeJsonParse)(a.details_json, {}),
            timestamp: a.created_at
        })),
        recentLogs: recentLogs.map((l) => ({
            id: l.id,
            serviceId: l.service_id,
            serviceName: svcNameById.get(l.service_id) || 'Unknown Service',
            level: l.level,
            message: l.message,
            traceId: l.trace_id,
            recordedAt: l.recorded_at
        })),
        services: filteredServices.map(formatService)
    };
}
//# sourceMappingURL=telemetry.service.js.map