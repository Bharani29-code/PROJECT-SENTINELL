"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAuth = requireAuth;
exports.requireRole = requireRole;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const env_1 = require("../config/env");
const errors_1 = require("../utilities/errors");
function requireAuth(req, _res, next) {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
        return next(new errors_1.AppError(401, 'Authentication required.', 'UNAUTHORIZED'));
    }
    const token = header.slice('Bearer '.length).trim();
    try {
        const payload = jsonwebtoken_1.default.verify(token, env_1.env.jwtAccessSecret);
        if (payload.type !== 'access') {
            return next(new errors_1.AppError(401, 'Invalid token type.', 'INVALID_TOKEN'));
        }
        req.user = {
            id: payload.sub,
            email: payload.email,
            name: payload.name,
            role: payload.role
        };
        next();
    }
    catch {
        next(new errors_1.AppError(401, 'Access token expired or invalid.', 'TOKEN_EXPIRED'));
    }
}
function requireRole(...roles) {
    return (req, _res, next) => {
        if (!req.user) {
            return next(new errors_1.AppError(401, 'Authentication required.', 'UNAUTHORIZED'));
        }
        if (!roles.includes(req.user.role)) {
            return next(new errors_1.AppError(403, 'Insufficient permissions for this operation.', 'FORBIDDEN'));
        }
        next();
    };
}
//# sourceMappingURL=auth.middleware.js.map