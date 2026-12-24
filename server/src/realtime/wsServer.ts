import type http from 'node:http';
import type { Pool } from 'mysql2/promise';
import { WebSocket, WebSocketServer } from 'ws';
import type { EventBus, RealtimeMessage } from './eventBus.js';
import { getBallsSince, getMatchById, type BallDTO } from '../services/matchService.js';

export type ClientState = 'replaying' | 'live';

export interface ReplaySink {
  send(payload: RealtimeMessage): void;
}

/**
 * Gap-free, duplicate-free per-connection delivery state machine:
 * 1. Starts in `replaying` with `lastSentSeq = sinceSeq`.
 * 2. Live ball broadcasts arriving during the DB query are buffered in memory.
 * 3. `completeReplay(dbBalls)` sends every missed DB ball strictly ascending,
 *    then flushes buffered live balls where `seq > lastSentSeq`, and flips to `live`.
 * 4. In `live`, every ball checks `seq > lastSentSeq` so duplicates are impossible.
 */
export class ReplaySession {
  private state: ClientState = 'replaying';
  private lastSentSeq: number;
  private buffer: RealtimeMessage[] = [];

  constructor(
    sinceSeq: number,
    private readonly sink: ReplaySink
  ) {
    this.lastSentSeq = Number.isFinite(sinceSeq) && sinceSeq > 0 ? Math.floor(sinceSeq) : 0;
  }

  get currentState(): ClientState {
    return this.state;
  }

  get cursorSeq(): number {
    return this.lastSentSeq;
  }

  handleIncoming(message: RealtimeMessage): void {
    if (this.state === 'replaying') {
      this.buffer.push(message);
      return;
    }
    this.deliver(message);
  }

  completeReplay(dbBalls: BallDTO[]): void {
    const sorted = [...dbBalls].sort((a, b) => a.seq - b.seq);
    for (const ball of sorted) {
      this.deliver({ ...ball });
    }

    // Drain any live events buffered during DB replay, sorting ball events by seq
    const pending = this.buffer;
    this.buffer = [];

    const pendingBalls = pending
      .filter((m): m is Extract<RealtimeMessage, { type: 'ball' }> => m.type === 'ball')
      .sort((a, b) => a.seq - b.seq);
    const pendingOthers = pending.filter((m) => m.type !== 'ball');

    for (const ball of pendingBalls) {
      this.deliver(ball);
    }
    for (const other of pendingOthers) {
      this.deliver(other);
    }

    this.state = 'live';
  }

  private deliver(message: RealtimeMessage): void {
    if (message.type === 'ball') {
      if (message.seq <= this.lastSentSeq) return;
      this.lastSentSeq = message.seq;
    }
    this.sink.send(message);
  }
}

interface TrackedClient {
  ws: WebSocket;
  matchId: string;
  isAlive: boolean;
  session: ReplaySession;
}

export interface MatchWebSocketServer {
  getOnlineCount(matchId: string): number;
  getTotalOnlineCount(): number;
  broadcastPresence(matchId: string): Promise<void>;
  close(): Promise<void>;
}

export interface WsServerOptions {
  server: http.Server;
  pool: Pool;
  eventBus: EventBus;
  heartbeatIntervalMs?: number;
  path?: string;
}

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachWebSocketServer(options: WsServerOptions): MatchWebSocketServer {
  const { server, pool, eventBus } = options;
  const wsPath = options.path ?? '/ws';
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? 25000;

  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map<string, Set<TrackedClient>>();
  const subscriptions = new Map<string, () => Promise<void>>();
  const subscribingPromises = new Map<string, Promise<void>>();

  async function ensureRoomSubscription(matchId: string): Promise<void> {
    if (subscriptions.has(matchId)) return;
    const inflight = subscribingPromises.get(matchId);
    if (inflight) {
      await inflight;
      return;
    }

    const promise = (async () => {
      const unsubscribe = await eventBus.subscribe(matchId, (message) => {
        const room = rooms.get(matchId);
        if (!room || room.size === 0) return;
        for (const client of [...room]) {
          client.session.handleIncoming(message);
        }
      });
      subscriptions.set(matchId, unsubscribe);
    })();

    subscribingPromises.set(matchId, promise);
    try {
      await promise;
    } finally {
      subscribingPromises.delete(matchId);
    }
  }

  function getOnlineCount(matchId: string): number {
    return rooms.get(matchId)?.size ?? 0;
  }

  function getTotalOnlineCount(): number {
    let total = 0;
    for (const room of rooms.values()) {
      total += room.size;
    }
    return total;
  }

  async function broadcastPresence(matchId: string): Promise<void> {
    const count = getOnlineCount(matchId);
    await eventBus.publish(matchId, {
      type: 'presence',
      matchId,
      onlineCount: count,
    });
  }

  async function cleanupRoomIfEmpty(matchId: string): Promise<void> {
    const room = rooms.get(matchId);
    if (room && room.size > 0) return;
    rooms.delete(matchId);
    const unsub = subscriptions.get(matchId);
    if (unsub) {
      subscriptions.delete(matchId);
      await unsub();
    }
  }

  const onUpgrade = (req: http.IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      if (url.pathname !== wsPath) {
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  };

  server.on('upgrade', onUpgrade);

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const matchId = (url.searchParams.get('matchId') ?? 'demo').trim() || 'demo';
    const sinceParam = url.searchParams.get('since');
    const sinceSeq = sinceParam !== null ? Number(sinceParam) : 0;

    const session = new ReplaySession(sinceSeq, {
      send: (payload) => safeSend(ws, payload),
    });

    const client: TrackedClient = {
      ws,
      matchId,
      isAlive: true,
      session,
    };

    let room = rooms.get(matchId);
    if (!room) {
      room = new Set();
      rooms.set(matchId, room);
    }
    room.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('close', () => {
      const currentRoom = rooms.get(matchId);
      if (currentRoom) {
        currentRoom.delete(client);
      }
      void broadcastPresence(matchId).then(() => cleanupRoomIfEmpty(matchId));
    });

    ws.on('error', () => {
      ws.terminate();
    });

    // Subscribe FIRST so live balls broadcast during DB replay are buffered (zero gaps)
    void (async () => {
      try {
        await ensureRoomSubscription(matchId);
        const match = await getMatchById(pool, matchId);
        if (!match) {
          safeSend(ws, { type: 'error', error: `Match '${matchId}' not found` });
          ws.close(1008, 'Match not found');
          return;
        }

        safeSend(ws, {
          type: 'snapshot',
          match,
          onlineCount: getOnlineCount(matchId),
          serverTime: new Date().toISOString(),
        });

        const missedBalls = await getBallsSince(pool, matchId, sinceSeq);
        session.completeReplay(missedBalls);

        await broadcastPresence(matchId);
      } catch (err) {
        console.error('[ws] Error initializing connection:', err);
        safeSend(ws, { type: 'error', error: 'Failed to initialize live stream' });
        ws.close(1011, 'Server error');
      }
    })();
  });

  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of [...room]) {
        if (!client.isAlive) {
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }
  }, heartbeatIntervalMs);

  heartbeat.unref?.();

  return {
    getOnlineCount,
    getTotalOnlineCount,
    broadcastPresence,
    async close(): Promise<void> {
      clearInterval(heartbeat);
      server.off('upgrade', onUpgrade);
      for (const unsub of subscriptions.values()) {
        await unsub();
      }
      subscriptions.clear();
      rooms.clear();
      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });
    },
  };
}
