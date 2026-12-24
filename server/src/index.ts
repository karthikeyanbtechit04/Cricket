import http from 'node:http';
import { createCommentaryWorker } from './ai/commentaryWorker.js';
import { createLlmClient } from './ai/llmClient.js';
import { generateAndStoreInningsSummary } from './ai/summaryService.js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { runMigrations } from './db/migrate.js';
import { createPool, ensureDatabaseExists } from './db/pool.js';
import { seedAdminFromConfig } from './db/seedAdmin.js';
import { InMemoryEventBus, type EventBus } from './realtime/eventBus.js';
import { createRedisLeaderLock, type LeaderLock } from './realtime/leaderLock.js';
import { RedisEventBus } from './realtime/redisEventBus.js';
import { attachWebSocketServer } from './realtime/wsServer.js';
import { ensureDemoMatch, type AdvanceBallHooks } from './services/matchService.js';
import {
  getLeaderboard,
  scoreOverPredictionsTx,
} from './services/predictionService.js';
import { createPushService } from './services/pushService.js';
import { InMemoryRateLimiter, type RateLimiter } from './services/rateLimiter.js';
import { RedisRateLimiter } from './services/redisRateLimiter.js';
import { createMatchSimulator } from './services/simulator.js';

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

  const demoMatch = await ensureDemoMatch(pool, config);
  console.log(`[match] Demo match ready: ${demoMatch.id} (${demoMatch.title})`);

  let eventBus: EventBus;
  let chatRateLimiter: RateLimiter;
  let leaderLock: LeaderLock | null = null;

  if (config.redisUrl) {
    const redisBus = new RedisEventBus(config.redisUrl);
    eventBus = redisBus;
    chatRateLimiter = new RedisRateLimiter(redisBus.publisherClient, 5, 10_000);
    leaderLock = createRedisLeaderLock(
      redisBus.publisherClient,
      `krikbuzz:sim-leader:${config.demoMatchId}`,
      Math.max(6000, config.demoBallIntervalMs * 3)
    );
    console.log('[redis] Using Redis pub/sub, distributed rate limiter, and simulator leader lock');
  } else {
    eventBus = new InMemoryEventBus();
    chatRateLimiter = new InMemoryRateLimiter(5, 10_000);
    console.log('[redis] REDIS_URL not set — using single-instance in-memory mode');
  }

  const llmClient = createLlmClient(config);
  const commentaryWorker = createCommentaryWorker({ pool, eventBus, llmClient });
  const pushService = createPushService(pool, config);

  const matchHooks: AdvanceBallHooks = {
    onOverCompleted: async (conn, ctx) => {
      const scored = await scoreOverPredictionsTx(conn, ctx);
      if (scored.scoredCount > 0) {
        console.log(
          `[predictions] Scored ${scored.scoredCount} predictions for ${ctx.matchId} inn ${ctx.innings} over ${ctx.overNumber} (${scored.actualRuns} runs -> ${scored.actualBucket})`
        );
      }
    },
    onOverCommitted: async (ctx) => {
      const leaderboard = await getLeaderboard(pool, ctx.matchId);
      await eventBus.publish(ctx.matchId, {
        type: 'leaderboard',
        matchId: ctx.matchId,
        leaderboard,
      });
    },
    onInningsCommitted: (ctx) => {
      void generateAndStoreInningsSummary(pool, eventBus, llmClient, ctx).catch((err) => {
        console.error('[summary] Failed to generate innings summary:', err);
      });
    },
    onBallCommitted: (ball) => {
      commentaryWorker.schedule(ball);
      if (ball.isWicket) {
        void pushService.notifyWicket(ball).catch(() => {});
      }
    },
  };

  let getOnlineCount = (_matchId: string) => 0;
  const app = createApp({
    pool,
    config,
    eventBus,
    getOnlineCount: (matchId) => getOnlineCount(matchId),
    matchHooks,
    llmClient,
    chatRateLimiter,
    pushService,
  });

  const server = http.createServer(app);
  const wsServer = attachWebSocketServer({
    server,
    pool,
    eventBus,
  });
  getOnlineCount = (matchId) => wsServer.getOnlineCount(matchId);

  const simulator = config.enableSimulator
    ? createMatchSimulator({
        pool,
        eventBus,
        matchId: config.demoMatchId,
        intervalMs: config.demoBallIntervalMs,
        hooks: matchHooks,
        shouldTick: leaderLock
          ? async () => leaderLock!.tryAcquireOrRenew()
          : undefined,
      })
    : null;

  server.listen(config.port, config.host, () => {
    console.log(`[server] Krikbuzz Live listening on http://${config.host}:${config.port}`);
    if (simulator) {
      simulator.start();
      console.log(
        `[simulator] Started for '${config.demoMatchId}' (${config.demoBallIntervalMs}ms/ball${leaderLock ? ', leader-elected' : ''})`
      );
    }
  });

  const shutdown = async () => {
    console.log('[server] Shutting down...');
    simulator?.stop();
    if (leaderLock) {
      await leaderLock.release().catch(() => {});
    }
    await wsServer.close();
    await eventBus.close();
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
