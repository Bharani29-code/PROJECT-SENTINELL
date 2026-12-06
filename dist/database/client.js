"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.db = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_sqlite_1 = require("node:sqlite");
const pg_1 = require("pg");
const env_1 = require("../config/env");
/**
 * Converts PostgreSQL-style numbered placeholders ($1, $2, ...) into SQLite `?`
 * placeholders while expanding parameters in order of occurrence.
 */
function adaptPgToSqlite(sql, params = []) {
    const expanded = [];
    let inSingle = false;
    let inDouble = false;
    let out = '';
    for (let i = 0; i < sql.length; i++) {
        const ch = sql[i];
        if (ch === "'" && !inDouble) {
            inSingle = !inSingle;
            out += ch;
            continue;
        }
        if (ch === '"' && !inSingle) {
            inDouble = !inDouble;
            out += ch;
            continue;
        }
        if (!inSingle && !inDouble && ch === '$' && /\d/.test(sql[i + 1] || '')) {
            let j = i + 1;
            while (j < sql.length && /\d/.test(sql[j]))
                j++;
            const idx = Number(sql.slice(i + 1, j)) - 1;
            const val = params[idx];
            expanded.push((val === undefined ? null : val));
            out += '?';
            i = j - 1;
            continue;
        }
        out += ch;
    }
    return { sql: out, params: expanded };
}
class PostgresExecutor {
    client;
    constructor(client) {
        this.client = client;
    }
    async query(sql, params = []) {
        const res = await this.client.query(sql, params);
        return res.rows;
    }
    async queryOne(sql, params = []) {
        const rows = await this.query(sql, params);
        return rows[0] ?? null;
    }
    async execute(sql, params = []) {
        const res = await this.client.query(sql, params);
        return { rowCount: res.rowCount ?? 0 };
    }
    async execRaw(sql) {
        await this.client.query(sql);
    }
}
class SqliteExecutor {
    db;
    constructor(db) {
        this.db = db;
    }
    async query(sql, params = []) {
        const adapted = adaptPgToSqlite(sql, params);
        const stmt = this.db.prepare(adapted.sql);
        return stmt.all(...adapted.params);
    }
    async queryOne(sql, params = []) {
        const adapted = adaptPgToSqlite(sql, params);
        const stmt = this.db.prepare(adapted.sql);
        const row = stmt.get(...adapted.params);
        return row ?? null;
    }
    async execute(sql, params = []) {
        const adapted = adaptPgToSqlite(sql, params);
        const stmt = this.db.prepare(adapted.sql);
        const info = stmt.run(...adapted.params);
        return { rowCount: Number(info.changes ?? 0) };
    }
    async execRaw(sql) {
        this.db.exec(sql);
    }
}
class SentinelDatabase {
    pgPool = null;
    sqliteDb = null;
    dialect;
    constructor() {
        if (env_1.env.databaseUrl) {
            this.dialect = 'postgres';
            this.pgPool = new pg_1.Pool({
                connectionString: env_1.env.databaseUrl,
                ssl: env_1.env.isProd && !env_1.env.databaseUrl.includes('127.0.0.1') && !env_1.env.databaseUrl.includes('localhost')
                    ? { rejectUnauthorized: false }
                    : undefined
            });
        }
        else {
            this.dialect = 'sqlite';
            if (env_1.env.sqlitePath !== ':memory:') {
                node_fs_1.default.mkdirSync(node_path_1.default.dirname(env_1.env.sqlitePath), { recursive: true });
            }
            this.sqliteDb = new node_sqlite_1.DatabaseSync(env_1.env.sqlitePath);
            this.sqliteDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
        }
    }
    getExecutor() {
        if (this.pgPool)
            return new PostgresExecutor(this.pgPool);
        if (this.sqliteDb)
            return new SqliteExecutor(this.sqliteDb);
        throw new Error('Database not initialized');
    }
    query(sql, params = []) {
        return this.getExecutor().query(sql, params);
    }
    queryOne(sql, params = []) {
        return this.getExecutor().queryOne(sql, params);
    }
    execute(sql, params = []) {
        return this.getExecutor().execute(sql, params);
    }
    execRaw(sql) {
        return this.getExecutor().execRaw(sql);
    }
    async transaction(fn) {
        if (this.pgPool) {
            const client = await this.pgPool.connect();
            try {
                await client.query('BEGIN');
                const result = await fn(new PostgresExecutor(client));
                await client.query('COMMIT');
                return result;
            }
            catch (err) {
                await client.query('ROLLBACK');
                throw err;
            }
            finally {
                client.release();
            }
        }
        if (this.sqliteDb) {
            const exec = new SqliteExecutor(this.sqliteDb);
            this.sqliteDb.exec('BEGIN');
            try {
                const result = await fn(exec);
                this.sqliteDb.exec('COMMIT');
                return result;
            }
            catch (err) {
                this.sqliteDb.exec('ROLLBACK');
                throw err;
            }
        }
        throw new Error('Database not initialized');
    }
    async healthCheck() {
        await this.queryOne('SELECT 1 AS ok');
        return { ok: true, dialect: this.dialect };
    }
    async close() {
        if (this.pgPool) {
            await this.pgPool.end();
            this.pgPool = null;
        }
        if (this.sqliteDb) {
            this.sqliteDb.close();
            this.sqliteDb = null;
        }
    }
}
exports.db = new SentinelDatabase();
//# sourceMappingURL=client.js.map