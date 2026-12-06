import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { Pool, type PoolClient } from 'pg';
import { env } from '../config/env';

export type DbDialect = 'postgres' | 'sqlite';

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
  execRaw(sql: string): Promise<void>;
}

/**
 * Converts PostgreSQL-style numbered placeholders ($1, $2, ...) into SQLite `?`
 * placeholders while expanding parameters in order of occurrence.
 */
function adaptPgToSqlite(sql: string, params: unknown[] = []): { sql: string; params: SQLInputValue[] } {
  const expanded: SQLInputValue[] = [];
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
      while (j < sql.length && /\d/.test(sql[j])) j++;
      const idx = Number(sql.slice(i + 1, j)) - 1;
      const val = params[idx];
      expanded.push((val === undefined ? null : val) as SQLInputValue);
      out += '?';
      i = j - 1;
      continue;
    }
    out += ch;
  }

  return { sql: out, params: expanded };
}

class PostgresExecutor implements DbExecutor {
  constructor(private readonly client: Pool | PoolClient) {}

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.client.query(sql, params);
    return res.rows as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
    const res = await this.client.query(sql, params);
    return { rowCount: res.rowCount ?? 0 };
  }

  async execRaw(sql: string): Promise<void> {
    await this.client.query(sql);
  }
}

class SqliteExecutor implements DbExecutor {
  constructor(private readonly db: DatabaseSync) {}

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const adapted = adaptPgToSqlite(sql, params);
    const stmt = this.db.prepare(adapted.sql);
    return stmt.all(...adapted.params) as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const adapted = adaptPgToSqlite(sql, params);
    const stmt = this.db.prepare(adapted.sql);
    const row = stmt.get(...adapted.params) as T | undefined;
    return row ?? null;
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
    const adapted = adaptPgToSqlite(sql, params);
    const stmt = this.db.prepare(adapted.sql);
    const info = stmt.run(...adapted.params);
    return { rowCount: Number(info.changes ?? 0) };
  }

  async execRaw(sql: string): Promise<void> {
    this.db.exec(sql);
  }
}

class SentinelDatabase implements DbExecutor {
  private pgPool: Pool | null = null;
  private sqliteDb: DatabaseSync | null = null;
  public readonly dialect: DbDialect;

  constructor() {
    if (env.databaseUrl) {
      this.dialect = 'postgres';
      this.pgPool = new Pool({
        connectionString: env.databaseUrl,
        ssl: env.isProd && !env.databaseUrl.includes('127.0.0.1') && !env.databaseUrl.includes('localhost')
          ? { rejectUnauthorized: false }
          : undefined
      });
    } else {
      this.dialect = 'sqlite';
      if (env.sqlitePath !== ':memory:') {
        fs.mkdirSync(path.dirname(env.sqlitePath), { recursive: true });
      }
      this.sqliteDb = new DatabaseSync(env.sqlitePath);
      this.sqliteDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    }
  }

  private getExecutor(): DbExecutor {
    if (this.pgPool) return new PostgresExecutor(this.pgPool);
    if (this.sqliteDb) return new SqliteExecutor(this.sqliteDb);
    throw new Error('Database not initialized');
  }

  query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.getExecutor().query<T>(sql, params);
  }

  queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    return this.getExecutor().queryOne<T>(sql, params);
  }

  execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
    return this.getExecutor().execute(sql, params);
  }

  execRaw(sql: string): Promise<void> {
    return this.getExecutor().execRaw(sql);
  }

  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    if (this.pgPool) {
      const client = await this.pgPool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(new PostgresExecutor(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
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
      } catch (err) {
        this.sqliteDb.exec('ROLLBACK');
        throw err;
      }
    }
    throw new Error('Database not initialized');
  }

  async healthCheck(): Promise<{ ok: boolean; dialect: DbDialect }> {
    await this.queryOne('SELECT 1 AS ok');
    return { ok: true, dialect: this.dialect };
  }

  async close(): Promise<void> {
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

export const db = new SentinelDatabase();
