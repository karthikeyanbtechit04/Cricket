# Krikbuzz Live — Multi-stage single-service Docker build
# Serves React build, REST API (/api) and WebSockets (/ws) on ONE port.

FROM node:22-alpine AS builder
WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm ci

# Copy source code and SQL migrations
COPY sql ./sql
COPY server ./server
COPY client ./client

# Build React frontend (client/dist) and TypeScript server (server/dist)
RUN npm run build

# ---- Production Runtime ----
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm ci --omit=dev --workspace=server

COPY --from=builder /app/sql ./sql
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server/dist/index.js"]
