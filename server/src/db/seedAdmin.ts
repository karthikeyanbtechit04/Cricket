import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { hashPassword } from '../auth/password.js';
import { loadConfig, type AppConfig } from '../config.js';
import { createPool } from './pool.js';

export interface SeedAdminResult {
  seeded: boolean;
  reason?: string;
  email?: string;
}

export async function seedAdminFromConfig(
  pool: Pool,
  config: Pick<AppConfig, 'adminEmail' | 'adminPassword' | 'adminName'>
): Promise<SeedAdminResult> {
  if (!config.adminEmail || !config.adminPassword) {
    return {
      seeded: false,
      reason: 'ADMIN_EMAIL or ADMIN_PASSWORD not set; skipping admin seed.',
    };
  }

  const email = config.adminEmail.toLowerCase().trim();
  const passwordHash = await hashPassword(config.adminPassword);

  const [existing] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM users WHERE email = ? LIMIT 1',
    [email]
  );

  if (existing.length > 0) {
    await pool.query(
      'UPDATE users SET role = ?, name = ?, password_hash = ? WHERE id = ?',
      ['admin', config.adminName, passwordHash, existing[0].id]
    );
  } else {
    await pool.query(
      'INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, ?)',
      [email, passwordHash, config.adminName, 'admin']
    );
  }

  return { seeded: true, email };
}

const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  (async () => {
    const config = loadConfig();
    const pool = createPool(config);
    try {
      const result = await seedAdminFromConfig(pool, config);
      if (result.seeded) {
        console.log(`Admin account ensured for ${result.email}`);
      } else {
        console.log(result.reason);
      }
    } finally {
      await pool.end();
    }
  })().catch((err) => {
    console.error('Admin seed failed:', err);
    process.exit(1);
  });
}
