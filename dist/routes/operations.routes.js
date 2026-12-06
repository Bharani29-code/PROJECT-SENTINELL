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
exports.operationsRouter = void 0;
const express_1 = require("express");
const ops = __importStar(require("../controllers/operations.controller"));
const auth_middleware_1 = require("../middleware/auth.middleware");
exports.operationsRouter = (0, express_1.Router)();
exports.operationsRouter.use(auth_middleware_1.requireAuth);
// Monitoring & Services
exports.operationsRouter.get('/monitoring/overview', ops.getOverview);
exports.operationsRouter.post('/monitoring/tick', ops.triggerTelemetryTick);
exports.operationsRouter.get('/services', ops.listServices);
exports.operationsRouter.get('/services/:id', ops.getServiceDetail);
exports.operationsRouter.post('/services/:id/check', ops.checkServiceHealth);
// Anomalies
exports.operationsRouter.get('/anomalies', ops.listAnomalies);
exports.operationsRouter.post('/anomalies/scan', ops.scanAnomalies);
// Incidents & History
exports.operationsRouter.get('/incidents', ops.listIncidents);
exports.operationsRouter.post('/incidents', ops.createIncident);
exports.operationsRouter.get('/incidents/export/csv', ops.exportIncidentsCsv);
exports.operationsRouter.get('/incidents/:id', ops.getIncidentDetail);
// Root Cause Analysis & AI Assistant
exports.operationsRouter.get('/rca', ops.listRcas);
exports.operationsRouter.post('/rca/:incidentId/analyze', ops.analyzeRca);
exports.operationsRouter.post('/ai/assistant', ops.askAssistant);
// Self-Healing & Recovery Workflows
exports.operationsRouter.post('/recovery/demo-failure', ops.triggerDemoFailure);
exports.operationsRouter.post('/recovery/incidents/:incidentId/run-self-healing', ops.runSelfHealing);
exports.operationsRouter.post('/recovery/actions/:actionId/decide', ops.decideRecovery);
exports.operationsRouter.post('/recovery/actions/:actionId/rollback', ops.rollbackRecovery);
exports.operationsRouter.get('/recovery/verifications', ops.listVerifications);
// Notifications, Audit & System Config
exports.operationsRouter.get('/notifications', ops.listNotifications);
exports.operationsRouter.patch('/notifications/:id/read', ops.markNotificationRead);
exports.operationsRouter.post('/notifications/read-all', ops.markAllNotificationsRead);
exports.operationsRouter.get('/audit-logs', ops.listAuditLogs);
exports.operationsRouter.get('/system/status', ops.getSystemConfigStatus);
//# sourceMappingURL=operations.routes.js.map