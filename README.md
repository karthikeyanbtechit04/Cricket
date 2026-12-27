# Krikbuzz Live

Real-time, mobile-first cricket scoreboard, over predictions, moderated live fan chat, and grounded AI match companion — served as **one service** (React build + `/api` + `/ws` on the same URL).

## Architecture

```mermaid
flowchart LR
  Fans["Mobile & Desktop Fans (PWA)"] -->|HTTPS /api & WSS /ws| App1["Express + ws Server #1"]
  Fans -->|HTTPS /api & WSS /ws| App2["Express + ws Server #2 (optional)"]
  App1 -->|Transactions & Replay| MySQL[("MySQL 8")]
  App2 -->|Transactions & Replay| MySQL
  App1 <-->|Pub/Sub, Rate Limit, Leader Lock| Redis[("Redis (optional)")]
  App2 <-->|Pub/Sub, Rate Limit, Leader Lock| Redis
  App1 -->|Async commentary & Intent routing| LLM["Gemini / Groq (optional)"]
```

- **Save-then-broadcast**: Every ball commits inside a MySQL transaction (`FOR UPDATE`) before publishing to `EventBus` (in-memory or Redis pub/sub).
- **Monotonic sequence & loop isolation**: Demo match `"demo"` emits a ball every `2.5s` and loops forever. `seq` never resets; every ball/prediction belongs to a `loop_id` so stats from different loops never mix.
- **Zero-gap reconnect**: WebSocket subscribes first, buffers live events during the `SELECT ... WHERE seq > ?` replay, emits missed balls in order, flushes buffered balls deduplicated by `seq`, then switches to live.
- **Anti-hallucination AI**: `POST /api/matches/:id/ask` lets the LLM *only* choose a whitelisted intent + validated params. Express runs parameterized SQL and formats the answer directly from DB rows.

## Required API Contract

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | `{"status":"ok"}` |
| `POST` | `/api/auth/signup` | `{email,password,name}` → `{"token","user"}` (always `fan`) |
| `POST` | `/api/auth/login` | `{email,password}` → `{"token","user"}` |
| `GET` | `/api/matches` | Lists matches including live `onlineCount` |
| `GET` | `/api/matches/:id/balls?since=<seq>` | `{"balls":[...]}` strictly after `seq` |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Ball frames contain `"type":"ball"` and increasing integer `"seq"` |
| `POST` | `/api/matches/:id/predictions` | `{innings,over,bucket}` (`"0-5" \| "6-10" \| "11+"`) |
| `GET` | `/api/matches/:id/leaderboard` | Live ranked prediction leaderboard |
| `POST` | `/api/matches/:id/chat` | `{text}` — `429` over 5/10s, `422` if abusive |
| `POST` | `/api/matches/:id/ask` | `{question}` → `{"answer"}` |
| `POST` | `/api/matches/:id/simulate` | Admin-only manual ball advance |

Extra endpoints:
- `GET /api/auth/me`
- `GET /api/matches/:id`
- `GET /api/matches/:id/predictions/me`
- `GET /api/matches/:id/chat`
- `GET /api/matches/:id/summary` (3-highlight innings summaries)
- `GET /api/push/vapid-public-key`, `POST /api/push/subscribe` (wicket Web Push)

## Local Setup

1. **Copy env template** (`.env` is gitignored — never commit it):
   ```bash
   cp .env.example .env
   ```
   Fill in `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
   Optional: `REDIS_URL`, `LLM_PROVIDER=gemini|groq`, `LLM_API_KEY`, `LLM_MODEL`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`.

2. **Install & build**:
   ```bash
   npm install
   npm run build
   ```

3. **Run migrations & start** (server also runs migrations & seeds admin automatically on boot):
   ```bash
   npm start
   ```
   Open `http://localhost:3000`.

4. **Development mode** (hot reload):
   ```bash
   npm run dev:server   # API + WS on :3000
   npm run dev:client   # Vite dev server on :5173 (proxies /api and /ws to :3000)
   ```

## Tests & Load Test

```bash
# Typecheck all workspaces
npm run typecheck

# Unit + contract tests (Vitest + Supertest; contract tests use TEST_DB_NAME)
npm test

# 50-client WebSocket load test + reconnect replay verification
BASE_URL=http://127.0.0.1:3000 \
ADMIN_EMAIL=admin@krikbuzz.live \
ADMIN_PASSWORD=your-admin-password \
npm run load-test
```

## Docker (Single Service or 2-Instance Redis Demo)

```bash
# Single image build
docker build -t krikbuzz-live .
docker run -p 3000:3000 --env-file .env krikbuzz-live

# Full local stack: MySQL 8 + Redis + 2 app instances (only 1 runs the simulator)
docker compose up --build
```

## Free Deployment Guide & Warnings

Suggested free pair:
- **App host**: Render (Free Web Service) or Koyeb (Free Eco Web Service) using the included `Dockerfile`.
- **Hosted MySQL**: Aiven for MySQL Free Tier or TiDB Serverless Free Tier (set `DATABASE_URL` and `DB_SSL=true`).
- **Optional Redis**: Upstash Redis Free Tier (`REDIS_URL=rediss://...`).

Steps:
1. Provision a MySQL 8 database and copy its TLS connection string into `DATABASE_URL` (with `DB_SSL=true`).
2. Create a Docker Web Service pointing to this repo; set env vars: `NODE_ENV=production`, `DATABASE_URL`, `DB_SSL=true`, `JWT_SECRET` (random 32+ chars), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optional `LLM_API_KEY` / `LLM_PROVIDER` / `LLM_MODEL` / `REDIS_URL`.
3. Health check path: `/api/health`. Deploy!

> **Important Free-Tier Sleep & Limit Warnings**
> - **Render / Koyeb sleep limits**: Free web services spin down after ~15 minutes of inactivity. The next request takes **30–60 s cold start**, which pauses the in-process `"demo"` simulator and drops active WebSocket connections until it wakes up. (Once awake, clients automatically reconnect and catch up via `?since=<seq>`.)
> - **Database connection limits**: Free hosted MySQL tiers often cap simultaneous connections (~5–25). Keep `DB_CONNECTION_LIMIT=5` or `10` on free plans.
> - **LLM free quotas**: Gemini/Groq free tiers rate-limit requests per minute. Krikbuzz Live never blocks the ball feed if rate-limited — it uses deterministic template commentary, local moderation fallback, and keyword intent fallback automatically.
# Cricket
