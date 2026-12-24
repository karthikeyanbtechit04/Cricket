import mysql, { type Pool, type PoolOptions } from 'mysql2/promise';
import type { AppConfig } from '../config.js';

export interface DbConnectionOverrides {
  database?: string;
  multipleStatements?: boolean;
}

export function createPool(config: AppConfig, overrides: DbConnectionOverrides = {}): Pool {
  const targetHost = config.databaseUrl
    ? new URL(config.databaseUrl).hostname
    : config.dbHost;
  const isLocalHost =
    targetHost === '127.0.0.1' ||
    targetHost === 'localhost' ||
    targetHost === '::1';

  const baseOptions: PoolOptions = {
    waitForConnections: true,
    connectionLimit: config.dbConnectionLimit,
    queueLimit: 0,
    timezone: 'Z',
    charset: 'utf8mb4',
    multipleStatements: overrides.multipleStatements ?? false,
    // MySQL 8 uses caching_sha2_password by default; allow RSA key retrieval on local non-TLS connections
    ...(!config.dbSsl && isLocalHost
      ? ({ allowPublicKeyRetrieval: true } as Partial<PoolOptions>)
      : {}),
  };

  if (config.dbSsl) {
    baseOptions.ssl = { rejectUnauthorized: true };
  }

  if (config.databaseUrl) {
    const parsedUrl = new URL(config.databaseUrl);
    return mysql.createPool({
      ...baseOptions,
      host: parsedUrl.hostname,
      port: parsedUrl.port ? Number(parsedUrl.port) : 3306,
      user: decodeURIComponent(parsedUrl.username),
      password: decodeURIComponent(parsedUrl.password),
      database: overrides.database ?? parsedUrl.pathname.replace(/^\//, ''),
    });
  }

  return mysql.createPool({
    ...baseOptions,
    host: config.dbHost,
    port: config.dbPort,
    user: config.dbUser,
    password: config.dbPassword,
    database: overrides.database ?? config.dbName,
  });
}

export async function ensureDatabaseExists(config: AppConfig, dbName: string): Promise<void> {
  const safeName = dbName.replace(/[^a-zA-Z0-9_]/g, '');
  if (!safeName) {
    throw new Error(`Invalid database name: ${dbName}`);
  }
  const adminPool = createPool(config, { database: '' });
  try {
    await adminPool.query(
      `CREATE DATABASE IF NOT EXISTS \`${safeName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await adminPool.end();
  }
}
