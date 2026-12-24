import { describe, expect, it, vi } from 'vitest';
import type { LlmClient } from '../src/ai/llmClient.js';
import {
  checkLocalBlocklist,
  moderateChatMessage,
} from '../src/services/moderationService.js';
import { InMemoryRateLimiter } from '../src/services/rateLimiter.js';

describe('Chat rate limiter & moderation unit tests', () => {
  it('allows 5 messages per 10 s sliding window and blocks the 6th with retryAfter', async () => {
    let now = 1_000_000;
    const limiter = new InMemoryRateLimiter(5, 10_000, () => now);

    for (let i = 0; i < 5; i++) {
      const r = await limiter.consume('chat:1');
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(4 - i);
      now += 1000;
    }

    // At t=+5s, 6th message is blocked
    const blocked = await limiter.consume('chat:1');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // Different user is unaffected
    const other = await limiter.consume('chat:2');
    expect(other.allowed).toBe(true);

    // After oldest message exits the 10s window, user can post again
    now += 6000;
    const recovered = await limiter.consume('chat:1');
    expect(recovered.allowed).toBe(true);
  });

  it('blocks abusive text and simple obfuscations locally while allowing banter', () => {
    expect(checkLocalBlocklist('What a monster SIX!').allowed).toBe(true);
    expect(checkLocalBlocklist('Bowler got smashed that over!').allowed).toBe(true);
    expect(checkLocalBlocklist('That was fucking awful').allowed).toBe(false);
    expect(checkLocalBlocklist('f u c k').allowed).toBe(false);
    expect(checkLocalBlocklist('sh1t umpiring').allowed).toBe(false);
    expect(checkLocalBlocklist('go kill yourself').allowed).toBe(false);
  });

  it('uses LLM moderation when configured and falls back cleanly on LLM failure', async () => {
    const blockingLlm: LlmClient = {
      isConfigured: true,
      provider: 'groq',
      model: 'mock',
      generate: vi.fn().mockResolvedValue('{"allowed":false,"reason":"Harassment"}'),
    };
    const res1 = await moderateChatMessage('you are completely worthless loser', blockingLlm);
    expect(res1.allowed).toBe(false);
    expect(res1.source).toBe('llm');

    const failingLlm: LlmClient = {
      isConfigured: true,
      provider: 'gemini',
      model: 'mock',
      generate: vi.fn().mockRejectedValue(new Error('timeout')),
    };
    const res2 = await moderateChatMessage('Great bowling spell!', failingLlm);
    expect(res2.allowed).toBe(true);
    expect(res2.source).toBe('local-fallback');

    const res3 = await moderateChatMessage('you asshole', failingLlm);
    expect(res3.allowed).toBe(false);
    expect(res3.source).toBe('local');
  });
});
