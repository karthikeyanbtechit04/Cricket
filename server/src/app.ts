import cors from 'cors';
import express, { type Express } from 'express';
import type { Pool } from 'mysql2/promise';
import { createLlmClient, type LlmClient } from './ai/llmClient.js';
import type { AppConfig } from './config.js';
import { errorHandler } from './middleware/errors.js';
import { InMemoryEventBus, type EventBus } from './realtime/eventBus.js';
import { createAskRouter } from './routes/ask.js';
import { createAuthRouter } from './routes/auth.js';
import { createChatRouter } from './routes/chat.js';
import { createHealthRouter } from './routes/health.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import type { AdvanceBallHooks } from './services/matchService.js';
import type { RateLimiter } from './services/rateLimiter.js';

export interface AppDependencies {
  pool: Pool;
  config: AppConfig;
  eventBus?: EventBus;
  getOnlineCount?: (matchId: string) => number;
  matchHooks?: AdvanceBallHooks;
  llmClient?: LlmClient;
  chatRateLimiter?: RateLimiter;
}

export function createApp({
  pool,
  config,
  eventBus = new InMemoryEventBus(),
  getOnlineCount,
  matchHooks,
  llmClient = createLlmClient(config),
  chatRateLimiter,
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
  app.use(
    '/api/matches',
    createChatRouter({
      pool,
      config,
      eventBus,
      rateLimiter: chatRateLimiter,
      llmClient,
    })
  );
  app.use('/api/matches', createAskRouter(pool, llmClient));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  app.use(errorHandler);

  return app;
}
