import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { loadConfig, REPO_ROOT } from '../config.js';
import { createPool, ensureDatabaseExists } from './pool.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'sql', 'migrations');

export async function runMigrations(pool: Pool): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (filename)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const files = (await fs.readdir(MIGRATIONS_DIR))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const [appliedRows] = await pool.query<RowDataPacket[]>(
    'SELECT filename FROM schema_migrations'
  );
  const applied = new Set(appliedRows.map((row) => String(row.filename)));

  const executed: string[] = [];
  for (const filename of files) {
    if (applied.has(filename)) continue;
    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, filename), 'utf8');
    const conn = await pool.getConnection();
    try {
      // Split SQL statements cleanly (skip empty/comment-only chunks)
      const statements = sql
        .split(/;\s*(?:\r?\n|$)/)
        .map((s) => s.trim())
        .filter((s) => {
          const withoutComments = s
            .split(/\r?\n/)
            .filter((line) => !line.trim().startsWith('--'))
            .join('\n')
            .trim();
          return withoutComments.length > 0;
        });

      for (const stmt of statements) {
        await conn.query(stmt);
      }

      await conn.query('INSERT INTO schema_migrations (filename) VALUES (?)', [filename]);
      executed.push(filename);
    } finally {
      conn.release();
    }
  }

  return executed;
}

const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  (async () => {
    const config = loadConfig();
    if (!config.databaseUrl) {
      await ensureDatabaseExists(config, config.dbName);
    }
    const pool = createPool(config);
    try {
      const executed = await runMigrations(pool);
      console.log(
        executed.length > 0
          ? `Applied migrations: ${executed.join(', ')}`
          : 'No pending migrations.'
      );
    } finally {
      await pool.end();
    }
  })().catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}
