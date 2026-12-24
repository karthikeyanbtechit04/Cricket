import http from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { runMigrations } from './db/migrate.js';
import { createPool, ensureDatabaseExists } from './db/pool.js';
import { seedAdminFromConfig } from './db/seedAdmin.js';

async function main(): Promise<void> {
  const config = loadConfig();

  if (!config.databaseUrl && config.nodeEnv !== 'production') {
    await ensureDatabaseExists(config, config.dbName);
  }

  const pool = createPool(config);

  const applied = await runMigrations(pool);
  if (applied.length > 0) {
    console.log(`[db] Applied migrations: ${applied.join(', ')}`);
  }

  const seedResult = await seedAdminFromConfig(pool, config);
  if (seedResult.seeded) {
    console.log(`[auth] Admin ensured: ${seedResult.email}`);
  } else {
    console.log(`[auth] ${seedResult.reason}`);
  }

  const app = createApp({ pool, config });
  const server = http.createServer(app);

  server.listen(config.port, config.host, () => {
    console.log(`[server] Krikbuzz Live listening on http://${config.host}:${config.port}`);
  });

  const shutdown = async () => {
    console.log('[server] Shutting down...');
    server.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
