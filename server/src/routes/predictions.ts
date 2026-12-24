import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { createRequireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { getMatchById } from '../services/matchService.js';
import {
  createPrediction,
  getLeaderboard,
  getUserPredictionsForMatch,
} from '../services/predictionService.js';

const createPredictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

export function createPredictionsRouter(pool: Pool, config: AppConfig): Router {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuth(config.jwtSecret);

  router.post('/:id/predictions', requireAuth, async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const input = createPredictionSchema.parse(req.body);
      const prediction = await createPrediction(pool, {
        matchId,
        userId: req.user!.id,
        innings: input.innings,
        over: input.over,
        bucket: input.bucket,
      });

      res.status(201).json({ prediction });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/predictions/me', requireAuth, async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await getMatchById(pool, matchId);
      if (!match) {
        throw new HttpError(404, `Match '${matchId}' not found`);
      }

      const predictions = await getUserPredictionsForMatch(
        pool,
        matchId,
        req.user!.id,
        match.currentLoopId
      );
      res.json({ predictions });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/leaderboard', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await getMatchById(pool, matchId);
      if (!match) {
        throw new HttpError(404, `Match '${matchId}' not found`);
      }

      const leaderboard = await getLeaderboard(pool, matchId);
      res.json({ matchId, leaderboard });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
