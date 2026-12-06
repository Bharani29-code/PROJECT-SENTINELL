import fs from 'node:fs';
import path from 'node:path';
import { db } from './client';

export async function runMigrations(): Promise<void> {
  const migrationsDir = path.resolve(__dirname, 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  await db.execRaw(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  for (const file of files) {
    const existing = await db.queryOne<{ id: string }>(
      'SELECT id FROM schema_migrations WHERE id = $1',
      [file]
    );
    if (existing) continue;

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await db.execRaw(sql);
    await db.execute(
      'INSERT INTO schema_migrations (id, applied_at) VALUES ($1, $2)',
      [file, new Date().toISOString()]
    );
  }
}

if (require.main === module) {
  runMigrations()
    .then(async () => {
      console.log(`[sentinel-db] Migrations applied successfully (${db.dialect}).`);
      await db.close();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[sentinel-db] Migration failed:', err);
      await db.close();
      process.exit(1);
    });
}
