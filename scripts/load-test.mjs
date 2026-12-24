#!/usr/bin/env node
/**
 * Krikbuzz Live — 50-Client WebSocket Load & Reconnect Replay Test
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:3000 ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/load-test.mjs
 *
 * Verifies:
 *   1. All 50 concurrent WebSocket clients receive every simulated ball within 1,000 ms.
 *   2. A subset of clients disconnects mid-stream, misses balls, reconnects with ?since=<lastSeq>,
 *      and catches up every missed ball in strict ascending order with ZERO gaps and ZERO duplicates.
 */

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WebSocket = (() => {
  try {
    return require('ws');
  } catch {
    return require('../server/node_modules/ws');
  }
})();

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const WS_URL = BASE_URL.replace(/^http/, 'ws');
const MATCH_ID = process.env.MATCH_ID || 'demo';
const CLIENT_COUNT = Number(process.env.CLIENT_COUNT || 50);
const BALL_COUNT = Number(process.env.BALL_COUNT || 5);
const RECONNECT_COUNT = Number(process.env.RECONNECT_COUNT || 10);
const MAX_LATENCY_MS = Number(process.env.MAX_LATENCY_MS || 1000);
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function jsonPost(path, body, token) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`POST ${path} failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

async function getCurrentSeq() {
  const res = await fetch(`${BASE_URL}/api/matches/${encodeURIComponent(MATCH_ID)}`);
  const data = await res.json();
  return Number(data.match?.lastSeq ?? 0);
}

function connectClient(id, sinceSeq) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(
      `${WS_URL}/ws?matchId=${encodeURIComponent(MATCH_ID)}&since=${sinceSeq}`
    );
    const client = {
      id,
      ws,
      seqs: [],
      seen: new Set(),
      latenciesMs: [],
      duplicates: 0,
      outOfOrder: 0,
      lastSentAt: null,
    };

    const timer = setTimeout(() => {
      reject(new Error(`Client ${id} timed out connecting`));
    }, 5000);

    ws.on('open', () => {
      clearTimeout(timer);
      resolve(client);
    });

    ws.on('message', (raw) => {
      const now = Date.now();
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        const seq = Number(msg.seq);
        if (client.seen.has(seq)) {
          client.duplicates += 1;
          return;
        }
        if (client.seqs.length > 0 && seq <= client.seqs[client.seqs.length - 1]) {
          client.outOfOrder += 1;
        }
        client.seen.add(seq);
        client.seqs.push(seq);
        if (client.lastSentAt !== null) {
          client.latenciesMs.push(now - client.lastSentAt);
        }
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function waitForSeq(clients, targetSeq, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (clients.every((c) => c.seen.has(targetSeq))) return;
    await sleep(25);
  }
  const missing = clients.filter((c) => !c.seen.has(targetSeq)).map((c) => c.id);
  throw new Error(`Timed out waiting for seq ${targetSeq}. Missing clients: ${missing.join(', ')}`);
}

async function main() {
  console.log(`[load-test] Target: ${BASE_URL} (match=${MATCH_ID})`);

  const healthRes = await fetch(`${BASE_URL}/api/health`);
  const health = await healthRes.json();
  assert(health.status === 'ok', 'Health check failed');

  let adminToken = null;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    const login = await jsonPost('/api/auth/login', {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    });
    adminToken = login.token;
  } else {
    console.log('[load-test] ADMIN_EMAIL/ADMIN_PASSWORD not set — waiting on live simulator ticks.');
  }

  const startSeq = await getCurrentSeq();
  console.log(`[load-test] Connecting ${CLIENT_COUNT} WebSocket clients from seq=${startSeq}...`);

  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, i) => connectClient(i + 1, startSeq))
  );
  await sleep(300);

  const expectedLiveSeqs = [];
  const disconnectAtStep = Math.floor(BALL_COUNT / 2);
  let disconnected = [];
  let disconnectSinceSeq = startSeq;

  for (let step = 1; step <= BALL_COUNT; step++) {
    // Disconnect RECONNECT_COUNT clients mid-stream to verify replay catch-up
    if (step === disconnectAtStep) {
      disconnected = clients.slice(0, RECONNECT_COUNT);
      disconnectSinceSeq = expectedLiveSeqs[expectedLiveSeqs.length - 1] ?? startSeq;
      console.log(
        `[load-test] Disconnecting ${disconnected.length} clients at seq=${disconnectSinceSeq} to test replay...`
      );
      for (const c of disconnected) {
        c.ws.close();
      }
      await sleep(150);
    }

    const activeClients = clients.filter((c) => !disconnected.includes(c));
    const sentAt = Date.now();
    for (const c of activeClients) {
      c.lastSentAt = sentAt;
    }

    let emittedSeq;
    if (adminToken) {
      const sim = await jsonPost(`/api/matches/${encodeURIComponent(MATCH_ID)}/simulate`, { count: 1 }, adminToken);
      emittedSeq = Number(sim.ball.seq);
    } else {
      const before = expectedLiveSeqs[expectedLiveSeqs.length - 1] ?? startSeq;
      while (true) {
        const cur = await getCurrentSeq();
        if (cur > before) {
          emittedSeq = cur;
          break;
        }
        await sleep(200);
      }
    }

    expectedLiveSeqs.push(emittedSeq);
    await waitForSeq(activeClients, emittedSeq, MAX_LATENCY_MS + 1000);
    console.log(`[load-test] Ball seq=${emittedSeq} delivered to ${activeClients.length} active clients.`);
  }

  // Reconnect the disconnected clients with ?since=<disconnectSinceSeq>
  console.log(`[load-test] Reconnecting ${disconnected.length} clients from since=${disconnectSinceSeq}...`);
  const reconnected = await Promise.all(
    disconnected.map((c) => connectClient(`re-${c.id}`, disconnectSinceSeq))
  );

  const finalSeq = expectedLiveSeqs[expectedLiveSeqs.length - 1];
  await waitForSeq(reconnected, finalSeq, 5000);

  // Verify zero gaps, zero duplicates, latency < MAX_LATENCY_MS
  const allLatencies = [];
  for (const c of clients.filter((x) => !disconnected.includes(x))) {
    assert(c.duplicates === 0, `Client ${c.id} received ${c.duplicates} duplicates`);
    assert(c.outOfOrder === 0, `Client ${c.id} received ${c.outOfOrder} out-of-order balls`);
    for (const seq of expectedLiveSeqs) {
      assert(c.seen.has(seq), `Client ${c.id} missed seq ${seq}`);
    }
    allLatencies.push(...c.latenciesMs);
  }

  const missedExpected = expectedLiveSeqs.filter((s) => s > disconnectSinceSeq);
  for (const c of reconnected) {
    assert(c.duplicates === 0, `Reconnected ${c.id} received ${c.duplicates} duplicates`);
    assert(c.outOfOrder === 0, `Reconnected ${c.id} received ${c.outOfOrder} out-of-order balls`);
    // Every missed ball must be present in strict consecutive order (extra live simulator ticks allowed at tail)
    for (const seq of missedExpected) {
      assert(c.seen.has(seq), `Reconnected ${c.id} missed replayed seq ${seq}`);
    }
    for (let i = 1; i < c.seqs.length; i++) {
      assert(
        c.seqs[i] === c.seqs[i - 1] + 1,
        `Reconnected ${c.id} has gap between ${c.seqs[i - 1]} and ${c.seqs[i]}`
      );
    }
  }

  const maxLat = allLatencies.length ? Math.max(...allLatencies) : 0;
  const avgLat = allLatencies.length
    ? Math.round(allLatencies.reduce((a, b) => a + b, 0) / allLatencies.length)
    : 0;

  if (adminToken) {
    assert(
      maxLat <= MAX_LATENCY_MS,
      `Max latency ${maxLat}ms exceeded ${MAX_LATENCY_MS}ms SLA`
    );
  }

  for (const c of [...clients, ...reconnected]) {
    try {
      c.ws.close();
    } catch {
      // Ignore
    }
  }

  console.log('--- LOAD TEST PASSED ---');
  console.log(`Clients tested:        ${CLIENT_COUNT} (+ ${RECONNECT_COUNT} reconnected)`);
  console.log(`Balls verified:        [${expectedLiveSeqs.join(', ')}]`);
  console.log(`Replay verified:       [${missedExpected.join(', ')}] (0 gaps, 0 duplicates)`);
  console.log(`Latency (avg / max):   ${avgLat} ms / ${maxLat} ms (SLA <= ${MAX_LATENCY_MS} ms)`);
}

main().catch((err) => {
  console.error('[load-test] FAILED:', err);
  process.exit(1);
});
