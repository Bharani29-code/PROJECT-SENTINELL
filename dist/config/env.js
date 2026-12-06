"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.env = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_path_1 = __importDefault(require("node:path"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config({ path: node_path_1.default.resolve(process.cwd(), '.env') });
const isProd = process.env.NODE_ENV === 'production';
function resolveSecret(envKey, label) {
    const val = process.env[envKey]?.trim();
    if (val && val.length >= 16)
        return val;
    if (isProd) {
        throw new Error(`Missing or weak ${envKey} (${label}) in production environment.`);
    }
    return node_crypto_1.default.createHash('sha256').update(`sentinel-dev-${envKey}-${process.cwd()}`).digest('hex');
}
exports.env = {
    port: Number(process.env.PORT || 4000),
    nodeEnv: process.env.NODE_ENV || 'development',
    isProd,
    isTest: process.env.NODE_ENV === 'test',
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
    jwtAccessSecret: resolveSecret('JWT_ACCESS_SECRET', 'JWT access secret'),
    jwtRefreshSecret: resolveSecret('JWT_REFRESH_SECRET', 'JWT refresh secret'),
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    jwtRefreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 30),
    cookieSecure: process.env.COOKIE_SECURE === 'true' || isProd,
    databaseUrl: process.env.DATABASE_URL?.trim() || '',
    sqlitePath: process.env.SENTINEL_DB_PATH?.trim() ||
        node_path_1.default.resolve(process.cwd(), 'data', 'sentinel.db'),
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    gcpTelemetryEnabled: process.env.GCP_TELEMETRY_ENABLED === 'true',
    gcpProjectId: process.env.GCP_PROJECT_ID?.trim() || '',
    gcpRegion: process.env.GCP_REGION?.trim() || 'us-central1',
    gcpPubSubTopic: process.env.GCP_PUBSUB_TOPIC?.trim() || 'sentinel-events',
    gcpReportsBucket: process.env.GCP_REPORTS_BUCKET?.trim() || 'sentinel-incident-reports'
};
//# sourceMappingURL=env.js.map