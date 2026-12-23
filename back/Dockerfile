FROM node:18-alpine
WORKDIR /app
# Шрифт с кириллицей для PDF-документов (протоколы, дипломы)
RUN apk add --no-cache font-dejavu
COPY package*.json ./
RUN npm install
COPY . .
EXPOSE 3000
CMD ["npm", "start"]