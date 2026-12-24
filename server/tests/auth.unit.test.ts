import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { signAuthToken, verifyAuthToken, type AuthUser } from '../src/auth/jwt.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import {
  createRequireAuth,
  extractBearerToken,
  requireRole,
} from '../src/middleware/auth.js';

const TEST_SECRET = 'unit-test-secret-key-at-least-32-chars-long';

describe('Auth unit tests', () => {
  it('hashes passwords with bcrypt format and verifies correctly', async () => {
    const hash = await hashPassword('s3cr3tPass!');
    expect(hash).toMatch(/^\$2[aby]\$10\$/);
    expect(hash).not.toContain('s3cr3tPass!');
    expect(await verifyPassword('s3cr3tPass!', hash)).toBe(true);
    expect(await verifyPassword('wrongPass!', hash)).toBe(false);
  });

  it('signs and verifies JWT payloads accurately', () => {
    const user: AuthUser = {
      id: 42,
      email: 'virat@example.com',
      name: 'Virat',
      role: 'fan',
    };
    const token = signAuthToken(user, TEST_SECRET, '1h');
    expect(verifyAuthToken(token, TEST_SECRET)).toEqual(user);
  });

  it('rejects tampered and expired JWTs', async () => {
    const user: AuthUser = {
      id: 7,
      email: 'dhoni@example.com',
      name: 'MS',
      role: 'admin',
    };
    const token = signAuthToken(user, TEST_SECRET, '1h');
    expect(() => verifyAuthToken(token, 'wrong-secret')).toThrow();
    expect(() => verifyAuthToken(`${token}x`, TEST_SECRET)).toThrow();

    const expiredToken = signAuthToken(user, TEST_SECRET, -1);
    expect(() => verifyAuthToken(expiredToken, TEST_SECRET)).toThrow();
  });

  it('extracts Bearer tokens strictly', () => {
    expect(extractBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(extractBearerToken('bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(extractBearerToken('Basic abc')).toBeNull();
    expect(extractBearerToken('Bearer')).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });

  it('enforces requireAuth and requireRole on protected routes', async () => {
    const app = express();
    const requireAuth = createRequireAuth(TEST_SECRET);

    app.get('/protected', requireAuth, (req, res) => {
      res.json({ user: req.user });
    });
    app.post('/admin-only', requireAuth, requireRole('admin'), (_req, res) => {
      res.json({ ok: true });
    });

    const fanToken = signAuthToken(
      { id: 1, email: 'fan@test.com', name: 'Fan', role: 'fan' },
      TEST_SECRET,
      '1h'
    );
    const adminToken = signAuthToken(
      { id: 2, email: 'admin@test.com', name: 'Admin', role: 'admin' },
      TEST_SECRET,
      '1h'
    );

    await request(app).get('/protected').expect(401);
    await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer bad.token.here')
      .expect(401);

    const meRes = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${fanToken}`)
      .expect(200);
    expect(meRes.body.user.role).toBe('fan');

    await request(app)
      .post('/admin-only')
      .set('Authorization', `Bearer ${fanToken}`)
      .expect(403);

    await request(app)
      .post('/admin-only')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });
});
