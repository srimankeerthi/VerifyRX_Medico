#!/usr/bin/env bash
# Deploy VerifyRX end-to-end.
#
# Usage:
#   ./scripts/deploy.sh              # build web + deploy all edge functions
#   ./scripts/deploy.sh web          # build (+ optional Vercel deploy)
#   ./scripts/deploy.sh functions    # deploy Supabase Edge Functions only
#   ./scripts/deploy.sh sms          # print SMS hosting instructions / optional Railway
#   ./scripts/deploy.sh all          # functions + web (default)
#
# Required for function deploy:
#   SUPABASE_ACCESS_TOKEN  (https://supabase.com/dashboard/account/tokens)
#   SUPABASE_PROJECT_REF   (default read from supabase/.temp/project-ref or .env)
#
# Optional:
#   DEPLOY_VERCEL=1        also run `npx vercel --prod` from web/
#   SKIP_BUILD=1           skip web build
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

TARGET="${1:-all}"

load_env() {
  if [[ -f .env ]]; then
    # shellcheck disable=SC2046
    export $(grep -E '^[A-Z_][A-Z0-9_]*=' .env | xargs) || true
  fi
}

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1"
    exit 1
  fi
}

project_ref() {
  if [[ -n "${SUPABASE_PROJECT_REF:-}" ]]; then
    echo "$SUPABASE_PROJECT_REF"
    return
  fi
  if [[ -f supabase/.temp/project-ref ]]; then
    cat supabase/.temp/project-ref
    return
  fi
  if [[ -n "${VITE_SUPABASE_URL:-}" ]]; then
    # https://abcdefgh.supabase.co → abcdefgh
    echo "$VITE_SUPABASE_URL" | sed -E 's#https://([^.]+)\.supabase\.co.*#\1#'
    return
  fi
  echo ""
}

deploy_functions() {
  load_env
  require_cmd npx

  local ref
  ref="$(project_ref | head -1 | tr -d '[:space:]')"
  if [[ -z "$ref" ]]; then
    echo "Set SUPABASE_PROJECT_REF (or VITE_SUPABASE_URL) before deploying functions."
    exit 1
  fi
  if [[ -z "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
    echo "Set SUPABASE_ACCESS_TOKEN (Supabase Dashboard → Account → Access Tokens)."
    echo "Then re-run: ./scripts/deploy.sh functions"
    exit 1
  fi

  echo "==> Linking project $ref"
  npx supabase link --project-ref "$ref" >/dev/null

  local funcs=(scan medicine compare chat qr-intel risk-analysis sms-bridge)
  echo "==> Deploying Edge Functions: ${funcs[*]}"
  for fn in "${funcs[@]}"; do
    echo "---- $fn"
    npx supabase functions deploy "$fn" --project-ref "$ref" --no-verify-jwt
  done

  echo ""
  echo "==> Setting function secrets (from .env when present)"
  local secrets=()
  [[ -n "${SUPABASE_SERVICE_ROLE_KEY:-}" ]] && secrets+=("SUPABASE_SERVICE_ROLE_KEY=$SUPABASE_SERVICE_ROLE_KEY")
  [[ -n "${VITE_SUPABASE_ANON_KEY:-}" ]] && secrets+=("SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY")
  [[ -n "${OPENAI_API_KEY:-}" ]] && secrets+=("OPENAI_API_KEY=$OPENAI_API_KEY")
  [[ -n "${OPENAI_MODEL:-}" ]] && secrets+=("OPENAI_MODEL=$OPENAI_MODEL")
  [[ -n "${GROQ_API_KEY:-}" ]] && secrets+=("GROQ_API_KEY=$GROQ_API_KEY")
  # Fall back: chat edge fn expects GROQ_API_KEY; web uses VITE_GROQ_API_KEY
  if [[ -z "${GROQ_API_KEY:-}" && -n "${VITE_GROQ_API_KEY:-}" ]]; then
    secrets+=("GROQ_API_KEY=$VITE_GROQ_API_KEY")
  fi
  [[ -n "${OPENFDA_API_KEY:-}" ]] && secrets+=("OPENFDA_API_KEY=$OPENFDA_API_KEY")
  [[ -n "${TWILIO_ACCOUNT_SID:-}" ]] && secrets+=("TWILIO_ACCOUNT_SID=$TWILIO_ACCOUNT_SID")
  [[ -n "${TWILIO_AUTH_TOKEN:-}" ]] && secrets+=("TWILIO_AUTH_TOKEN=$TWILIO_AUTH_TOKEN")
  [[ -n "${TWILIO_PHONE_NUMBER:-}" ]] && secrets+=("TWILIO_PHONE_NUMBER=$TWILIO_PHONE_NUMBER")

  if ((${#secrets[@]} > 0)); then
    npx supabase secrets set --project-ref "$ref" "${secrets[@]}"
  else
    echo "No secrets found in env to push (skipped)."
  fi

  echo "Edge Functions deployed."
}

deploy_web() {
  load_env
  require_cmd npm

  if [[ ! -f web/.env && -f .env ]]; then
    cp .env web/.env
  fi

  if [[ -z "${SKIP_BUILD:-}" ]]; then
    echo "==> Installing web deps + production build"
    (cd web && npm install && npm run build)
    echo "Built → web/dist"
  fi

  if [[ "${DEPLOY_VERCEL:-}" == "1" ]]; then
    require_cmd npx
    echo "==> Deploying web/ to Vercel (prod)"
    (cd web && npx vercel --prod --yes)
  else
    echo ""
    echo "Web build ready. Deploy options:"
    echo "  1) Vercel:  DEPLOY_VERCEL=1 ./scripts/deploy.sh web"
    echo "             (or: cd web && npx vercel --prod)"
    echo "  2) Netlify: cd web && npx netlify deploy --prod --dir=dist"
    echo "  3) Any static host: upload web/dist"
    echo ""
    echo "Required frontend env vars:"
    echo "  VITE_SUPABASE_URL"
    echo "  VITE_SUPABASE_ANON_KEY"
    echo "  VITE_GROQ_API_KEY   (for Chat page)"
  fi
}

deploy_sms_help() {
  cat <<'EOF'
==> SMS webhook server (server/index.js)

This Express app listens on POST /sms and answers Twilio webhooks.

Quick local tunnel:
  npm install
  node server/index.js
  npx ngrok http 5000
  # Twilio console → phone number → webhook URL:
  #   https://<ngrok-id>.ngrok.io/sms

Production (Render / Railway / Fly):
  - Root directory: repo root
  - Start command:  node server/index.js
  - Env: VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
         TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER
  - Expose port 5000 (or set PORT and update server if needed)
EOF
}

push_db_help() {
  cat <<'EOF'
==> Database migrations

If tables are missing on a fresh Supabase project:
  npx supabase db push
  # or paste files from supabase/migrations/*.sql into the SQL editor
EOF
}

case "$TARGET" in
  all)
    deploy_functions
    deploy_web
    deploy_sms_help
    push_db_help
    ;;
  functions|fn|edge)
    deploy_functions
    ;;
  web|frontend)
    deploy_web
    ;;
  sms)
    deploy_sms_help
    ;;
  db|migrations)
    push_db_help
    load_env
    ref="$(project_ref | head -1 | tr -d '[:space:]')"
    if [[ -n "${SUPABASE_ACCESS_TOKEN:-}" && -n "$ref" ]]; then
      npx supabase link --project-ref "$ref" >/dev/null
      npx supabase db push
    else
      echo "Set SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF to auto-push, or run SQL manually."
    fi
    ;;
  *)
    echo "Unknown target: $TARGET"
    echo "Usage: $0 [all|web|functions|sms|db]"
    exit 1
    ;;
esac

echo ""
echo "Done."
