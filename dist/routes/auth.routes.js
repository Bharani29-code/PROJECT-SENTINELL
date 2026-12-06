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
exports.authRouter = void 0;
const express_1 = require("express");
const authController = __importStar(require("../authentication/auth.controller"));
const auth_middleware_1 = require("../middleware/auth.middleware");
const rateLimit_middleware_1 = require("../middleware/rateLimit.middleware");
exports.authRouter = (0, express_1.Router)();
exports.authRouter.post('/register', rateLimit_middleware_1.authRateLimiter, authController.register);
exports.authRouter.post('/login', rateLimit_middleware_1.authRateLimiter, authController.login);
exports.authRouter.post('/refresh', authController.refresh);
exports.authRouter.post('/logout', authController.logout);
exports.authRouter.post('/forgot-password', rateLimit_middleware_1.authRateLimiter, authController.forgotPassword);
exports.authRouter.post('/reset-password', rateLimit_middleware_1.authRateLimiter, authController.resetPassword);
exports.authRouter.get('/me', auth_middleware_1.requireAuth, authController.me);
exports.authRouter.patch('/profile', auth_middleware_1.requireAuth, authController.updateProfile);
exports.authRouter.post('/change-password', auth_middleware_1.requireAuth, authController.changePassword);
//# sourceMappingURL=auth.routes.js.map