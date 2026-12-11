FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY src ./src
COPY public ./public
RUN mkdir -p /data
ENV SQLITE_PATH=/data/leyla.sqlite
EXPOSE 3000
CMD ["node", "src/server.js"]
