import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import type { Pool } from 'mysql2/promise';
import { createLlmClient, type LlmClient } from './ai/llmClient.js';
import { REPO_ROOT, type AppConfig } from './config.js';
import { errorHandler } from './middleware/errors.js';
import { InMemoryEventBus, type EventBus } from './realtime/eventBus.js';
import { createAskRouter } from './routes/ask.js';
import { createAuthRouter } from './routes/auth.js';
import { createChatRouter } from './routes/chat.js';
import { createHealthRouter } from './routes/health.js';
import { createLiveMatchesRouter } from './routes/liveMatches.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createPushRouter } from './routes/push.js';
import { createSummaryRouter } from './routes/summary.js';
import {
  createExternalCricketService,
  type ExternalCricketService,
} from './services/externalCricketService.js';
import type { AdvanceBallHooks } from './services/matchService.js';
import { createPushService, type PushService } from './services/pushService.js';
import type { RateLimiter } from './services/rateLimiter.js';

export interface AppDependencies {
  pool: Pool;
  config: AppConfig;
  eventBus?: EventBus;
  getOnlineCount?: (matchId: string) => number;
  matchHooks?: AdvanceBallHooks;
  llmClient?: LlmClient;
  chatRateLimiter?: RateLimiter;
  pushService?: PushService;
  externalCricketService?: ExternalCricketService;
}

export function createApp({
  pool,
  config,
  eventBus = new InMemoryEventBus(),
  getOnlineCount,
  matchHooks,
  llmClient = createLlmClient(config),
  chatRateLimiter,
  pushService,
  externalCricketService,
}: AppDependencies): Express {
  const app = express();
  const resolvedPushService = pushService ?? createPushService(pool, config);
  const resolvedExternalCricket =
    externalCricketService ??
    createExternalCricketService({
      apiKey: config.cricketApiKey,
      pollMs: config.cricketApiPollMs,
    });

  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createHealthRouter());
  app.use('/api/auth', createAuthRouter(pool, config));
  app.use('/api/live-matches', createLiveMatchesRouter(resolvedExternalCricket));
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
  app.use('/api/matches', createSummaryRouter(pool));
  app.use('/api/push', createPushRouter(resolvedPushService, config));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Serve built React SPA from the same Express server & URL
  const clientDistDir = path.join(REPO_ROOT, 'client', 'dist');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  app.use(errorHandler);

  return app;
}
