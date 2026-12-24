import type { Pool, RowDataPacket } from 'mysql2/promise';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool, ensureDatabaseExists } from '../src/db/pool.js';
import { seedAdminFromConfig } from '../src/db/seedAdmin.js';
import { InMemoryEventBus } from '../src/realtime/eventBus.js';
import { ensureDemoMatch } from '../src/services/matchService.js';
import { scoreOverPredictionsTx } from '../src/services/predictionService.js';

describe('Predictions & leaderboard contract tests (MySQL)', () => {
  let config: AppConfig;
  let pool: Pool;
  let eventBus: InMemoryEventBus;
  let app: ReturnType<typeof createApp>;
  let fanToken: string;
  let fan2Token: string;
  let adminToken: string;

  beforeAll(async () => {
    config = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'pred-test-jwt-secret-key-at-least-32-chars',
      DEMO_MATCH_ID: 'demo',
      DEMO_OVERS_PER_INNINGS: '3',
      ADMIN_EMAIL: 'admin-pred@test.com',
      ADMIN_PASSWORD: 'AdminPassword!1',
      ADMIN_NAME: 'Pred Admin',
    });

    if (!config.databaseUrl) {
      await ensureDatabaseExists(config, config.testDbName);
    }

    pool = createPool(config, { database: config.testDbName });
    await runMigrations(pool);
    await seedAdminFromConfig(pool, config);
    eventBus = new InMemoryEventBus();

    app = createApp({
      pool,
      config,
      eventBus,
      matchHooks: {
        onOverCompleted: async (conn, ctx) => {
          await scoreOverPredictionsTx(conn, ctx);
        },
      },
    });
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM predictions');
    await pool.query('DELETE FROM balls');
    await pool.query('DELETE FROM match_loops');
    await pool.query('DELETE FROM matches');
    await pool.query('DELETE FROM users');
    await seedAdminFromConfig(pool, config);
    await ensureDemoMatch(pool, config);

    const a = await request(app)
      .post('/api/auth/login')
      .send({ email: config.adminEmail, password: config.adminPassword })
      .expect(200);
    adminToken = a.body.token;

    const f1 = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'p1@test.com', password: 'Password123', name: 'Priya' })
      .expect(201);
    fanToken = f1.body.token;

    const f2 = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'p2@test.com', password: 'Password123', name: 'Arun' })
      .expect(201);
    fan2Token = f2.body.token;
  });

  afterAll(async () => {
    await eventBus?.close();
    await pool?.end();
  });

  it('enforces one prediction per fan per over via DB unique key and rejects locked overs', async () => {
    // First prediction for over 2 succeeds
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '6-10' })
      .expect(201);

    // Duplicate prediction rejected (409)
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '11+' })
      .expect(409);

    // Concurrent race from second fan for same over: only 1 succeeds
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fan2Token}`)
        .send({ innings: 1, over: 2, bucket: '0-5' }),
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fan2Token}`)
        .send({ innings: 1, over: 2, bucket: '11+' }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);

    // Simulate 1 ball -> over 1 is now locked
    await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ count: 1 })
      .expect(200);

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' })
      .expect(409);
  });

  it('scores completed overs transactionally and never double counts on re-run', async () => {
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' })
      .expect(201);

    // Advance enough balls to complete over 1
    await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ count: 10 })
      .expect(200);

    const lb1 = await request(app).get('/api/matches/demo/leaderboard').expect(200);
    const pointsFirst = lb1.body.leaderboard[0]?.points ?? 0;

    // Re-run scoring explicitly for over 1 -> MUST NOT double count
    const [loopRows] = await pool.query<RowDataPacket[]>(
      'SELECT current_loop_id FROM matches WHERE id = ?',
      ['demo']
    );
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const res = await scoreOverPredictionsTx(conn, {
        matchId: 'demo',
        loopId: Number(loopRows[0].current_loop_id),
        innings: 1,
        overNumber: 1,
      });
      await conn.commit();
      expect(res.scoredCount).toBe(0);
    } finally {
      conn.release();
    }

    const lb2 = await request(app).get('/api/matches/demo/leaderboard').expect(200);
    expect(lb2.body.leaderboard[0]?.points ?? 0).toBe(pointsFirst);
  });
});
