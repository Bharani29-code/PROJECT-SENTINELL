import { createApp } from './app';
import { env } from './config/env';
import { db } from './database/client';
import { runMigrations } from './database/migrate';
import { seedDatabase } from './database/seed';
import { tickTelemetry } from './monitoring/telemetry.service';
import { runStatisticalAnomalyScan } from './ai/anomaly.service';

async function bootstrap() {
  await runMigrations();
  await seedDatabase();

  const app = createApp();

  const server = app.listen(env.port, () => {
    console.log(
      `[project-sentinel] API listening on http://localhost:${env.port} (${db.dialect} | ${
        env.gcpTelemetryEnabled ? 'GCP Telemetry' : 'Simulated Telemetry'
      })`
    );
  });

  // Periodic live telemetry simulation ticker (every 20 seconds)
  const ticker = setInterval(async () => {
    try {
      await tickTelemetry();
      await runStatisticalAnomalyScan('sentinel-scheduler');
    } catch (err) {
      console.error('[sentinel-ticker] error:', err);
    }
  }, 20_000);

  const shutdown = async () => {
    clearInterval(ticker);
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[project-sentinel] Fatal startup error:', err);
  process.exit(1);
});
