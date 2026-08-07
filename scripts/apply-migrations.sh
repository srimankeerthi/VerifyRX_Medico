#!/usr/bin/env bash
# Apply VerifyRX repair migration to the linked remote database.
#
# Requires ONE of:
#   SUPABASE_DB_PASSWORD   (Database settings → Database password)
#   DATABASE_URL           (full postgres URL)
#   SUPABASE_ACCESS_TOKEN  (then uses: npx supabase db push)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

SQL_FILE="supabase/migrations/20260808000000_repair_missing_schema.sql"
REF="$(cat supabase/.temp/project-ref 2>/dev/null || echo vrzhvzblddbdtmxtcjyu)"
POOLER="$(cat supabase/.temp/pooler-url 2>/dev/null || true)"

if [[ -f .env ]]; then
  # shellcheck disable=SC2046
  export $(grep -E '^[A-Z_][A-Z0-9_]*=' .env | xargs) || true
fi

if [[ -n "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
  echo "==> Applying via supabase db push (access token)"
  npx supabase link --project-ref "$REF" >/dev/null
  npx supabase db push
  echo "Done (db push)."
  exit 0
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  if [[ -z "${SUPABASE_DB_PASSWORD:-}" ]]; then
    echo "Missing credentials to apply SQL."
    echo "Set one of:"
    echo "  export SUPABASE_DB_PASSWORD='your-db-password'"
    echo "  export DATABASE_URL='postgresql://postgres.${REF}:PASSWORD@...'"
    echo "  export SUPABASE_ACCESS_TOKEN='sbp_...'"
    echo ""
    echo "Or paste $SQL_FILE into Supabase Dashboard → SQL Editor → Run."
    exit 1
  fi
  # Build URL from pooler template: postgresql://postgres.REF@host:5432/postgres
  if [[ -n "$POOLER" ]]; then
    # insert password after user
    DATABASE_URL="${POOLER/postgres.${REF}@/postgres.${REF}:${SUPABASE_DB_PASSWORD}@}"
  else
    DATABASE_URL="postgresql://postgres.${REF}:${SUPABASE_DB_PASSWORD}@aws-1-ap-southeast-2.pooler.supabase.com:5432/postgres"
  fi
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "psql not found — installing via brew is recommended, or use SQL Editor."
  echo "SQL file ready at: $SQL_FILE"
  exit 1
fi

echo "==> Applying $SQL_FILE"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$SQL_FILE"
echo "Migrations applied."
