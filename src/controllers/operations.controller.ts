import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { db } from '../database/client';
import * as telemetryService from '../monitoring/telemetry.service';
import * as anomalyService from '../ai/anomaly.service';
import * as rcaService from '../ai/rca.service';
import * as selfHealingService from '../recovery/selfHealing.service';

export async function getOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rangeMinutes = Number(req.query.rangeMinutes || 120);
    const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined;
    const data = await telemetryService.getDashboardOverview({ rangeMinutes, serviceId });
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function triggerTelemetryTick(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await telemetryService.tickTelemetry();
    const detected = await anomalyService.runStatisticalAnomalyScan('manual-tick');
    res.json({ ok: true, detectedAnomalies: detected.length, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function listServices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const services = await telemetryService.listServices({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      tier: typeof req.query.tier === 'string' ? req.query.tier : undefined
    });
    res.json({ services });
  } catch (err) {
    next(err);
  }
}

export async function getServiceDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const detail = await telemetryService.getServiceDetail(String(req.params.id));
    res.json(detail);
  } catch (err) {
    next(err);
  }
}

export async function checkServiceHealth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const service = await telemetryService.runManualHealthCheck(
      String(req.params.id),
      req.user?.email || 'operator',
      req.ip
    );
    res.json({ service });
  } catch (err) {
    next(err);
  }
}

export async function listAnomalies(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const anomalies = await anomalyService.listAnomalies({
      severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined
    });
    res.json({ anomalies });
  } catch (err) {
    next(err);
  }
}

export async function scanAnomalies(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const detected = await anomalyService.runStatisticalAnomalyScan(req.user?.email || 'operator');
    res.json({ detected, count: detected.length });
  } catch (err) {
    next(err);
  }
}

export async function listIncidents(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const incidents = await selfHealingService.listIncidents({
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      historyOnly: req.query.historyOnly === 'true'
    });
    res.json({ incidents });
  } catch (err) {
    next(err);
  }
}

export async function createIncident(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = z
      .object({
        serviceId: z.string().min(1),
        title: z.string().min(4).max(160),
        description: z.string().min(6).max(1000),
        severity: z.enum(['Warning', 'Critical'])
      })
      .parse(req.body);

    const detail = await selfHealingService.createManualIncident({
      ...body,
      actorEmail: req.user?.email || 'operator',
      ipAddress: req.ip
    });
    res.status(201).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function getIncidentDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const detail = await selfHealingService.getIncidentDetail(String(req.params.id));
    res.json(detail);
  } catch (err) {
    next(err);
  }
}

export async function exportIncidentsCsv(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const csv = await selfHealingService.exportIncidentsCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sentinel-incidents-report.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
}

export async function listRcas(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rcas = await rcaService.listAllRcas();
    res.json({ rcas });
  } catch (err) {
    next(err);
  }
}

export async function analyzeRca(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rca = await rcaService.generateOrFetchRca(String(req.params.incidentId), true);
    res.json({ rca });
  } catch (err) {
    next(err);
  }
}

export async function askAssistant(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { question } = z
      .object({ question: z.string().min(2, 'Please enter a question.').max(1000) })
      .parse(req.body);
    const reply = await rcaService.askAiOperationsAssistant(question);
    res.json(reply);
  } catch (err) {
    next(err);
  }
}

export async function triggerDemoFailure(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = z
      .object({
        serviceSlugOrId: z.string().optional(),
        failureMode: z.enum(['connection_pool', 'memory_leak', 'traffic_spike']).optional()
      })
      .parse(req.body || {});

    const detail = await selfHealingService.triggerDemoFailure({
      ...body,
      actorEmail: req.user?.email || 'operator',
      ipAddress: req.ip
    });
    res.status(201).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function runSelfHealing(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const detail = await selfHealingService.runSelfHealingDiagnosisAndPlan({
      incidentId: String(req.params.incidentId),
      actorUserId: req.user?.id,
      actorEmail: req.user?.email || 'operator',
      ipAddress: req.ip
    });
    res.json(detail);
  } catch (err) {
    next(err);
  }
}

export async function decideRecovery(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = z
      .object({
        decision: z.enum(['Approved', 'Rejected']),
        note: z.string().max(400).optional(),
        simulateFailedRecovery: z.boolean().optional()
      })
      .parse(req.body);

    const detail = await selfHealingService.decideRecoveryApproval({
      actionId: String(req.params.actionId),
      decision: body.decision,
      note: body.note,
      simulateFailedRecovery: body.simulateFailedRecovery,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      ipAddress: req.ip
    });
    res.json(detail);
  } catch (err) {
    next(err);
  }
}

export async function rollbackRecovery(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const detail = await selfHealingService.rollbackAction({
      actionId: String(req.params.actionId),
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      ipAddress: req.ip
    });
    res.json(detail);
  } catch (err) {
    next(err);
  }
}

export async function listVerifications(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const verifications = await selfHealingService.listRecoveryVerifications();
    res.json({ verifications });
  } catch (err) {
    next(err);
  }
}

export async function listNotifications(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const notifications = await db.query<{
      id: string;
      title: string;
      message: string;
      severity: string;
      category: string;
      is_read: number;
      related_incident_id: string | null;
      created_at: string;
    }>('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 30');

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
  } catch (err) {
    next(err);
  }
}

export async function markNotificationRead(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await db.execute('UPDATE notifications SET is_read = 1 WHERE id = $1', [String(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function markAllNotificationsRead(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await db.execute('UPDATE notifications SET is_read = 1 WHERE is_read = 0');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function listAuditLogs(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const logs = await db.query<{
      id: string;
      actor_email: string;
      action: string;
      resource_type: string;
      resource_id: string | null;
      details_json: string;
      ip_address: string | null;
      created_at: string;
    }>('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50');

    res.json({ logs });
  } catch (err) {
    next(err);
  }
}

export async function getSystemConfigStatus(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const dbHealth = await db.healthCheck();
    res.json({
      platform: 'PROJECT SENTINEL',
      version: '1.0.0',
      database: {
        dialect: dbHealth.dialect,
        mode: dbHealth.dialect === 'postgres' ? 'PostgreSQL / Cloud SQL' : 'Embedded SQLite (Local Demo)'
      },
      telemetry: {
        gcpEnabled: env.gcpTelemetryEnabled,
        mode: env.gcpTelemetryEnabled ? 'Google Cloud Monitoring' : 'Simulated Telemetry (Demo Mode)',
        projectId: env.gcpProjectId || 'Not configured (Demo Mode)',
        region: env.gcpRegion
      },
      ai: {
        geminiConfigured: Boolean(env.geminiApiKey),
        model: env.geminiApiKey ? env.geminiModel : 'Sentinel Statistical & Grounded Demo AI'
      }
    });
  } catch (err) {
    next(err);
  }
}
