FROM node:20-slim

WORKDIR /app

COPY embeddings-service/package*.json ./
RUN npm ci

COPY embeddings-service ./

EXPOSE 8001

CMD ["node", "src/index.js"]
