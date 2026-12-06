"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runMigrations = runMigrations;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const client_1 = require("./client");
async function runMigrations() {
    const migrationsDir = node_path_1.default.resolve(__dirname, 'migrations');
    const files = node_fs_1.default
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith('.sql'))
        .sort();
    await client_1.db.execRaw(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
    for (const file of files) {
        const existing = await client_1.db.queryOne('SELECT id FROM schema_migrations WHERE id = $1', [file]);
        if (existing)
            continue;
        const sql = node_fs_1.default.readFileSync(node_path_1.default.join(migrationsDir, file), 'utf8');
        await client_1.db.execRaw(sql);
        await client_1.db.execute('INSERT INTO schema_migrations (id, applied_at) VALUES ($1, $2)', [file, new Date().toISOString()]);
    }
}
if (require.main === module) {
    runMigrations()
        .then(async () => {
        console.log(`[sentinel-db] Migrations applied successfully (${client_1.db.dialect}).`);
        await client_1.db.close();
        process.exit(0);
    })
        .catch(async (err) => {
        console.error('[sentinel-db] Migration failed:', err);
        await client_1.db.close();
        process.exit(1);
    });
}
//# sourceMappingURL=migrate.js.map