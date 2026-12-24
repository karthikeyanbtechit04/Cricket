import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { getCurrentLoopSummaries } from '../ai/summaryService.js';
import { HttpError } from '../middleware/errors.js';
import { getMatchById } from '../services/matchService.js';

export function createSummaryRouter(pool: Pool): Router {
  const router = Router({ mergeParams: true });

  router.get('/:id/summary', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await getMatchById(pool, matchId);
      if (!match) {
        throw new HttpError(404, `Match '${matchId}' not found`);
      }

      const summaries = await getCurrentLoopSummaries(pool, matchId);
      res.json({ matchId, loopId: match.currentLoopId, summaries });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
