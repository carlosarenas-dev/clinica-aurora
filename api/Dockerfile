# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
# `prisma generate` (postinstall) exige la variable aunque no se conecte.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci
COPY . .
RUN npm run build

# Migraciones y datos de demostración: necesita las herramientas de desarrollo (prisma, tsx).
FROM build AS tools
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production STORAGE_DIR=/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force && mkdir /data && chown node:node /data
COPY --from=build /app/dist ./dist
USER node
VOLUME /data
EXPOSE 3000
CMD ["node", "dist/main.js"]
