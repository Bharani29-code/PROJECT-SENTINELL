"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.getOverview = getOverview;
exports.triggerTelemetryTick = triggerTelemetryTick;
exports.listServices = listServices;
exports.getServiceDetail = getServiceDetail;
exports.checkServiceHealth = checkServiceHealth;
exports.listAnomalies = listAnomalies;
exports.scanAnomalies = scanAnomalies;
exports.listIncidents = listIncidents;
exports.createIncident = createIncident;
exports.getIncidentDetail = getIncidentDetail;
exports.exportIncidentsCsv = exportIncidentsCsv;
exports.listRcas = listRcas;
exports.analyzeRca = analyzeRca;
exports.askAssistant = askAssistant;
exports.triggerDemoFailure = triggerDemoFailure;
exports.runSelfHealing = runSelfHealing;
exports.decideRecovery = decideRecovery;
exports.rollbackRecovery = rollbackRecovery;
exports.listVerifications = listVerifications;
exports.listNotifications = listNotifications;
exports.markNotificationRead = markNotificationRead;
exports.markAllNotificationsRead = markAllNotificationsRead;
exports.listAuditLogs = listAuditLogs;
exports.getSystemConfigStatus = getSystemConfigStatus;
const zod_1 = require("zod");
const env_1 = require("../config/env");
const client_1 = require("../database/client");
const telemetryService = __importStar(require("../monitoring/telemetry.service"));
const anomalyService = __importStar(require("../ai/anomaly.service"));
const rcaService = __importStar(require("../ai/rca.service"));
const selfHealingService = __importStar(require("../recovery/selfHealing.service"));
async function getOverview(req, res, next) {
    try {
        const rangeMinutes = Number(req.query.rangeMinutes || 120);
        const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined;
        const data = await telemetryService.getDashboardOverview({ rangeMinutes, serviceId });
        res.json(data);
    }
    catch (err) {
        next(err);
    }
}
async function triggerTelemetryTick(_req, res, next) {
    try {
        await telemetryService.tickTelemetry();
        const detected = await anomalyService.runStatisticalAnomalyScan('manual-tick');
        res.json({ ok: true, detectedAnomalies: detected.length, timestamp: new Date().toISOString() });
    }
    catch (err) {
        next(err);
    }
}
async function listServices(req, res, next) {
    try {
        const services = await telemetryService.listServices({
            search: typeof req.query.search === 'string' ? req.query.search : undefined,
            status: typeof req.query.status === 'string' ? req.query.status : undefined,
            tier: typeof req.query.tier === 'string' ? req.query.tier : undefined
        });
        res.json({ services });
    }
    catch (err) {
        next(err);
    }
}
async function getServiceDetail(req, res, next) {
    try {
        const detail = await telemetryService.getServiceDetail(String(req.params.id));
        res.json(detail);
    }
    catch (err) {
        next(err);
    }
}
async function checkServiceHealth(req, res, next) {
    try {
        const service = await telemetryService.runManualHealthCheck(String(req.params.id), req.user?.email || 'operator', req.ip);
        res.json({ service });
    }
    catch (err) {
        next(err);
    }
}
async function listAnomalies(req, res, next) {
    try {
        const anomalies = await anomalyService.listAnomalies({
            severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
            status: typeof req.query.status === 'string' ? req.query.status : undefined,
            search: typeof req.query.search === 'string' ? req.query.search : undefined
        });
        res.json({ anomalies });
    }
    catch (err) {
        next(err);
    }
}
async function scanAnomalies(req, res, next) {
    try {
        const detected = await anomalyService.runStatisticalAnomalyScan(req.user?.email || 'operator');
        res.json({ detected, count: detected.length });
    }
    catch (err) {
        next(err);
    }
}
async function listIncidents(req, res, next) {
    try {
        const incidents = await selfHealingService.listIncidents({
            status: typeof req.query.status === 'string' ? req.query.status : undefined,
            severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
            search: typeof req.query.search === 'string' ? req.query.search : undefined,
            historyOnly: req.query.historyOnly === 'true'
        });
        res.json({ incidents });
    }
    catch (err) {
        next(err);
    }
}
async function createIncident(req, res, next) {
    try {
        const body = zod_1.z
            .object({
            serviceId: zod_1.z.string().min(1),
            title: zod_1.z.string().min(4).max(160),
            description: zod_1.z.string().min(6).max(1000),
            severity: zod_1.z.enum(['Warning', 'Critical'])
        })
            .parse(req.body);
        const detail = await selfHealingService.createManualIncident({
            ...body,
            actorEmail: req.user?.email || 'operator',
            ipAddress: req.ip
        });
        res.status(201).json(detail);
    }
    catch (err) {
        next(err);
    }
}
async function getIncidentDetail(req, res, next) {
    try {
        const detail = await selfHealingService.getIncidentDetail(String(req.params.id));
        res.json(detail);
    }
    catch (err) {
        next(err);
    }
}
async function exportIncidentsCsv(_req, res, next) {
    try {
        const csv = await selfHealingService.exportIncidentsCsv();
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="sentinel-incidents-report.csv"');
        res.send(csv);
    }
    catch (err) {
        next(err);
    }
}
async function listRcas(_req, res, next) {
    try {
        const rcas = await rcaService.listAllRcas();
        res.json({ rcas });
    }
    catch (err) {
        next(err);
    }
}
async function analyzeRca(req, res, next) {
    try {
        const rca = await rcaService.generateOrFetchRca(String(req.params.incidentId), true);
        res.json({ rca });
    }
    catch (err) {
        next(err);
    }
}
async function askAssistant(req, res, next) {
    try {
        const { question } = zod_1.z
            .object({ question: zod_1.z.string().min(2, 'Please enter a question.').max(1000) })
            .parse(req.body);
        const reply = await rcaService.askAiOperationsAssistant(question);
        res.json(reply);
    }
    catch (err) {
        next(err);
    }
}
async function triggerDemoFailure(req, res, next) {
    try {
        const body = zod_1.z
            .object({
            serviceSlugOrId: zod_1.z.string().optional(),
            failureMode: zod_1.z.enum(['connection_pool', 'memory_leak', 'traffic_spike']).optional()
        })
            .parse(req.body || {});
        const detail = await selfHealingService.triggerDemoFailure({
            ...body,
            actorEmail: req.user?.email || 'operator',
            ipAddress: req.ip
        });
        res.status(201).json(detail);
    }
    catch (err) {
        next(err);
    }
}
async function runSelfHealing(req, res, next) {
    try {
        const detail = await selfHealingService.runSelfHealingDiagnosisAndPlan({
            incidentId: String(req.params.incidentId),
            actorUserId: req.user?.id,
            actorEmail: req.user?.email || 'operator',
            ipAddress: req.ip
        });
        res.json(detail);
    }
    catch (err) {
        next(err);
    }
}
async function decideRecovery(req, res, next) {
    try {
        const body = zod_1.z
            .object({
            decision: zod_1.z.enum(['Approved', 'Rejected']),
            note: zod_1.z.string().max(400).optional(),
            simulateFailedRecovery: zod_1.z.boolean().optional()
        })
            .parse(req.body);
        const detail = await selfHealingService.decideRecoveryApproval({
            actionId: String(req.params.actionId),
            decision: body.decision,
            note: body.note,
            simulateFailedRecovery: body.simulateFailedRecovery,
            actorUserId: req.user.id,
            actorEmail: req.user.email,
            ipAddress: req.ip
        });
        res.json(detail);
    }
    catch (err) {
        next(err);
    }
}
async function rollbackRecovery(req, res, next) {
    try {
        const detail = await selfHealingService.rollbackAction({
            actionId: String(req.params.actionId),
            actorUserId: req.user.id,
            actorEmail: req.user.email,
            ipAddress: req.ip
        });
        res.json(detail);
    }
    catch (err) {
        next(err);
    }
}
async function listVerifications(_req, res, next) {
    try {
        const verifications = await selfHealingService.listRecoveryVerifications();
        res.json({ verifications });
    }
    catch (err) {
        next(err);
    }
}
async function listNotifications(_req, res, next) {
    try {
        const notifications = await client_1.db.query('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 30');
        res.json({
            notifications: notifications.map((n) => ({
                id: n.id,
                title: n.title,
                message: n.message,
                severity: n.severity,
                category: n.category,
                isRead: Boolean(n.is_read),
                relatedIncidentId: n.related_incident_id,
                createdAt: n.created_at
            }))
        });
    }
    catch (err) {
        next(err);
    }
}
async function markNotificationRead(req, res, next) {
    try {
        await client_1.db.execute('UPDATE notifications SET is_read = 1 WHERE id = $1', [String(req.params.id)]);
        res.json({ ok: true });
    }
    catch (err) {
        next(err);
    }
}
async function markAllNotificationsRead(_req, res, next) {
    try {
        await client_1.db.execute('UPDATE notifications SET is_read = 1 WHERE is_read = 0');
        res.json({ ok: true });
    }
    catch (err) {
        next(err);
    }
}
async function listAuditLogs(_req, res, next) {
    try {
        const logs = await client_1.db.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50');
        res.json({ logs });
    }
    catch (err) {
        next(err);
    }
}
async function getSystemConfigStatus(_req, res, next) {
    try {
        const dbHealth = await client_1.db.healthCheck();
        res.json({
            platform: 'PROJECT SENTINEL',
            version: '1.0.0',
            database: {
                dialect: dbHealth.dialect,
                mode: dbHealth.dialect === 'postgres' ? 'PostgreSQL / Cloud SQL' : 'Embedded SQLite (Local Demo)'
            },
            telemetry: {
                gcpEnabled: env_1.env.gcpTelemetryEnabled,
                mode: env_1.env.gcpTelemetryEnabled ? 'Google Cloud Monitoring' : 'Simulated Telemetry (Demo Mode)',
                projectId: env_1.env.gcpProjectId || 'Not configured (Demo Mode)',
                region: env_1.env.gcpRegion
            },
            ai: {
                geminiConfigured: Boolean(env_1.env.geminiApiKey),
                model: env_1.env.geminiApiKey ? env_1.env.geminiModel : 'Sentinel Statistical & Grounded Demo AI'
            }
        });
    }
    catch (err) {
        next(err);
    }
}
//# sourceMappingURL=operations.controller.js.map