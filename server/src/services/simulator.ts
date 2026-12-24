import type { Pool } from 'mysql2/promise';
import type { EventBus } from '../realtime/eventBus.js';
import { advanceMatchBall, type AdvanceBallHooks } from './matchService.js';

export interface SimulatorOptions {
  pool: Pool;
  eventBus: EventBus;
  matchId: string;
  intervalMs: number;
  hooks?: AdvanceBallHooks;
  shouldTick?: () => Promise<boolean>;
}

export interface MatchSimulator {
  start(): void;
  stop(): void;
  isRunning(): boolean;
}

export function createMatchSimulator(options: SimulatorOptions): MatchSimulator {
  const { pool, eventBus, matchId, intervalMs, hooks, shouldTick } = options;
  let timer: NodeJS.Timeout | null = null;
  let inFlight = false;

  const tick = async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      if (shouldTick) {
        const allowed = await shouldTick();
        if (!allowed) return;
      }
      await advanceMatchBall(pool, matchId, eventBus, hooks);
    } catch (err) {
      console.error(`[simulator] Tick failed for match '${matchId}':`, err);
    } finally {
      inFlight = false;
    }
  };

  return {
    start() {
      if (timer) return;
      timer = setInterval(() => {
        void tick();
      }, intervalMs);
      timer.unref?.();
    },
    stop() {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    },
    isRunning() {
      return timer !== null;
    },
  };
}
