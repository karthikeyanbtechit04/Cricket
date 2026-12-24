import { Redis } from 'ioredis';
import type { EventBus, MessageHandler, RealtimeMessage } from './eventBus.js';

const CHANNEL_PREFIX = 'krikbuzz:match:';

export class RedisEventBus implements EventBus {
  private readonly pub: Redis;
  private readonly sub: Redis;
  private readonly listeners = new Map<string, Set<MessageHandler>>();

  constructor(redisUrl: string) {
    this.pub = new Redis(redisUrl, { maxRetriesPerRequest: 3, lazyConnect: false });
    this.sub = new Redis(redisUrl, { maxRetriesPerRequest: 3, lazyConnect: false });

    this.sub.on('message', (channel, payload) => {
      if (!channel.startsWith(CHANNEL_PREFIX)) return;
      const matchId = channel.slice(CHANNEL_PREFIX.length);
      const handlers = this.listeners.get(matchId);
      if (!handlers || handlers.size === 0) return;

      try {
        const message = JSON.parse(payload) as RealtimeMessage;
        for (const handler of [...handlers]) {
          handler(message);
        }
      } catch {
        // Ignore malformed pub/sub payload
      }
    });
  }

  get publisherClient(): Redis {
    return this.pub;
  }

  async publish(matchId: string, message: RealtimeMessage): Promise<void> {
    await this.pub.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(message));
  }

  async subscribe(matchId: string, handler: MessageHandler): Promise<() => Promise<void>> {
    let set = this.listeners.get(matchId);
    const firstListener = !set;
    if (!set) {
      set = new Set();
      this.listeners.set(matchId, set);
    }
    set.add(handler);

    if (firstListener) {
      await this.sub.subscribe(`${CHANNEL_PREFIX}${matchId}`);
    }

    return async () => {
      const current = this.listeners.get(matchId);
      if (!current) return;
      current.delete(handler);
      if (current.size === 0) {
        this.listeners.delete(matchId);
        await this.sub.unsubscribe(`${CHANNEL_PREFIX}${matchId}`);
      }
    };
  }

  async close(): Promise<void> {
    this.listeners.clear();
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}
