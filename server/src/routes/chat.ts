import { Router } from 'express';
import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import type { LlmClient } from '../ai/llmClient.js';
import type { AppConfig } from '../config.js';
import { createRequireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import type { EventBus } from '../realtime/eventBus.js';
import { getMatchById } from '../services/matchService.js';
import { moderateChatMessage } from '../services/moderationService.js';
import { InMemoryRateLimiter, type RateLimiter } from '../services/rateLimiter.js';

const chatBodySchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty').max(300, 'Message too long (max 300 chars)'),
});

interface ChatRow extends RowDataPacket {
  id: number;
  match_id: string;
  user_id: number;
  user_name: string;
  user_role: 'fan' | 'admin';
  text: string;
  created_at: Date | string;
}

export interface ChatMessageDTO {
  id: number;
  matchId: string;
  userId: number;
  userName: string;
  userRole: 'fan' | 'admin';
  text: string;
  createdAt: string;
}

function mapChatRow(row: ChatRow): ChatMessageDTO {
  return {
    id: Number(row.id),
    matchId: row.match_id,
    userId: Number(row.user_id),
    userName: row.user_name,
    userRole: row.user_role,
    text: row.text,
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

export interface ChatRouterOptions {
  pool: Pool;
  config: AppConfig;
  eventBus: EventBus;
  rateLimiter?: RateLimiter;
  llmClient?: LlmClient;
}

export function createChatRouter(options: ChatRouterOptions): Router {
  const {
    pool,
    config,
    eventBus,
    rateLimiter = new InMemoryRateLimiter(5, 10_000),
    llmClient,
  } = options;
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuth(config.jwtSecret);

  router.get('/:id/chat', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await getMatchById(pool, matchId);
      if (!match) {
        throw new HttpError(404, `Match '${matchId}' not found`);
      }

      const rawLimit = Number(req.query.limit ?? 50);
      const limit = Number.isFinite(rawLimit)
        ? Math.max(1, Math.min(100, Math.floor(rawLimit)))
        : 50;

      const [rows] = await pool.query<ChatRow[]>(
        `SELECT * FROM (
           SELECT id, match_id, user_id, user_name, user_role, text, created_at
           FROM chat_messages
           WHERE match_id = ?
           ORDER BY id DESC
           LIMIT ?
         ) recent
         ORDER BY id ASC`,
        [matchId, limit]
      );

      res.json({ messages: rows.map(mapChatRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/chat', requireAuth, async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await getMatchById(pool, matchId);
      if (!match) {
        throw new HttpError(404, `Match '${matchId}' not found`);
      }

      const input = chatBodySchema.parse(req.body);
      const user = req.user!;

      // Enforce per-user sliding window: max 5 messages per 10 seconds -> 429
      const limitResult = await rateLimiter.consume(`chat:${user.id}`);
      if (!limitResult.allowed) {
        res.setHeader('Retry-After', String(limitResult.retryAfterSeconds));
        throw new HttpError(
          429,
          `Rate limit exceeded: max 5 messages every 10 seconds. Retry in ${limitResult.retryAfterSeconds}s.`
        );
      }

      // Moderate before persisting/broadcasting -> 422 if abusive
      const mod = await moderateChatMessage(input.text, llmClient);
      if (!mod.allowed) {
        throw new HttpError(422, mod.reason ?? 'Message blocked by moderation', {
          moderationSource: mod.source,
        });
      }

      const [result] = await pool.query<ResultSetHeader>(
        `INSERT INTO chat_messages (match_id, user_id, user_name, user_role, text)
         VALUES (?, ?, ?, ?, ?)`,
        [matchId, user.id, user.name, user.role, input.text]
      );

      const [inserted] = await pool.query<ChatRow[]>(
        'SELECT * FROM chat_messages WHERE id = ? LIMIT 1',
        [result.insertId]
      );
      const message = mapChatRow(inserted[0]);

      await eventBus.publish(matchId, {
        type: 'chat',
        matchId,
        message: { ...message },
      });

      res.status(201).json({
        message,
        remaining: limitResult.remaining,
        moderationSource: mod.source,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
