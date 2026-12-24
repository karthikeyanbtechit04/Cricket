import crypto from 'node:crypto';
import type { Redis } from 'ioredis';

const RENEW_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("PEXPIRE", KEYS[1], ARGV[2])
else
  return 0
end
`;

const RELEASE_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
else
  return 0
end
`;

export interface LeaderLock {
  readonly instanceId: string;
  tryAcquireOrRenew(): Promise<boolean>;
  release(): Promise<void>;
}

/**
 * Ensures only ONE server instance runs the match simulator when horizontally scaled
 * behind Redis pub/sub.
 */
export function createRedisLeaderLock(
  redis: Redis,
  lockKey: string,
  ttlMs = 6000
): LeaderLock {
  const instanceId = crypto.randomUUID();

  return {
    instanceId,

    async tryAcquireOrRenew(): Promise<boolean> {
      const renewed = Number(
        await redis.eval(RENEW_SCRIPT, 1, lockKey, instanceId, String(ttlMs))
      );
      if (renewed === 1) return true;

      const acquired = await redis.set(lockKey, instanceId, 'PX', ttlMs, 'NX');
      return acquired === 'OK';
    },

    async release(): Promise<void> {
      await redis.eval(RELEASE_SCRIPT, 1, lockKey, instanceId);
    },
  };
}
