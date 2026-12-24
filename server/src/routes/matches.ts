import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { createRequireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import type { EventBus } from '../realtime/eventBus.js';
import {
  advanceMatchBall,
  getBallsSince,
  getMatchById,
  getMatches,
  type AdvanceBallHooks,
  type BallDTO,
  type MatchSummary,
} from '../services/matchService.js';

const simulateBodySchema = z
  .object({
    count: z.coerce.number().int().min(1).max(30).optional(),
  })
  .optional();

export interface MatchesRouterOptions {
  pool: Pool;
  config: AppConfig;
  eventBus: EventBus;
  getOnlineCount?: (matchId: string) => number;
  hooks?: AdvanceBallHooks;
}

export function createMatchesRouter(options: MatchesRouterOptions): Router {
  const { pool, config, eventBus, getOnlineCount, hooks } = options;
  const router = Router();
  const requireAuth = createRequireAuth(config.jwtSecret);

  router.get('/', async (_req, res, next) => {
    try {
      const matches = await getMatches(pool);
      res.json({
        matches: matches.map((m) => ({
          ...m,
          onlineCount: getOnlineCount ? getOnlineCount(m.id) : 0,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const match = await getMatchById(pool, req.params.id);
      if (!match) {
        throw new HttpError(404, `Match '${req.params.id}' not found`);
      }
      res.json({
        match: {
          ...match,
          onlineCount: getOnlineCount ? getOnlineCount(match.id) : 0,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/balls', async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const match = await getMatchById(pool, matchId);
      if (!match) {
        throw new HttpError(404, `Match '${matchId}' not found`);
      }

      const rawSince = req.query.since;
      const since =
        rawSince === undefined || rawSince === '' ? 0 : Number(rawSince);
      if (!Number.isFinite(since) || since < 0) {
        throw new HttpError(400, 'Query param "since" must be a non-negative integer');
      }

      const balls = await getBallsSince(pool, matchId, Math.floor(since));
      res.json({ balls });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/simulate',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const matchId = String(req.params.id);
        const parsed = simulateBodySchema.parse(req.body);
        const count = parsed?.count ?? 1;

        const balls: BallDTO[] = [];
        let latestMatch: MatchSummary | null = null;

        for (let i = 0; i < count; i++) {
          const result = await advanceMatchBall(pool, matchId, eventBus, hooks);
          balls.push(result.ball);
          latestMatch = result.match;
        }

        res.json({
          ball: balls[balls.length - 1],
          balls,
          match: latestMatch
            ? {
                ...latestMatch,
                onlineCount: getOnlineCount ? getOnlineCount(matchId) : 0,
              }
            : null,
        });
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('MATCH_NOT_FOUND:')) {
          next(new HttpError(404, `Match '${String(req.params.id)}' not found`));
          return;
        }
        next(err);
      }
    }
  );

  return router;
}
