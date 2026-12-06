import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { db } from './database/client';
import { errorMiddleware } from './middleware/error.middleware';
import { apiRateLimiter } from './middleware/rateLimit.middleware';
import { authRouter } from './routes/auth.routes';
import { operationsRouter } from './routes/operations.routes';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: false
    })
  );

  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', apiRateLimiter);

  app.get('/api/health', async (_req, res) => {
    try {
      const dbHealth = await db.healthCheck();
      res.json({
        status: 'ok',
        service: 'project-sentinel-api',
        database: dbHealth.dialect,
        telemetryMode: env.gcpTelemetryEnabled ? 'gcp' : 'simulated',
        timestamp: new Date().toISOString()
      });
    } catch {
      res.status(503).json({ status: 'degraded', service: 'project-sentinel-api' });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api', operationsRouter);

  // Serve built frontend in production Cloud Run single-container deployment
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(errorMiddleware);

  return app;
}
