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
exports.register = register;
exports.login = login;
exports.refresh = refresh;
exports.logout = logout;
exports.forgotPassword = forgotPassword;
exports.resetPassword = resetPassword;
exports.me = me;
exports.updateProfile = updateProfile;
exports.changePassword = changePassword;
const zod_1 = require("zod");
const env_1 = require("../config/env");
const authService = __importStar(require("./auth.service"));
const errors_1 = require("../utilities/errors");
const REFRESH_COOKIE_NAME = 'sentinel_refresh';
function setRefreshCookie(res, token, rememberMe) {
    res.cookie(REFRESH_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env_1.env.cookieSecure,
        path: '/api/auth',
        ...(rememberMe ? { maxAge: env_1.env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000 } : {})
    });
}
const registerSchema = zod_1.z.object({
    name: zod_1.z.string().min(2, 'Name must be at least 2 characters.').max(80),
    email: zod_1.z.string().email('Please provide a valid email address.'),
    password: zod_1.z
        .string()
        .min(8, 'Password must be at least 8 characters.')
        .regex(/[A-Z]/, 'Password must include an uppercase letter.')
        .regex(/[0-9]/, 'Password must include a number.'),
    department: zod_1.z.string().max(80).optional(),
    jobTitle: zod_1.z.string().max(80).optional(),
    rememberMe: zod_1.z.boolean().optional()
});
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().email('Please provide a valid email address.'),
    password: zod_1.z.string().min(1, 'Password is required.'),
    rememberMe: zod_1.z.boolean().optional()
});
const forgotSchema = zod_1.z.object({
    email: zod_1.z.string().email('Please provide a valid email address.')
});
const resetSchema = zod_1.z.object({
    token: zod_1.z.string().min(12, 'Valid reset token is required.'),
    newPassword: zod_1.z
        .string()
        .min(8, 'Password must be at least 8 characters.')
        .regex(/[A-Z]/, 'Password must include an uppercase letter.')
        .regex(/[0-9]/, 'Password must include a number.')
});
const updateProfileSchema = zod_1.z.object({
    name: zod_1.z.string().min(2).max(80).optional(),
    department: zod_1.z.string().min(2).max(80).optional(),
    jobTitle: zod_1.z.string().min(2).max(80).optional(),
    rememberPreference: zod_1.z.boolean().optional()
});
const changePasswordSchema = zod_1.z.object({
    currentPassword: zod_1.z.string().min(1, 'Current password is required.'),
    newPassword: zod_1.z
        .string()
        .min(8, 'New password must be at least 8 characters.')
        .regex(/[A-Z]/, 'Password must include an uppercase letter.')
        .regex(/[0-9]/, 'Password must include a number.')
});
async function register(req, res, next) {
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
    }
    catch (err) {
        next(err);
    }
}
async function login(req, res, next) {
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
    }
    catch (err) {
        next(err);
    }
}
async function refresh(req, res, next) {
    try {
        const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
        if (!rawToken) {
            throw new errors_1.AppError(401, 'No refresh session cookie present.', 'NO_REFRESH_COOKIE');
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
    }
    catch (err) {
        res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
        next(err);
    }
}
async function logout(req, res, next) {
    try {
        const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
        await authService.logoutSession(rawToken, req.user?.id, req.user?.email, req.ip);
        res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
        res.json({ message: 'Logged out securely.' });
    }
    catch (err) {
        next(err);
    }
}
async function forgotPassword(req, res, next) {
    try {
        const data = forgotSchema.parse(req.body);
        const result = await authService.requestPasswordReset(data.email, req.ip);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
}
async function resetPassword(req, res, next) {
    try {
        const data = resetSchema.parse(req.body);
        await authService.resetPasswordWithToken({ ...data, ipAddress: req.ip });
        res.json({ message: 'Password has been reset successfully. Please sign in.' });
    }
    catch (err) {
        next(err);
    }
}
async function me(req, res, next) {
    try {
        if (!req.user)
            throw new errors_1.AppError(401, 'Authentication required.');
        const user = await authService.getUserProfile(req.user.id);
        res.json({ user });
    }
    catch (err) {
        next(err);
    }
}
async function updateProfile(req, res, next) {
    try {
        if (!req.user)
            throw new errors_1.AppError(401, 'Authentication required.');
        const data = updateProfileSchema.parse(req.body);
        const user = await authService.updateUserProfile(req.user.id, data, req.ip);
        res.json({ user });
    }
    catch (err) {
        next(err);
    }
}
async function changePassword(req, res, next) {
    try {
        if (!req.user)
            throw new errors_1.AppError(401, 'Authentication required.');
        const data = changePasswordSchema.parse(req.body);
        await authService.changeUserPassword(req.user.id, data.currentPassword, data.newPassword, req.ip);
        res.json({ message: 'Password updated successfully.' });
    }
    catch (err) {
        next(err);
    }
}
//# sourceMappingURL=auth.controller.js.map