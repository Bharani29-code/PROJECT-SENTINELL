"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordAuditLog = recordAuditLog;
exports.createNotification = createNotification;
const uuid_1 = require("uuid");
const client_1 = require("../database/client");
async function recordAuditLog(input) {
    await client_1.db.execute(`INSERT INTO audit_logs (id, user_id, actor_email, action, resource_type, resource_id, details_json, ip_address, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
        (0, uuid_1.v4)(),
        input.userId ?? null,
        input.actorEmail,
        input.action,
        input.resourceType,
        input.resourceId ?? null,
        JSON.stringify(input.details ?? {}),
        input.ipAddress ?? 'system',
        new Date().toISOString()
    ]);
}
async function createNotification(input) {
    await client_1.db.execute(`INSERT INTO notifications (id, user_id, title, message, severity, category, is_read, related_incident_id, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
        (0, uuid_1.v4)(),
        input.userId ?? null,
        input.title,
        input.message,
        input.severity,
        input.category,
        0,
        input.relatedIncidentId ?? null,
        new Date().toISOString()
    ]);
}
//# sourceMappingURL=audit.js.map