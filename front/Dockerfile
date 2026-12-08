# --- Этап 1: Сборка ---
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# --- Этап 2: Раздача статики ---
FROM nginx:alpine
# Копируем собранные файлы из первого этапа
COPY --from=builder /app/dist /usr/share/nginx/html
# Копируем конфиг Nginx (создадим ниже)
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
