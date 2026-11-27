FROM node:20-bookworm-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY .env.example ./.env.example

ENV PORT=4000
ENV HOST=0.0.0.0
ENV STORAGE_DIR=./storage

EXPOSE 4000

CMD ["node", "src/server.js"]
