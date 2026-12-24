import type { Pool, RowDataPacket } from 'mysql2/promise';
import * as webpush from 'web-push';
import type { AppConfig } from '../config.js';
import type { BallDTO } from '../services/matchService.js';

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

interface PushSubRow extends RowDataPacket {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushService {
  readonly isEnabled: boolean;
  readonly publicKey: string | null;
  saveSubscription(
    matchId: string,
    sub: PushSubscriptionInput,
    userId?: number | null
  ): Promise<void>;
  notifyWicket(ball: BallDTO): Promise<void>;
}

export function createPushService(
  pool: Pool,
  config: Pick<AppConfig, 'vapidPublicKey' | 'vapidPrivateKey' | 'vapidSubject'>
): PushService {
  const publicKey = config.vapidPublicKey?.trim() || null;
  const privateKey = config.vapidPrivateKey?.trim() || null;
  const subject = config.vapidSubject?.trim() || 'mailto:admin@krikbuzz.live';
  const isEnabled = Boolean(publicKey && privateKey);

  if (isEnabled && publicKey && privateKey) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
    } catch {
      // Invalid VAPID key format should not crash server startup
    }
  }

  return {
    isEnabled,
    publicKey,

    async saveSubscription(
      matchId: string,
      sub: PushSubscriptionInput,
      userId: number | null = null
    ): Promise<void> {
      await pool.query(
        `INSERT INTO push_subscriptions (user_id, match_id, endpoint, p256dh, auth)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           user_id = COALESCE(VALUES(user_id), user_id),
           match_id = VALUES(match_id),
           p256dh = VALUES(p256dh),
           auth = VALUES(auth)`,
        [userId, matchId, sub.endpoint, sub.keys.p256dh, sub.keys.auth]
      );
    },

    async notifyWicket(ball: BallDTO): Promise<void> {
      if (!isEnabled || !ball.isWicket) return;

      const [rows] = await pool.query<PushSubRow[]>(
        'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE match_id = ?',
        [ball.matchId]
      );
      if (rows.length === 0) return;

      const payload = JSON.stringify({
        title: `WICKET! ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}`,
        body: `${ball.dismissedBatter ?? ball.batter} out (${ball.wicketType ?? 'wicket'}) off ${ball.bowler} at ${ball.overs} ov.`,
        url: '/',
        tag: `wicket-${ball.matchId}-${ball.seq}`,
      });

      await Promise.allSettled(
        rows.map(async (row) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: row.endpoint,
                keys: {
                  p256dh: row.p256dh,
                  auth: row.auth,
                },
              },
              payload
            );
          } catch (err) {
            const statusCode =
              typeof err === 'object' && err !== null && 'statusCode' in err
                ? Number((err as { statusCode?: number }).statusCode)
                : 0;
            if (statusCode === 404 || statusCode === 410) {
              await pool.query('DELETE FROM push_subscriptions WHERE id = ?', [row.id]);
            }
          }
        })
      );
    },
  };
}
