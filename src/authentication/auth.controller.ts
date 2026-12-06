import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import * as authService from './auth.service';
import { AppError } from '../utilities/errors';

const REFRESH_COOKIE_NAME = 'sentinel_refresh';

function setRefreshCookie(res: Response, token: string, rememberMe: boolean): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    path: '/api/auth',
    ...(rememberMe ? { maxAge: env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000 } : {})
  });
}

const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().email('Please provide a valid email address.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .regex(/[A-Z]/, 'Password must include an uppercase letter.')
    .regex(/[0-9]/, 'Password must include a number.'),
  department: z.string().max(80).optional(),
  jobTitle: z.string().max(80).optional(),
  rememberMe: z.boolean().optional()
});

const loginSchema = z.object({
  email: z.string().email('Please provide a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
  rememberMe: z.boolean().optional()
});

const forgotSchema = z.object({
  email: z.string().email('Please provide a valid email address.')
});

const resetSchema = z.object({
  token: z.string().min(12, 'Valid reset token is required.'),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .regex(/[A-Z]/, 'Password must include an uppercase letter.')
    .regex(/[0-9]/, 'Password must include a number.')
});

const updateProfileSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  department: z.string().min(2).max(80).optional(),
  jobTitle: z.string().min(2).max(80).optional(),
  rememberPreference: z.boolean().optional()
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters.')
    .regex(/[A-Z]/, 'Password must include an uppercase letter.')
    .regex(/[0-9]/, 'Password must include a number.')
});

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = registerSchema.parse(req.body);
    const result = await authService.registerUser({
      ...data,
      userAgent: req.get('user-agent'),
      ipAddress: req.ip
    });
    setRefreshCookie(res, result.refreshToken, result.rememberMe);
    res.status(201).json({
      user: result.user,
      accessToken: result.accessToken,
      rememberMe: result.rememberMe
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = loginSchema.parse(req.body);
    const result = await authService.loginUser({
      ...data,
      userAgent: req.get('user-agent'),
      ipAddress: req.ip
    });
    setRefreshCookie(res, result.refreshToken, result.rememberMe);
    res.json({
      user: result.user,
      accessToken: result.accessToken,
      rememberMe: result.rememberMe
    });
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    if (!rawToken) {
      throw new AppError(401, 'No refresh session cookie present.', 'NO_REFRESH_COOKIE');
    }
    const result = await authService.rotateRefreshToken({
      rawToken,
      userAgent: req.get('user-agent'),
      ipAddress: req.ip
    });
    setRefreshCookie(res, result.refreshToken, result.rememberMe);
    res.json({
      user: result.user,
      accessToken: result.accessToken,
      rememberMe: result.rememberMe
    });
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await authService.logoutSession(rawToken, req.user?.id, req.user?.email, req.ip);
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
    res.json({ message: 'Logged out securely.' });
  } catch (err) {
    next(err);
  }
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = forgotSchema.parse(req.body);
    const result = await authService.requestPasswordReset(data.email, req.ip);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = resetSchema.parse(req.body);
    await authService.resetPasswordWithToken({ ...data, ipAddress: req.ip });
    res.json({ message: 'Password has been reset successfully. Please sign in.' });
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Authentication required.');
    const user = await authService.getUserProfile(req.user.id);
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Authentication required.');
    const data = updateProfileSchema.parse(req.body);
    const user = await authService.updateUserProfile(req.user.id, data, req.ip);
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Authentication required.');
    const data = changePasswordSchema.parse(req.body);
    await authService.changeUserPassword(req.user.id, data.currentPassword, data.newPassword, req.ip);
    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
}
