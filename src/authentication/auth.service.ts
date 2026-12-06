import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env';
import { db } from '../database/client';
import { recordAuditLog } from '../utilities/audit';
import { AppError } from '../utilities/errors';

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: string;
  department: string;
  job_title: string;
  remember_preference: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  role: string;
  department: string;
  jobTitle: string;
  rememberPreference: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

function toSafeUser(row: UserRow): SafeUser {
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

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function signAccessToken(user: UserRow): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      type: 'access'
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn as jwt.SignOptions['expiresIn'] }
  );
}

async function issueRefreshToken(params: {
  userId: string;
  familyId?: string;
  rememberMe: boolean;
  userAgent?: string;
  ipAddress?: string;
}): Promise<{ id: string; rawToken: string; expiresAt: Date }> {
  const id = uuidv4();
  const rawToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashToken(rawToken);
  const days = params.rememberMe ? env.jwtRefreshExpiresDays : 1;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const nowIso = new Date().toISOString();

  await db.execute(
    `INSERT INTO refresh_tokens (
      id, user_id, token_hash, family_id, remember_me, expires_at, user_agent, ip_address, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      id,
      params.userId,
      tokenHash,
      params.familyId || uuidv4(),
      params.rememberMe ? 1 : 0,
      expiresAt.toISOString(),
      params.userAgent || 'unknown',
      params.ipAddress || 'unknown',
      nowIso
    ]
  );

  return { id, rawToken, expiresAt };
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
  department?: string;
  jobTitle?: string;
  rememberMe?: boolean;
  userAgent?: string;
  ipAddress?: string;
}): Promise<{ user: SafeUser; accessToken: string; refreshToken: string; rememberMe: boolean }> {
  const email = input.email.trim().toLowerCase();
  const existing = await db.queryOne<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
  if (existing) {
    throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
  }

  const nowIso = new Date().toISOString();
  const id = uuidv4();
  const passwordHash = await bcrypt.hash(input.password, 10);
  const rememberMe = input.rememberMe ?? true;

  await db.execute(
    `INSERT INTO users (
      id, email, name, password_hash, role, department, job_title, remember_preference, last_login_at, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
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
    ]
  );

  const user = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
  if (!user) throw new AppError(500, 'Failed to create user.');

  const accessToken = signAccessToken(user);
  const refresh = await issueRefreshToken({
    userId: user.id,
    rememberMe,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress
  });

  await recordAuditLog({
    userId: user.id,
    actorEmail: user.email,
    action: 'USER_REGISTERED',
    resourceType: 'user',
    resourceId: user.id,
    ipAddress: input.ipAddress
  });

  return { user: toSafeUser(user), accessToken, refreshToken: refresh.rawToken, rememberMe };
}

export async function loginUser(input: {
  email: string;
  password: string;
  rememberMe?: boolean;
  userAgent?: string;
  ipAddress?: string;
}): Promise<{ user: SafeUser; accessToken: string; refreshToken: string; rememberMe: boolean }> {
  const email = input.email.trim().toLowerCase();
  const user = await db.queryOne<UserRow>('SELECT * FROM users WHERE email = $1', [email]);
  if (!user) {
    throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const valid = await bcrypt.compare(input.password, user.password_hash);
  if (!valid) {
    await recordAuditLog({
      userId: user.id,
      actorEmail: email,
      action: 'LOGIN_FAILED',
      resourceType: 'auth',
      resourceId: user.id,
      ipAddress: input.ipAddress
    });
    throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const rememberMe = input.rememberMe ?? Boolean(user.remember_preference);
  const nowIso = new Date().toISOString();
  await db.execute(
    'UPDATE users SET last_login_at = $1, remember_preference = $2, updated_at = $3 WHERE id = $4',
    [nowIso, rememberMe ? 1 : 0, nowIso, user.id]
  );
  user.last_login_at = nowIso;
  user.remember_preference = rememberMe ? 1 : 0;

  const accessToken = signAccessToken(user);
  const refresh = await issueRefreshToken({
    userId: user.id,
    rememberMe,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress
  });

  await recordAuditLog({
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

export async function rotateRefreshToken(input: {
  rawToken: string;
  userAgent?: string;
  ipAddress?: string;
}): Promise<{ user: SafeUser; accessToken: string; refreshToken: string; rememberMe: boolean }> {
  const tokenHash = hashToken(input.rawToken);
  const record = await db.queryOne<{
    id: string;
    user_id: string;
    family_id: string;
    remember_me: number;
    expires_at: string;
    revoked_at: string | null;
  }>('SELECT * FROM refresh_tokens WHERE token_hash = $1', [tokenHash]);

  if (!record) {
    throw new AppError(401, 'Invalid refresh session. Please sign in again.', 'INVALID_REFRESH');
  }

  // Reuse detection: if token was already revoked, revoke entire family
  if (record.revoked_at) {
    await db.execute(
      'UPDATE refresh_tokens SET revoked_at = $1 WHERE family_id = $2 AND revoked_at IS NULL',
      [new Date().toISOString(), record.family_id]
    );
    throw new AppError(401, 'Session token reuse detected. Please sign in again.', 'TOKEN_REUSE_DETECTED');
  }

  if (new Date(record.expires_at).getTime() <= Date.now()) {
    await db.execute('UPDATE refresh_tokens SET revoked_at = $1 WHERE id = $2', [
      new Date().toISOString(),
      record.id
    ]);
    throw new AppError(401, 'Refresh session expired. Please sign in again.', 'REFRESH_EXPIRED');
  }

  const user = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = $1', [record.user_id]);
  if (!user) {
    throw new AppError(401, 'User account not found.', 'USER_NOT_FOUND');
  }

  const rememberMe = Boolean(record.remember_me);
  const nextRefresh = await issueRefreshToken({
    userId: user.id,
    familyId: record.family_id,
    rememberMe,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress
  });

  await db.execute(
    'UPDATE refresh_tokens SET revoked_at = $1, replaced_by = $2 WHERE id = $3',
    [new Date().toISOString(), nextRefresh.id, record.id]
  );

  return {
    user: toSafeUser(user),
    accessToken: signAccessToken(user),
    refreshToken: nextRefresh.rawToken,
    rememberMe
  };
}

export async function logoutSession(rawRefreshToken: string | undefined, userId?: string, email?: string, ipAddress?: string): Promise<void> {
  if (rawRefreshToken) {
    const tokenHash = hashToken(rawRefreshToken);
    const existing = await db.queryOne<{ family_id: string; user_id: string }>(
      'SELECT family_id, user_id FROM refresh_tokens WHERE token_hash = $1',
      [tokenHash]
    );
    if (existing) {
      await db.execute(
        'UPDATE refresh_tokens SET revoked_at = $1 WHERE family_id = $2 AND revoked_at IS NULL',
        [new Date().toISOString(), existing.family_id]
      );
    }
  }
  if (email) {
    await recordAuditLog({
      userId: userId ?? null,
      actorEmail: email,
      action: 'USER_LOGOUT',
      resourceType: 'auth',
      resourceId: userId ?? null,
      ipAddress
    });
  }
}

export async function requestPasswordReset(emailRaw: string, ipAddress?: string): Promise<{
  message: string;
  demoMode: boolean;
  demoResetToken?: string;
}> {
  const email = emailRaw.trim().toLowerCase();
  const user = await db.queryOne<UserRow>('SELECT * FROM users WHERE email = $1', [email]);

  if (!user) {
    return {
      message: 'If an account matches that email, password reset instructions have been generated.',
      demoMode: true
    };
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashToken(rawToken);
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  await db.execute(
    `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
     VALUES ($1,$2,$3,$4,$5)`,
    [uuidv4(), user.id, tokenHash, expiresAt, nowIso]
  );

  await recordAuditLog({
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

export async function resetPasswordWithToken(input: {
  token: string;
  newPassword: string;
  ipAddress?: string;
}): Promise<void> {
  const tokenHash = hashToken(input.token.trim());
  const row = await db.queryOne<{
    id: string;
    user_id: string;
    expires_at: string;
    used_at: string | null;
  }>('SELECT * FROM password_reset_tokens WHERE token_hash = $1', [tokenHash]);

  if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
    throw new AppError(400, 'Reset token is invalid or has expired.', 'INVALID_RESET_TOKEN');
  }

  const newHash = await bcrypt.hash(input.newPassword, 10);
  const nowIso = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx.execute('UPDATE users SET password_hash = $1, updated_at = $2 WHERE id = $3', [
      newHash,
      nowIso,
      row.user_id
    ]);
    await tx.execute('UPDATE password_reset_tokens SET used_at = $1 WHERE id = $2', [nowIso, row.id]);
    await tx.execute(
      'UPDATE refresh_tokens SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL',
      [nowIso, row.user_id]
    );
  });

  const user = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = $1', [row.user_id]);
  if (user) {
    await recordAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: 'PASSWORD_RESET_COMPLETED',
      resourceType: 'auth',
      resourceId: user.id,
      ipAddress: input.ipAddress
    });
  }
}

export async function getUserProfile(userId: string): Promise<SafeUser> {
  const user = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = $1', [userId]);
  if (!user) throw new AppError(404, 'User not found.', 'USER_NOT_FOUND');
  return toSafeUser(user);
}

export async function updateUserProfile(
  userId: string,
  input: { name?: string; department?: string; jobTitle?: string; rememberPreference?: boolean },
  ipAddress?: string
): Promise<SafeUser> {
  const user = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = $1', [userId]);
  if (!user) throw new AppError(404, 'User not found.', 'USER_NOT_FOUND');

  const nowIso = new Date().toISOString();
  const nextName = input.name?.trim() || user.name;
  const nextDept = input.department?.trim() || user.department;
  const nextTitle = input.jobTitle?.trim() || user.job_title;
  const nextRem =
    input.rememberPreference !== undefined ? (input.rememberPreference ? 1 : 0) : user.remember_preference;

  await db.execute(
    'UPDATE users SET name = $1, department = $2, job_title = $3, remember_preference = $4, updated_at = $5 WHERE id = $6',
    [nextName, nextDept, nextTitle, nextRem, nowIso, userId]
  );

  await recordAuditLog({
    userId,
    actorEmail: user.email,
    action: 'PROFILE_UPDATED',
    resourceType: 'user',
    resourceId: userId,
    ipAddress
  });

  const updated = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = $1', [userId]);
  return toSafeUser(updated!);
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  ipAddress?: string
): Promise<void> {
  const user = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = $1', [userId]);
  if (!user) throw new AppError(404, 'User not found.', 'USER_NOT_FOUND');

  const ok = await bcrypt.compare(currentPassword, user.password_hash);
  if (!ok) {
    throw new AppError(400, 'Current password is incorrect.', 'INVALID_PASSWORD');
  }

  const newHash = await bcrypt.hash(newPassword, 10);
  const nowIso = new Date().toISOString();
  await db.execute('UPDATE users SET password_hash = $1, updated_at = $2 WHERE id = $3', [
    newHash,
    nowIso,
    userId
  ]);

  await recordAuditLog({
    userId,
    actorEmail: user.email,
    action: 'PASSWORD_CHANGED',
    resourceType: 'user',
    resourceId: userId,
    ipAddress
  });
}
