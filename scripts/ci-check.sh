#!/usr/bin/env bash
# Instala o que está nos lockfiles e corre todas as verificações dos dois projetos.
# Usado antes de publicar uma atualização automática de dependências.
set -euo pipefail

raiz=$(cd "$(dirname "$0")/.." && pwd)
export DATABASE_URL=${DATABASE_URL:-postgresql://ci:ci@localhost:5432/ci}

cd "$raiz/backend"
npm ci --no-audit --no-fund
npx prisma validate
npx prisma generate
npx tsc --noEmit
npm run lint
npx jest --silent
npm run build

cd "$raiz/frontend"
npm ci --no-audit --no-fund
npx tsc --noEmit
npm run lint
npm run build
