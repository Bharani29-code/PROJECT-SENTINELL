import { v4 as uuidv4 } from 'uuid';
import { db } from '../database/client';

export interface AuditEntryInput {
  userId?: string | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function recordAuditLog(input: AuditEntryInput): Promise<void> {
  await db.execute(
    `INSERT INTO audit_logs (id, user_id, actor_email, action, resource_type, resource_id, details_json, ip_address, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      uuidv4(),
      input.userId ?? null,
      input.actorEmail,
      input.action,
      input.resourceType,
      input.resourceId ?? null,
      JSON.stringify(input.details ?? {}),
      input.ipAddress ?? 'system',
      new Date().toISOString()
    ]
  );
}

export interface NotificationInput {
  userId?: string | null;
  title: string;
  message: string;
  severity: 'Healthy' | 'Warning' | 'Critical' | 'Info';
  category: string;
  relatedIncidentId?: string | null;
}

export async function createNotification(input: NotificationInput): Promise<void> {
  await db.execute(
    `INSERT INTO notifications (id, user_id, title, message, severity, category, is_read, related_incident_id, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      uuidv4(),
      input.userId ?? null,
      input.title,
      input.message,
      input.severity,
      input.category,
      0,
      input.relatedIncidentId ?? null,
      new Date().toISOString()
    ]
  );
}
