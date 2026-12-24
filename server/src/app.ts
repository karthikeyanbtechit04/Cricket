import cors from 'cors';
import express, { type Express } from 'express';
import type { Pool } from 'mysql2/promise';
import type { AppConfig } from './config.js';
import { errorHandler } from './middleware/errors.js';
import { InMemoryEventBus, type EventBus } from './realtime/eventBus.js';
import { createAuthRouter } from './routes/auth.js';
import { createHealthRouter } from './routes/health.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import type { AdvanceBallHooks } from './services/matchService.js';

export interface AppDependencies {
  pool: Pool;
  config: AppConfig;
  eventBus?: EventBus;
  getOnlineCount?: (matchId: string) => number;
  matchHooks?: AdvanceBallHooks;
}

export function createApp({
  pool,
  config,
  eventBus = new InMemoryEventBus(),
  getOnlineCount,
  matchHooks,
}: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createHealthRouter());
  app.use('/api/auth', createAuthRouter(pool, config));
  app.use(
    '/api/matches',
    createMatchesRouter({
      pool,
      config,
      eventBus,
      getOnlineCount,
      hooks: matchHooks,
    })
  );
  app.use('/api/matches', createPredictionsRouter(pool, config));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  app.use(errorHandler);

  return app;
}
