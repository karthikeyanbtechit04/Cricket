import type { Pool, RowDataPacket } from 'mysql2/promise';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool, ensureDatabaseExists } from '../src/db/pool.js';
import { seedAdminFromConfig } from '../src/db/seedAdmin.js';
import { createRequireAuth, requireRole } from '../src/middleware/auth.js';

describe('Auth contract tests (MySQL)', () => {
  let config: AppConfig;
  let pool: Pool;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    config = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'contract-test-jwt-secret-key-32-chars-min',
      JWT_EXPIRES_IN: '1h',
      ADMIN_EMAIL: 'admin@krikbuzz.test',
      ADMIN_PASSWORD: 'AdminStrongPassword!1',
      ADMIN_NAME: 'Test Admin',
    });

    if (!config.databaseUrl) {
      await ensureDatabaseExists(config, config.testDbName);
    }

    pool = createPool(config, { database: config.testDbName });
    await runMigrations(pool);

    app = createApp({ pool, config });
    // Test-only probe route to verify server-side admin role enforcement
    const requireAuth = createRequireAuth(config.jwtSecret);
    app.get('/__test/admin', requireAuth, requireRole('admin'), (_req, res) => {
      res.json({ allowed: true });
    });
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM users');
  });

  afterAll(async () => {
    if (pool) {
      await pool.end();
    }
  });

  it('GET /api/health returns {"status":"ok"}', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('POST /api/auth/signup creates a fan even if role=admin is passed, and hashes password', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'Fan@Example.com',
        password: 'MyPassword123',
        name: 'Ravi Fan',
        role: 'admin',
      })
      .expect(201);

    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toMatchObject({
      email: 'fan@example.com',
      name: 'Ravi Fan',
      role: 'fan',
    });
    expect(res.body.user.password_hash).toBeUndefined();

    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT password_hash, role FROM users WHERE email = ?',
      ['fan@example.com']
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].role).toBe('fan');
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
    expect(rows[0].password_hash).not.toBe('MyPassword123');
  });

  it('POST /api/auth/signup rejects duplicate email with 409 and invalid body with 400', async () => {
    await request(app)
      .post('/api/auth/signup')
      .send({ email: 'dup@example.com', password: 'Password123', name: 'First' })
      .expect(201);

    await request(app)
      .post('/api/auth/signup')
      .send({ email: 'dup@example.com', password: 'Password123', name: 'Second' })
      .expect(409);

    await request(app)
      .post('/api/auth/signup')
      .send({ email: 'not-an-email', password: '123', name: '' })
      .expect(400);
  });

  it('POST /api/auth/login authenticates valid users and rejects bad credentials', async () => {
    await request(app)
      .post('/api/auth/signup')
      .send({ email: 'rohit@example.com', password: 'HitmanPassword!', name: 'Rohit' })
      .expect(201);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rohit@example.com', password: 'HitmanPassword!' })
      .expect(200);

    expect(typeof loginRes.body.token).toBe('string');
    expect(loginRes.body.user.email).toBe('rohit@example.com');
    expect(loginRes.body.user.role).toBe('fan');

    await request(app)
      .post('/api/auth/login')
      .send({ email: 'rohit@example.com', password: 'WrongPassword' })
      .expect(401);

    await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'WrongPassword' })
      .expect(401);
  });

  it('seeds admin idempotently and enforces fan vs admin roles', async () => {
    const first = await seedAdminFromConfig(pool, config);
    const second = await seedAdminFromConfig(pool, config);
    expect(first.seeded).toBe(true);
    expect(second.seeded).toBe(true);

    const signupRes = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'fan2@example.com', password: 'FanPassword123', name: 'Fan Two' })
      .expect(201);

    const adminLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: config.adminEmail, password: config.adminPassword })
      .expect(200);
    expect(adminLoginRes.body.user.role).toBe('admin');

    await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signupRes.body.token}`)
      .expect(200);

    await request(app).get('/api/auth/me').expect(401);

    await request(app)
      .get('/__test/admin')
      .set('Authorization', `Bearer ${signupRes.body.token}`)
      .expect(403);

    await request(app)
      .get('/__test/admin')
      .set('Authorization', `Bearer ${adminLoginRes.body.token}`)
      .expect(200);
  });
});
