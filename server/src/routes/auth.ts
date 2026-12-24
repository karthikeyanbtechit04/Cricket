import { Router } from 'express';
import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { signAuthToken, type AuthUser, type UserRole } from '../auth/jwt.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import type { AppConfig } from '../config.js';
import { createRequireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';

const signupSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  name: z.string().trim().min(1, 'Name is required').max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1, 'Password is required').max(128),
});

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  role: UserRole;
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === 'ER_DUP_ENTRY'
  );
}

export function createAuthRouter(pool: Pool, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(config.jwtSecret);

  router.post('/signup', async (req, res, next) => {
    try {
      const input = signupSchema.parse(req.body);
      const email = input.email.toLowerCase();
      const passwordHash = await hashPassword(input.password);

      // Security: signup ALWAYS assigns role = 'fan', ignoring any role field sent by client
      let insertId: number;
      try {
        const [result] = await pool.query<ResultSetHeader>(
          'INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, ?)',
          [email, passwordHash, input.name, 'fan']
        );
        insertId = result.insertId;
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw new HttpError(409, 'An account with this email already exists');
        }
        throw err;
      }

      const user: AuthUser = {
        id: Number(insertId),
        email,
        name: input.name,
        role: 'fan',
      };

      const token = signAuthToken(user, config.jwtSecret, config.jwtExpiresIn);
      res.status(201).json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const input = loginSchema.parse(req.body);
      const email = input.email.toLowerCase();

      const [rows] = await pool.query<UserRow[]>(
        'SELECT id, email, password_hash, name, role FROM users WHERE email = ? LIMIT 1',
        [email]
      );

      if (rows.length === 0) {
        throw new HttpError(401, 'Invalid email or password');
      }

      const row = rows[0];
      const ok = await verifyPassword(input.password, row.password_hash);
      if (!ok) {
        throw new HttpError(401, 'Invalid email or password');
      }

      const user: AuthUser = {
        id: Number(row.id),
        email: row.email,
        name: row.name,
        role: row.role,
      };

      const token = signAuthToken(user, config.jwtSecret, config.jwtExpiresIn);
      res.status(200).json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
