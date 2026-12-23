# --- Этап 1: Сборка ---
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# --- Этап 2: Раздача статики, HTTPS и прокси /api (Caddy) ---
FROM caddy:2-alpine
# Копируем собранные файлы из первого этапа
COPY --from=builder /app/dist /srv
# Конфиг Caddy: сертификат, заголовки безопасности, проксирование на backend
COPY Caddyfile /etc/caddy/Caddyfile
