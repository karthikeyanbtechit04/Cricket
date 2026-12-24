import cors from 'cors';
import express, { type Express } from 'express';
import type { Pool } from 'mysql2/promise';
import type { AppConfig } from './config.js';
import { errorHandler } from './middleware/errors.js';
import { createAuthRouter } from './routes/auth.js';
import { createHealthRouter } from './routes/health.js';

export interface AppDependencies {
  pool: Pool;
  config: AppConfig;
}

export function createApp({ pool, config }: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createHealthRouter());
  app.use('/api/auth', createAuthRouter(pool, config));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  app.use(errorHandler);

  return app;
}
