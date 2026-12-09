#!/bin/sh
set -e

# Existing rows are made to fit the unique keys first; if that fails, `set -e` stops here, before the schema.
echo "⏳ Preparing existing data..."
node prisma/pre-push.js

echo "⏳ Syncing database schema..."
npx prisma db push --accept-data-loss

echo "✅ Schema sync complete. Starting server..."
exec node dist/main
