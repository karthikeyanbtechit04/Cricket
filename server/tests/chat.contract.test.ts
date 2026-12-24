import type { Pool } from 'mysql2/promise';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool, ensureDatabaseExists } from '../src/db/pool.js';
import { InMemoryEventBus } from '../src/realtime/eventBus.js';
import { ensureDemoMatch } from '../src/services/matchService.js';

describe('Chat contract tests (MySQL)', () => {
  let config: AppConfig;
  let pool: Pool;
  let eventBus: InMemoryEventBus;
  let app: ReturnType<typeof createApp>;
  let fanToken: string;

  beforeAll(async () => {
    config = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'chat-test-jwt-secret-key-at-least-32-chars',
      DEMO_MATCH_ID: 'demo',
    });

    if (!config.databaseUrl) {
      await ensureDatabaseExists(config, config.testDbName);
    }

    pool = createPool(config, { database: config.testDbName });
    await runMigrations(pool);
    eventBus = new InMemoryEventBus();
    app = createApp({ pool, config, eventBus });
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM chat_messages');
    await pool.query('DELETE FROM matches');
    await pool.query('DELETE FROM users');
    await ensureDemoMatch(pool, config);

    const signup = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'chatter@test.com', password: 'Password123', name: 'Chat Fan' })
      .expect(201);
    fanToken = signup.body.token;
  });

  afterAll(async () => {
    await eventBus?.close();
    await pool?.end();
  });

  it('requires auth, blocks abuse with 422, persists valid chat, and rate limits at 5 per 10s (429)', async () => {
    await request(app)
      .post('/api/matches/demo/chat')
      .send({ text: 'Hello!' })
      .expect(401);

    await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'You asshole' })
      .expect(422);

    // 4 more valid messages succeed (total 5 counted in window)
    for (let i = 1; i <= 4; i++) {
      await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Cheer #${i}` })
        .expect(201);
    }

    // 6th attempt in 10s window returns 429
    await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Too fast!' })
      .expect(429);

    const hist = await request(app).get('/api/matches/demo/chat').expect(200);
    expect(hist.body.messages).toHaveLength(4);
  });
});
