import { Router } from 'express';
import * as authController from '../authentication/auth.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { authRateLimiter } from '../middleware/rateLimit.middleware';

export const authRouter = Router();

authRouter.post('/register', authRateLimiter, authController.register);
authRouter.post('/login', authRateLimiter, authController.login);
authRouter.post('/refresh', authController.refresh);
authRouter.post('/logout', authController.logout);
authRouter.post('/forgot-password', authRateLimiter, authController.forgotPassword);
authRouter.post('/reset-password', authRateLimiter, authController.resetPassword);

authRouter.get('/me', requireAuth, authController.me);
authRouter.patch('/profile', requireAuth, authController.updateProfile);
authRouter.post('/change-password', requireAuth, authController.changePassword);
