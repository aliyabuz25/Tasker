FROM node:22-alpine AS web-build
WORKDIR /web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci
COPY apps/web ./
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci --omit=dev
COPY apps/api/src ./src
COPY apps/api/public ./public
COPY --from=web-build /web/out /web/out
RUN mkdir -p /data
ENV SQLITE_PATH=/data/leyla.sqlite
ENV WEB_OUT_DIR=/web/out
EXPOSE 3000
CMD ["node", "src/server.js"]
