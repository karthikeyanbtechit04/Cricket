import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('0.0.0.0'),

  DATABASE_URL: z.string().optional(),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().default('root'),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().default('krikbuzz_live'),
  TEST_DB_NAME: z.string().default('krikbuzz_test'),
  DB_SSL: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(200).default(20),

  JWT_SECRET: z.string().optional(),
  JWT_EXPIRES_IN: z.string().default('24h'),

  ADMIN_EMAIL: z.string().email().optional().or(z.literal('')),
  ADMIN_PASSWORD: z.string().optional().or(z.literal('')),
  ADMIN_NAME: z.string().default('Match Admin'),

  REDIS_URL: z.string().optional(),

  DEMO_MATCH_ID: z.string().default('demo'),
  DEMO_OVERS_PER_INNINGS: z.coerce.number().int().min(1).max(50).default(5),
  DEMO_BALL_INTERVAL_MS: z.coerce.number().int().min(200).max(60000).default(2500),
  ENABLE_SIMULATOR: z
    .string()
    .optional()
    .transform((v) => v === undefined || v === 'true' || v === '1'),

  LLM_PROVIDER: z.enum(['gemini', 'groq']).default('gemini'),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(200).max(15000).default(2500),

  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),

  // External live cricket API (CricketData.org / CricAPI free tier)
  CRICKET_API_KEY: z.string().optional(),
  CRICKET_API_POLL_MS: z.coerce.number().int().min(15000).max(600000).default(60000),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  host: string;
  databaseUrl?: string;
  dbHost: string;
  dbPort: number;
  dbUser: string;
  dbPassword: string;
  dbName: string;
  testDbName: string;
  dbSsl: boolean;
  dbConnectionLimit: number;
  jwtSecret: string;
  jwtExpiresIn: string;
  adminEmail?: string;
  adminPassword?: string;
  adminName: string;
  redisUrl?: string;
  demoMatchId: string;
  demoOversPerInnings: number;
  demoBallIntervalMs: number;
  enableSimulator: boolean;
  llmProvider: 'gemini' | 'groq';
  llmApiKey?: string;
  llmModel: string;
  llmTimeoutMs: number;
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  vapidSubject: string;
  cricketApiKey?: string;
  cricketApiPollMs: number;
}

export function loadConfig(overrides: Partial<NodeJS.ProcessEnv> = {}): AppConfig {
  const parsed = envSchema.parse({ ...process.env, ...overrides });

  const jwtSecret =
    parsed.JWT_SECRET && parsed.JWT_SECRET.trim().length > 0
      ? parsed.JWT_SECRET.trim()
      : parsed.NODE_ENV === 'production'
        ? (() => {
            throw new Error('JWT_SECRET must be set in production');
          })()
        : 'dev-only-insecure-jwt-secret-change-in-env-32chars';

  const defaultModel =
    parsed.LLM_PROVIDER === 'groq' ? 'llama-3.1-8b-instant' : 'gemini-2.0-flash';

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    host: parsed.HOST,
    databaseUrl: parsed.DATABASE_URL?.trim() || undefined,
    dbHost: parsed.DB_HOST,
    dbPort: parsed.DB_PORT,
    dbUser: parsed.DB_USER,
    dbPassword: parsed.DB_PASSWORD,
    dbName: parsed.DB_NAME,
    testDbName: parsed.TEST_DB_NAME,
    dbSsl: parsed.DB_SSL ?? false,
    dbConnectionLimit: parsed.DB_CONNECTION_LIMIT,
    jwtSecret,
    jwtExpiresIn: parsed.JWT_EXPIRES_IN,
    adminEmail: parsed.ADMIN_EMAIL?.trim() || undefined,
    adminPassword: parsed.ADMIN_PASSWORD?.trim() || undefined,
    adminName: parsed.ADMIN_NAME || 'Match Admin',
    redisUrl: parsed.REDIS_URL?.trim() || undefined,
    demoMatchId: parsed.DEMO_MATCH_ID,
    demoOversPerInnings: parsed.DEMO_OVERS_PER_INNINGS,
    demoBallIntervalMs: parsed.DEMO_BALL_INTERVAL_MS,
    enableSimulator: parsed.ENABLE_SIMULATOR ?? true,
    llmProvider: parsed.LLM_PROVIDER,
    llmApiKey: parsed.LLM_API_KEY?.trim() || undefined,
    llmModel: parsed.LLM_MODEL?.trim() || defaultModel,
    llmTimeoutMs: parsed.LLM_TIMEOUT_MS,
    vapidPublicKey: parsed.VAPID_PUBLIC_KEY?.trim() || undefined,
    vapidPrivateKey: parsed.VAPID_PRIVATE_KEY?.trim() || undefined,
    vapidSubject: parsed.VAPID_SUBJECT?.trim() || 'mailto:admin@krikbuzz.live',
    cricketApiKey: parsed.CRICKET_API_KEY?.trim() || undefined,
    cricketApiPollMs: parsed.CRICKET_API_POLL_MS,
  };
}
