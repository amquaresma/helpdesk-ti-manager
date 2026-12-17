#!/usr/bin/env bash
# Roda uma vez quando o Codespace é criado.
set -e

# Cria os .env a partir dos exemplos, sem sobrescrever os que já existem
[ -f .env ] || cp .env.example .env
[ -f apps/api/.env ] || cp apps/api/.env.example apps/api/.env

npm install

echo ""
echo "Pronto! Agora rode, cada um num terminal:"
echo "  npm run db:up"
echo "  npm run dev:api"
echo "  npm run dev:web"
