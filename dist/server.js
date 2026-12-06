"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const app_1 = require("./app");
const env_1 = require("./config/env");
const client_1 = require("./database/client");
const migrate_1 = require("./database/migrate");
const seed_1 = require("./database/seed");
const telemetry_service_1 = require("./monitoring/telemetry.service");
const anomaly_service_1 = require("./ai/anomaly.service");
async function bootstrap() {
    await (0, migrate_1.runMigrations)();
    await (0, seed_1.seedDatabase)();
    const app = (0, app_1.createApp)();
    const server = app.listen(env_1.env.port, () => {
        console.log(`[project-sentinel] API listening on http://localhost:${env_1.env.port} (${client_1.db.dialect} | ${env_1.env.gcpTelemetryEnabled ? 'GCP Telemetry' : 'Simulated Telemetry'})`);
    });
    // Periodic live telemetry simulation ticker (every 20 seconds)
    const ticker = setInterval(async () => {
        try {
            await (0, telemetry_service_1.tickTelemetry)();
            await (0, anomaly_service_1.runStatisticalAnomalyScan)('sentinel-scheduler');
        }
        catch (err) {
            console.error('[sentinel-ticker] error:', err);
        }
    }, 20_000);
    const shutdown = async () => {
        clearInterval(ticker);
        server.close(async () => {
            await client_1.db.close();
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
//# sourceMappingURL=server.js.map