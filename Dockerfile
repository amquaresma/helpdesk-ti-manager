# Imagem única para a nuvem (Render, Koyeb, Fly…): a API entrega o front no mesmo endereço.
# Na instalação própria com docker compose continuam valendo apps/api/Dockerfile e apps/web/Dockerfile.
FROM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm install --workspace apps/web --include-workspace-root=false
COPY apps/web apps/web
RUN npm run build -w apps/web

FROM node:22-alpine AS api
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm install --workspace apps/api --include-workspace-root=false && mkdir -p apps/api/node_modules
COPY apps/api apps/api
RUN npm run build -w apps/api

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    WEB_DIR=/app/apps/web/dist \
    NODE_OPTIONS=--max-old-space-size=384 \
    UPLOADS_DIR=/tmp/uploads
COPY --from=api /app/node_modules ./node_modules
COPY --from=api /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=api /app/apps/api/dist ./apps/api/dist
COPY --from=api /app/apps/api/drizzle ./apps/api/drizzle
COPY apps/api/package.json ./apps/api/
COPY --from=web /app/apps/web/dist ./apps/web/dist
WORKDIR /app/apps/api
USER node
EXPOSE 3000
# A API aplica as migrations pendentes ao iniciar
CMD ["node", "dist/main.js"]
