export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  consume(key: string): Promise<RateLimitResult>;
}

/**
 * Sliding-window in-memory rate limiter (used when REDIS_URL is not configured).
 * Default: max 5 messages per 10,000 ms per user.
 */
export class InMemoryRateLimiter implements RateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly maxRequests = 5,
    private readonly windowMs = 10_000,
    private readonly nowFn: () => number = () => Date.now()
  ) {}

  async consume(key: string): Promise<RateLimitResult> {
    const now = this.nowFn();
    const cutoff = now - this.windowMs;
    const existing = this.buckets.get(key) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      const oldest = active[0];
      const retryAfterMs = Math.max(100, oldest + this.windowMs - now);
      this.buckets.set(key, active);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    active.push(now);
    this.buckets.set(key, active);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterSeconds: 0,
    };
  }
}
