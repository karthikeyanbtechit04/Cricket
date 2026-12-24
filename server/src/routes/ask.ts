import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import { answerMatchQuestion } from '../ai/askService.js';
import type { LlmClient } from '../ai/llmClient.js';
import { HttpError } from '../middleware/errors.js';
import { getMatchById } from '../services/matchService.js';

const askBodySchema = z.object({
  question: z.string().trim().min(2, 'Question is too short').max(300, 'Question is too long'),
});

export function createAskRouter(pool: Pool, llmClient: LlmClient): Router {
  const router = Router({ mergeParams: true });

  router.post('/:id/ask', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const input = askBodySchema.parse(req.body);
      const match = await getMatchById(pool, matchId);
      if (!match) {
        throw new HttpError(404, `Match '${matchId}' not found`);
      }

      const result = await answerMatchQuestion(pool, match, input.question, llmClient);
      res.json({
        answer: result.answer,
        intent: result.intent,
        source: result.source,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
