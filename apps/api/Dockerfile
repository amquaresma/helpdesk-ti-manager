# Build a partir da raiz do repositório: docker compose --profile prod up -d --build
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm install --workspace apps/api --include-workspace-root=false && mkdir -p apps/api/node_modules
COPY apps/api apps/api
RUN npm run build -w apps/api

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/drizzle ./apps/api/drizzle
COPY apps/api/package.json ./apps/api/
WORKDIR /app/apps/api
EXPOSE 3000
# A própria API aplica as migrations pendentes ao iniciar
CMD ["node", "dist/main.js"]
