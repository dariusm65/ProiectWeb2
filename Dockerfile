# syntax=docker/dockerfile:1

# Stage 1: Install workspace dependencies and compile frontend + backend
FROM node:22-bookworm-slim AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY backend/package.json backend/tsconfig.json backend/tsconfig.build.json ./backend/
COPY frontend/package.json frontend/tsconfig.json frontend/vite.config.ts ./frontend/

RUN npm ci

COPY backend/src ./backend/src
COPY backend/migrations ./backend/migrations
COPY data/processed/bucharest-buildings.json ./data/processed/bucharest-buildings.json
COPY frontend/index.html ./frontend/index.html
COPY frontend/public ./frontend/public
COPY frontend/src ./frontend/src

RUN npm run build && npm prune --omit=dev

# Stage 2: Minimal non-root production runtime
FROM node:22-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV UPLOADS_DIR=/app/uploads

COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/backend/package.json ./backend/package.json
COPY --from=builder --chown=node:node /app/backend/dist ./backend/dist
COPY --from=builder --chown=node:node /app/backend/migrations ./backend/migrations
COPY --from=builder --chown=node:node /app/data/processed/bucharest-buildings.json ./data/processed/bucharest-buildings.json
COPY --from=builder --chown=node:node /app/frontend/dist ./frontend/dist

RUN mkdir -p /app/uploads && chown -R node:node /app/uploads

USER node

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "backend/dist/index.js"]
