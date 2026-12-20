# Stage 1: Build static Next.js frontend
FROM node:22-bookworm-slim AS web-builder
WORKDIR /app/apps/web
COPY apps/web/package*.json ./
RUN npm ci
COPY apps/web/ ./
RUN npm run build

# Stage 2: Lightweight Node 22 runtime with native node:sqlite
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4320
ENV SQLITE_PATH=/app/data/tasker.sqlite
ENV WEB_OUT_DIR=/app/apps/web/out

COPY apps/api/package*.json ./apps/api/
RUN cd apps/api && npm ci --omit=dev

COPY apps/api/src ./apps/api/src
COPY apps/api/public ./apps/api/public
COPY --from=web-builder /app/apps/web/out ./apps/web/out

RUN mkdir -p /app/data

EXPOSE 4320
CMD ["node", "apps/api/src/server.js"]
