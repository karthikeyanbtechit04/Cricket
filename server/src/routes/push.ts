import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { extractBearerToken } from '../middleware/auth.js';
import { verifyAuthToken } from '../auth/jwt.js';
import type { PushService } from '../services/pushService.js';

const subscribeSchema = z.object({
  matchId: z.string().trim().min(1).max(64).default('demo'),
  subscription: z.object({
    endpoint: z.string().url().max(512),
    keys: z.object({
      p256dh: z.string().min(1).max(255),
      auth: z.string().min(1).max(255),
    }),
  }),
});

export function createPushRouter(pushService: PushService, config: AppConfig): Router {
  const router = Router();

  router.get('/vapid-public-key', (_req, res) => {
    res.json({
      publicKey: pushService.isEnabled ? pushService.publicKey : null,
      enabled: pushService.isEnabled,
    });
  });

  router.post('/subscribe', async (req, res, next) => {
    try {
      const input = subscribeSchema.parse(req.body);
      let userId: number | null = null;
      const token = extractBearerToken(req.headers.authorization);
      if (token) {
        try {
          userId = verifyAuthToken(token, config.jwtSecret).id;
        } catch {
          // Allow anonymous match wicket subscriptions too
        }
      }

      await pushService.saveSubscription(input.matchId, input.subscription, userId);
      res.status(201).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
