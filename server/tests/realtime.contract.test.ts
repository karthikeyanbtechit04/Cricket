import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'mysql2/promise';
import request from 'supertest';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool, ensureDatabaseExists } from '../src/db/pool.js';
import { seedAdminFromConfig } from '../src/db/seedAdmin.js';
import { InMemoryEventBus } from '../src/realtime/eventBus.js';
import { attachWebSocketServer } from '../src/realtime/wsServer.js';
import { ensureDemoMatch } from '../src/services/matchService.js';

function waitForWsMessages(
  ws: WebSocket,
  predicate: (messages: Record<string, unknown>[]) => boolean,
  timeoutMs = 5000
): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    const received: Record<string, unknown>[] = [];
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for WS messages. Got: ${JSON.stringify(received)}`));
    }, timeoutMs);

    ws.on('message', (data) => {
      const parsed = JSON.parse(data.toString()) as Record<string, unknown>;
      received.push(parsed);
      if (predicate(received)) {
        clearTimeout(timer);
        resolve(received);
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe('Live feed & WebSocket contract tests (MySQL)', () => {
  let config: AppConfig;
  let pool: Pool;
  let server: http.Server;
  let eventBus: InMemoryEventBus;
  let wsServer: ReturnType<typeof attachWebSocketServer>;
  let baseUrl: string;
  let wsBaseUrl: string;
  let adminToken: string;
  let fanToken: string;

  beforeAll(async () => {
    config = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'realtime-test-jwt-secret-key-32-chars-min',
      DEMO_MATCH_ID: 'demo',
      DEMO_OVERS_PER_INNINGS: '1',
      ADMIN_EMAIL: 'admin@rt.test',
      ADMIN_PASSWORD: 'AdminPassword!1',
      ADMIN_NAME: 'RT Admin',
    });

    if (!config.databaseUrl) {
      await ensureDatabaseExists(config, config.testDbName);
    }

    pool = createPool(config, { database: config.testDbName });
    await runMigrations(pool);
    await seedAdminFromConfig(pool, config);

    eventBus = new InMemoryEventBus();
    let getOnlineCount = (_matchId: string) => 0;
    const app = createApp({
      pool,
      config,
      eventBus,
      getOnlineCount: (m) => getOnlineCount(m),
    });

    server = http.createServer(app);
    wsServer = attachWebSocketServer({ server, pool, eventBus });
    getOnlineCount = (m) => wsServer.getOnlineCount(m);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}`;

    const adminLogin = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: config.adminEmail, password: config.adminPassword })
      .expect(200);
    adminToken = adminLogin.body.token;

    const fanSignup = await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'fan-rt@test.com', password: 'FanPassword123', name: 'RT Fan' })
      .expect(201);
    fanToken = fanSignup.body.token;
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM balls');
    await pool.query('DELETE FROM match_loops');
    await pool.query('DELETE FROM matches');
    await ensureDemoMatch(pool, config);
  });

  afterAll(async () => {
    await wsServer?.close();
    await eventBus?.close();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await pool?.end();
  });

  it('GET /api/matches returns demo match and enforces admin-only /simulate', async () => {
    const matchesRes = await request(baseUrl).get('/api/matches').expect(200);
    expect(matchesRes.body.matches[0].id).toBe('demo');

    await request(baseUrl).post('/api/matches/demo/simulate').expect(401);
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .expect(403);

    const simRes = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ count: 3 })
      .expect(200);

    expect(simRes.body.balls).toHaveLength(3);
    expect(simRes.body.balls.map((b: { seq: number }) => b.seq)).toEqual([1, 2, 3]);

    const sinceRes = await request(baseUrl)
      .get('/api/matches/demo/balls?since=1')
      .expect(200);
    expect(sinceRes.body.balls.map((b: { seq: number }) => b.seq)).toEqual([2, 3]);
  });

  it('replays missed balls on WS reconnect in order before live balls with zero gaps or duplicates', async () => {
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ count: 5 })
      .expect(200);

    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=2`);
    const replayDone = waitForWsMessages(
      ws,
      (msgs) => msgs.filter((m) => m.type === 'ball').length >= 3
    );

    const replayed = await replayDone;
    const replayedSeqs = replayed.filter((m) => m.type === 'ball').map((m) => m.seq);
    expect(replayedSeqs).toEqual([3, 4, 5]);

    const liveWait = waitForWsMessages(
      ws,
      (msgs) => msgs.filter((m) => m.type === 'ball').length >= 2
    );

    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ count: 2 })
      .expect(200);

    const live = await liveWait;
    expect(live.filter((m) => m.type === 'ball').map((m) => m.seq)).toEqual([6, 7]);
    ws.close();
  });

  it('loops forever without resetting seq across match loops', async () => {
    // 1-over match = max ~12 balls per match even with extras; simulate 25 balls to guarantee >=1 loop rollover
    const simRes = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ count: 25 })
      .expect(200);

    const balls = simRes.body.balls as { seq: number; loopId: number }[];
    const seqs = balls.map((b) => b.seq);
    for (let i = 1; i < seqs.length; i++) {
      expect(seqs[i]).toBe(seqs[i - 1] + 1);
    }

    const distinctLoops = new Set(balls.map((b) => b.loopId));
    expect(distinctLoops.size).toBeGreaterThanOrEqual(2);
  });
});
