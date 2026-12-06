"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerUser = registerUser;
exports.loginUser = loginUser;
exports.rotateRefreshToken = rotateRefreshToken;
exports.logoutSession = logoutSession;
exports.requestPasswordReset = requestPasswordReset;
exports.resetPasswordWithToken = resetPasswordWithToken;
exports.getUserProfile = getUserProfile;
exports.updateUserProfile = updateUserProfile;
exports.changeUserPassword = changeUserPassword;
const node_crypto_1 = __importDefault(require("node:crypto"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const uuid_1 = require("uuid");
const env_1 = require("../config/env");
const client_1 = require("../database/client");
const audit_1 = require("../utilities/audit");
const errors_1 = require("../utilities/errors");
function toSafeUser(row) {
    return {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role,
        department: row.department,
        jobTitle: row.job_title,
        rememberPreference: Boolean(row.remember_preference),
        lastLoginAt: row.last_login_at,
        createdAt: row.created_at
    };
}
function hashToken(raw) {
    return node_crypto_1.default.createHash('sha256').update(raw).digest('hex');
}
function signAccessToken(user) {
    return jsonwebtoken_1.default.sign({
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        type: 'access'
    }, env_1.env.jwtAccessSecret, { expiresIn: env_1.env.jwtAccessExpiresIn });
}
async function issueRefreshToken(params) {
    const id = (0, uuid_1.v4)();
    const rawToken = node_crypto_1.default.randomBytes(48).toString('hex');
    const tokenHash = hashToken(rawToken);
    const days = params.rememberMe ? env_1.env.jwtRefreshExpiresDays : 1;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const nowIso = new Date().toISOString();
    await client_1.db.execute(`INSERT INTO refresh_tokens (
      id, user_id, token_hash, family_id, remember_me, expires_at, user_agent, ip_address, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
        id,
        params.userId,
        tokenHash,
        params.familyId || (0, uuid_1.v4)(),
        params.rememberMe ? 1 : 0,
        expiresAt.toISOString(),
        params.userAgent || 'unknown',
        params.ipAddress || 'unknown',
        nowIso
    ]);
    return { id, rawToken, expiresAt };
}
async function registerUser(input) {
    const email = input.email.trim().toLowerCase();
    const existing = await client_1.db.queryOne('SELECT id FROM users WHERE email = $1', [email]);
    if (existing) {
        throw new errors_1.AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }
    const nowIso = new Date().toISOString();
    const id = (0, uuid_1.v4)();
    const passwordHash = await bcryptjs_1.default.hash(input.password, 10);
    const rememberMe = input.rememberMe ?? true;
    await client_1.db.execute(`INSERT INTO users (
      id, email, name, password_hash, role, department, job_title, remember_preference, last_login_at, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [
        id,
        email,
        input.name.trim(),
        passwordHash,
        'SRE_OPERATOR',
        input.department?.trim() || 'Platform Reliability',
        input.jobTitle?.trim() || 'Site Reliability Engineer',
        rememberMe ? 1 : 0,
        nowIso,
        nowIso,
        nowIso
    ]);
    const user = await client_1.db.queryOne('SELECT * FROM users WHERE id = $1', [id]);
    if (!user)
        throw new errors_1.AppError(500, 'Failed to create user.');
    const accessToken = signAccessToken(user);
    const refresh = await issueRefreshToken({
        userId: user.id,
        rememberMe,
        userAgent: input.userAgent,
        ipAddress: input.ipAddress
    });
    await (0, audit_1.recordAuditLog)({
        userId: user.id,
        actorEmail: user.email,
        action: 'USER_REGISTERED',
        resourceType: 'user',
        resourceId: user.id,
        ipAddress: input.ipAddress
    });
    return { user: toSafeUser(user), accessToken, refreshToken: refresh.rawToken, rememberMe };
}
async function loginUser(input) {
    const email = input.email.trim().toLowerCase();
    const user = await client_1.db.queryOne('SELECT * FROM users WHERE email = $1', [email]);
    if (!user) {
        throw new errors_1.AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }
    const valid = await bcryptjs_1.default.compare(input.password, user.password_hash);
    if (!valid) {
        await (0, audit_1.recordAuditLog)({
            userId: user.id,
            actorEmail: email,
            action: 'LOGIN_FAILED',
            resourceType: 'auth',
            resourceId: user.id,
            ipAddress: input.ipAddress
        });
        throw new errors_1.AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }
    const rememberMe = input.rememberMe ?? Boolean(user.remember_preference);
    const nowIso = new Date().toISOString();
    await client_1.db.execute('UPDATE users SET last_login_at = $1, remember_preference = $2, updated_at = $3 WHERE id = $4', [nowIso, rememberMe ? 1 : 0, nowIso, user.id]);
    user.last_login_at = nowIso;
    user.remember_preference = rememberMe ? 1 : 0;
    const accessToken = signAccessToken(user);
    const refresh = await issueRefreshToken({
        userId: user.id,
        rememberMe,
        userAgent: input.userAgent,
        ipAddress: input.ipAddress
    });
    await (0, audit_1.recordAuditLog)({
        userId: user.id,
        actorEmail: user.email,
        action: 'USER_LOGIN',
        resourceType: 'auth',
        resourceId: user.id,
        details: { rememberMe },
        ipAddress: input.ipAddress
    });
    return { user: toSafeUser(user), accessToken, refreshToken: refresh.rawToken, rememberMe };
}
async function rotateRefreshToken(input) {
    const tokenHash = hashToken(input.rawToken);
    const record = await client_1.db.queryOne('SELECT * FROM refresh_tokens WHERE token_hash = $1', [tokenHash]);
    if (!record) {
        throw new errors_1.AppError(401, 'Invalid refresh session. Please sign in again.', 'INVALID_REFRESH');
    }
    // Reuse detection: if token was already revoked, revoke entire family
    if (record.revoked_at) {
        await client_1.db.execute('UPDATE refresh_tokens SET revoked_at = $1 WHERE family_id = $2 AND revoked_at IS NULL', [new Date().toISOString(), record.family_id]);
        throw new errors_1.AppError(401, 'Session token reuse detected. Please sign in again.', 'TOKEN_REUSE_DETECTED');
    }
    if (new Date(record.expires_at).getTime() <= Date.now()) {
        await client_1.db.execute('UPDATE refresh_tokens SET revoked_at = $1 WHERE id = $2', [
            new Date().toISOString(),
            record.id
        ]);
        throw new errors_1.AppError(401, 'Refresh session expired. Please sign in again.', 'REFRESH_EXPIRED');
    }
    const user = await client_1.db.queryOne('SELECT * FROM users WHERE id = $1', [record.user_id]);
    if (!user) {
        throw new errors_1.AppError(401, 'User account not found.', 'USER_NOT_FOUND');
    }
    const rememberMe = Boolean(record.remember_me);
    const nextRefresh = await issueRefreshToken({
        userId: user.id,
        familyId: record.family_id,
        rememberMe,
        userAgent: input.userAgent,
        ipAddress: input.ipAddress
    });
    await client_1.db.execute('UPDATE refresh_tokens SET revoked_at = $1, replaced_by = $2 WHERE id = $3', [new Date().toISOString(), nextRefresh.id, record.id]);
    return {
        user: toSafeUser(user),
        accessToken: signAccessToken(user),
        refreshToken: nextRefresh.rawToken,
        rememberMe
    };
}
async function logoutSession(rawRefreshToken, userId, email, ipAddress) {
    if (rawRefreshToken) {
        const tokenHash = hashToken(rawRefreshToken);
        const existing = await client_1.db.queryOne('SELECT family_id, user_id FROM refresh_tokens WHERE token_hash = $1', [tokenHash]);
        if (existing) {
            await client_1.db.execute('UPDATE refresh_tokens SET revoked_at = $1 WHERE family_id = $2 AND revoked_at IS NULL', [new Date().toISOString(), existing.family_id]);
        }
    }
    if (email) {
        await (0, audit_1.recordAuditLog)({
            userId: userId ?? null,
            actorEmail: email,
            action: 'USER_LOGOUT',
            resourceType: 'auth',
            resourceId: userId ?? null,
            ipAddress
        });
    }
}
async function requestPasswordReset(emailRaw, ipAddress) {
    const email = emailRaw.trim().toLowerCase();
    const user = await client_1.db.queryOne('SELECT * FROM users WHERE email = $1', [email]);
    if (!user) {
        return {
            message: 'If an account matches that email, password reset instructions have been generated.',
            demoMode: true
        };
    }
    const rawToken = node_crypto_1.default.randomBytes(24).toString('hex');
    const tokenHash = hashToken(rawToken);
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    await client_1.db.execute(`INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
     VALUES ($1,$2,$3,$4,$5)`, [(0, uuid_1.v4)(), user.id, tokenHash, expiresAt, nowIso]);
    await (0, audit_1.recordAuditLog)({
        userId: user.id,
        actorEmail: user.email,
        action: 'PASSWORD_RESET_REQUESTED',
        resourceType: 'auth',
        resourceId: user.id,
        ipAddress
    });
    return {
        message: 'Password reset token generated (Demo Mode — no SMTP server configured).',
        demoMode: true,
        demoResetToken: rawToken
    };
}
async function resetPasswordWithToken(input) {
    const tokenHash = hashToken(input.token.trim());
    const row = await client_1.db.queryOne('SELECT * FROM password_reset_tokens WHERE token_hash = $1', [tokenHash]);
    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
        throw new errors_1.AppError(400, 'Reset token is invalid or has expired.', 'INVALID_RESET_TOKEN');
    }
    const newHash = await bcryptjs_1.default.hash(input.newPassword, 10);
    const nowIso = new Date().toISOString();
    await client_1.db.transaction(async (tx) => {
        await tx.execute('UPDATE users SET password_hash = $1, updated_at = $2 WHERE id = $3', [
            newHash,
            nowIso,
            row.user_id
        ]);
        await tx.execute('UPDATE password_reset_tokens SET used_at = $1 WHERE id = $2', [nowIso, row.id]);
        await tx.execute('UPDATE refresh_tokens SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL', [nowIso, row.user_id]);
    });
    const user = await client_1.db.queryOne('SELECT * FROM users WHERE id = $1', [row.user_id]);
    if (user) {
        await (0, audit_1.recordAuditLog)({
            userId: user.id,
            actorEmail: user.email,
            action: 'PASSWORD_RESET_COMPLETED',
            resourceType: 'auth',
            resourceId: user.id,
            ipAddress: input.ipAddress
        });
    }
}
async function getUserProfile(userId) {
    const user = await client_1.db.queryOne('SELECT * FROM users WHERE id = $1', [userId]);
    if (!user)
        throw new errors_1.AppError(404, 'User not found.', 'USER_NOT_FOUND');
    return toSafeUser(user);
}
async function updateUserProfile(userId, input, ipAddress) {
    const user = await client_1.db.queryOne('SELECT * FROM users WHERE id = $1', [userId]);
    if (!user)
        throw new errors_1.AppError(404, 'User not found.', 'USER_NOT_FOUND');
    const nowIso = new Date().toISOString();
    const nextName = input.name?.trim() || user.name;
    const nextDept = input.department?.trim() || user.department;
    const nextTitle = input.jobTitle?.trim() || user.job_title;
    const nextRem = input.rememberPreference !== undefined ? (input.rememberPreference ? 1 : 0) : user.remember_preference;
    await client_1.db.execute('UPDATE users SET name = $1, department = $2, job_title = $3, remember_preference = $4, updated_at = $5 WHERE id = $6', [nextName, nextDept, nextTitle, nextRem, nowIso, userId]);
    await (0, audit_1.recordAuditLog)({
        userId,
        actorEmail: user.email,
        action: 'PROFILE_UPDATED',
        resourceType: 'user',
        resourceId: userId,
        ipAddress
    });
    const updated = await client_1.db.queryOne('SELECT * FROM users WHERE id = $1', [userId]);
    return toSafeUser(updated);
}
async function changeUserPassword(userId, currentPassword, newPassword, ipAddress) {
    const user = await client_1.db.queryOne('SELECT * FROM users WHERE id = $1', [userId]);
    if (!user)
        throw new errors_1.AppError(404, 'User not found.', 'USER_NOT_FOUND');
    const ok = await bcryptjs_1.default.compare(currentPassword, user.password_hash);
    if (!ok) {
        throw new errors_1.AppError(400, 'Current password is incorrect.', 'INVALID_PASSWORD');
    }
    const newHash = await bcryptjs_1.default.hash(newPassword, 10);
    const nowIso = new Date().toISOString();
    await client_1.db.execute('UPDATE users SET password_hash = $1, updated_at = $2 WHERE id = $3', [
        newHash,
        nowIso,
        userId
    ]);
    await (0, audit_1.recordAuditLog)({
        userId,
        actorEmail: user.email,
        action: 'PASSWORD_CHANGED',
        resourceType: 'user',
        resourceId: userId,
        ipAddress
    });
}
//# sourceMappingURL=auth.service.js.map