export type RealtimeMessage =
  | { type: 'ball'; matchId: string; seq: number; [key: string]: unknown }
  | { type: 'commentary_update'; matchId: string; seq: number; commentary: string; commentarySource: 'ai' | 'template' }
  | { type: 'chat'; matchId: string; message: Record<string, unknown> }
  | { type: 'leaderboard'; matchId: string; leaderboard: unknown[] }
  | { type: 'prediction_scored'; matchId: string; innings: number; over: number; actualRuns: number; actualBucket: string }
  | { type: 'innings_summary'; matchId: string; loopId: number; innings: number; summary: Record<string, unknown> }
  | { type: 'loop_started'; matchId: string; loopId: number; loopNumber: number }
  | { type: 'presence'; matchId: string; onlineCount: number };

export type MessageHandler = (message: RealtimeMessage) => void;

export interface EventBus {
  publish(matchId: string, message: RealtimeMessage): Promise<void>;
  subscribe(matchId: string, handler: MessageHandler): Promise<() => Promise<void>>;
  close(): Promise<void>;
}

export class InMemoryEventBus implements EventBus {
  private readonly listeners = new Map<string, Set<MessageHandler>>();

  async publish(matchId: string, message: RealtimeMessage): Promise<void> {
    const handlers = this.listeners.get(matchId);
    if (!handlers || handlers.size === 0) return;
    for (const handler of [...handlers]) {
      handler(message);
    }
  }

  async subscribe(matchId: string, handler: MessageHandler): Promise<() => Promise<void>> {
    let set = this.listeners.get(matchId);
    if (!set) {
      set = new Set();
      this.listeners.set(matchId, set);
    }
    set.add(handler);

    return async () => {
      const current = this.listeners.get(matchId);
      if (!current) return;
      current.delete(handler);
      if (current.size === 0) {
        this.listeners.delete(matchId);
      }
    };
  }

  async close(): Promise<void> {
    this.listeners.clear();
  }
}
