import { Router } from 'express';
import { HttpError } from '../middleware/errors.js';
import type { ExternalCricketService } from '../services/externalCricketService.js';

export function createLiveMatchesRouter(service: ExternalCricketService): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const typeFilter = typeof req.query.type === 'string' ? req.query.type : 'all';
      const snapshot = await service.getSnapshot(typeFilter, false);
      res.json(snapshot);
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', async (req, res, next) => {
    try {
      const typeFilter = typeof req.query.type === 'string' ? req.query.type : 'all';
      const snapshot = await service.getSnapshot(typeFilter, true);
      res.json(snapshot);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const details = await service.getMatchDetails(matchId);
      if (!details) {
        throw new HttpError(404, `Match details for '${matchId}' not found`);
      }
      res.json({ match: details });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
