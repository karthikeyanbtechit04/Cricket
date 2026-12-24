import type { Redis } from 'ioredis';
import type { RateLimiter, RateLimitResult } from './rateLimiter.js';

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local max_req = tonumber(ARGV[3])
local member = ARGV[4]

redis.call("ZREMRANGEBYSCORE", key, "-inf", now - window)
local count = redis.call("ZCARD", key)

if count >= max_req then
  local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
  local retry_ms = window
  if oldest[2] then
    retry_ms = math.max(100, (tonumber(oldest[2]) + window) - now)
  end
  return {0, 0, retry_ms}
end

redis.call("ZADD", key, now, member)
redis.call("PEXPIRE", key, window + 1000)
return {1, max_req - count - 1, 0}
`;

export class RedisRateLimiter implements RateLimiter {
  constructor(
    private readonly redis: Redis,
    private readonly maxRequests = 5,
    private readonly windowMs = 10_000
  ) {}

  async consume(key: string): Promise<RateLimitResult> {
    const now = Date.now();
    const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
    const result = (await this.redis.eval(
      SLIDING_WINDOW_SCRIPT,
      1,
      `krikbuzz:rl:${key}`,
      String(now),
      String(this.windowMs),
      String(this.maxRequests),
      member
    )) as [number, number, number];

    const allowed = Number(result[0]) === 1;
    const remaining = Number(result[1]);
    const retryAfterSeconds = allowed ? 0 : Math.ceil(Number(result[2]) / 1000);
    return { allowed, remaining, retryAfterSeconds };
  }
}
