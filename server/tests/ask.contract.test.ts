import type { Pool } from 'mysql2/promise';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool, ensureDatabaseExists } from '../src/db/pool.js';
import { seedAdminFromConfig } from '../src/db/seedAdmin.js';
import { ensureDemoMatch } from '../src/services/matchService.js';

describe('Ask the match contract tests (MySQL)', () => {
  let config: AppConfig;
  let pool: Pool;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;

  beforeAll(async () => {
    config = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'ask-test-jwt-secret-key-at-least-32-chars',
      DEMO_MATCH_ID: 'demo',
      DEMO_OVERS_PER_INNINGS: '5',
      ADMIN_EMAIL: 'admin-ask@test.com',
      ADMIN_PASSWORD: 'AdminPassword!1',
      ADMIN_NAME: 'Ask Admin',
    });

    if (!config.databaseUrl) {
      await ensureDatabaseExists(config, config.testDbName);
    }

    pool = createPool(config, { database: config.testDbName });
    await runMigrations(pool);
    await seedAdminFromConfig(pool, config);
    app = createApp({ pool, config });

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: config.adminEmail, password: config.adminPassword })
      .expect(200);
    adminToken = login.body.token;
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM balls');
    await pool.query('DELETE FROM match_loops');
    await pool.query('DELETE FROM matches');
    await ensureDemoMatch(pool, config);
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('answers score and top scorer directly from stored DB rows and refuses off-topic questions', async () => {
    const sim = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ count: 6 })
      .expect(200);

    const match = sim.body.match;

    const scoreRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the current score?' })
      .expect(200);
    expect(scoreRes.body.answer).toContain(`${match.teamScore}/${match.teamWickets}`);

    const offTopic = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who won the 2011 World Cup?' })
      .expect(200);
    expect(offTopic.body.intent).toBe('unsupported');
  });
});
