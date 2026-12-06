"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const cors_1 = __importDefault(require("cors"));
const express_1 = __importDefault(require("express"));
const helmet_1 = __importDefault(require("helmet"));
const env_1 = require("./config/env");
const client_1 = require("./database/client");
const error_middleware_1 = require("./middleware/error.middleware");
const rateLimit_middleware_1 = require("./middleware/rateLimit.middleware");
const auth_routes_1 = require("./routes/auth.routes");
const operations_routes_1 = require("./routes/operations.routes");
function createApp() {
    const app = (0, express_1.default)();
    app.use((0, helmet_1.default)({
        contentSecurityPolicy: false
    }));
    app.use((0, cors_1.default)({
        origin: env_1.env.frontendUrl,
        credentials: true
    }));
    app.use(express_1.default.json({ limit: '1mb' }));
    app.use((0, cookie_parser_1.default)());
    app.use('/api', rateLimit_middleware_1.apiRateLimiter);
    app.get('/api/health', async (_req, res) => {
        try {
            const dbHealth = await client_1.db.healthCheck();
            res.json({
                status: 'ok',
                service: 'project-sentinel-api',
                database: dbHealth.dialect,
                telemetryMode: env_1.env.gcpTelemetryEnabled ? 'gcp' : 'simulated',
                timestamp: new Date().toISOString()
            });
        }
        catch {
            res.status(503).json({ status: 'degraded', service: 'project-sentinel-api' });
        }
    });
    app.use('/api/auth', auth_routes_1.authRouter);
    app.use('/api', operations_routes_1.operationsRouter);
    // Serve built frontend in production Cloud Run single-container deployment
    const frontendDist = node_path_1.default.resolve(__dirname, '../../frontend/dist');
    if (node_fs_1.default.existsSync(frontendDist)) {
        app.use(express_1.default.static(frontendDist));
        app.get('*', (req, res, next) => {
            if (req.path.startsWith('/api'))
                return next();
            res.sendFile(node_path_1.default.join(frontendDist, 'index.html'));
        });
    }
    app.use(error_middleware_1.errorMiddleware);
    return app;
}
//# sourceMappingURL=app.js.map