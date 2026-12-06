import { Router } from 'express';
import * as ops from '../controllers/operations.controller';
import { requireAuth } from '../middleware/auth.middleware';

export const operationsRouter = Router();

operationsRouter.use(requireAuth);

// Monitoring & Services
operationsRouter.get('/monitoring/overview', ops.getOverview);
operationsRouter.post('/monitoring/tick', ops.triggerTelemetryTick);
operationsRouter.get('/services', ops.listServices);
operationsRouter.get('/services/:id', ops.getServiceDetail);
operationsRouter.post('/services/:id/check', ops.checkServiceHealth);

// Anomalies
operationsRouter.get('/anomalies', ops.listAnomalies);
operationsRouter.post('/anomalies/scan', ops.scanAnomalies);

// Incidents & History
operationsRouter.get('/incidents', ops.listIncidents);
operationsRouter.post('/incidents', ops.createIncident);
operationsRouter.get('/incidents/export/csv', ops.exportIncidentsCsv);
operationsRouter.get('/incidents/:id', ops.getIncidentDetail);

// Root Cause Analysis & AI Assistant
operationsRouter.get('/rca', ops.listRcas);
operationsRouter.post('/rca/:incidentId/analyze', ops.analyzeRca);
operationsRouter.post('/ai/assistant', ops.askAssistant);

// Self-Healing & Recovery Workflows
operationsRouter.post('/recovery/demo-failure', ops.triggerDemoFailure);
operationsRouter.post('/recovery/incidents/:incidentId/run-self-healing', ops.runSelfHealing);
operationsRouter.post('/recovery/actions/:actionId/decide', ops.decideRecovery);
operationsRouter.post('/recovery/actions/:actionId/rollback', ops.rollbackRecovery);
operationsRouter.get('/recovery/verifications', ops.listVerifications);

// Notifications, Audit & System Config
operationsRouter.get('/notifications', ops.listNotifications);
operationsRouter.patch('/notifications/:id/read', ops.markNotificationRead);
operationsRouter.post('/notifications/read-all', ops.markAllNotificationsRead);
operationsRouter.get('/audit-logs', ops.listAuditLogs);
operationsRouter.get('/system/status', ops.getSystemConfigStatus);
