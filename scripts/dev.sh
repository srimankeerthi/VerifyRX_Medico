#!/usr/bin/env bash
# Start VerifyRX locally (web + API/SMS + x402 resource server).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo "Missing .env — copy .env.example to .env and fill values."
  exit 1
fi

if [[ ! -f web/.env ]]; then
  echo "Syncing root .env → web/.env"
  cp .env web/.env
fi

if ! grep -q 'VITE_X402_PROXY_URL' web/.env 2>/dev/null; then
  echo 'VITE_X402_PROXY_URL=http://localhost:5000/api/x402/medicine-verify' >> web/.env
fi

echo "Installing dependencies (if needed)..."
npm install --silent
(cd web && npm install --silent)
(cd x402 && npm install --silent)

cleanup() {
  echo ""
  echo "Stopping local processes..."
  [[ -n "${X402_PID:-}" ]] && kill "$X402_PID" 2>/dev/null || true
  [[ -n "${API_PID:-}" ]] && kill "$API_PID" 2>/dev/null || true
  [[ -n "${WEB_PID:-}" ]] && kill "$WEB_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Starting x402 resource server on :4021..."
(cd x402 && npm run start) &
X402_PID=$!

echo "Starting API (SMS + x402 proxy) on :5000..."
node server/index.js &
API_PID=$!

echo "Starting Vite web app on :5173..."
(cd web && npm run dev -- --host) &
WEB_PID=$!

echo ""
echo "VerifyRX is running:"
echo "  Web UI:     http://localhost:5173"
echo "  API/SMS:    http://localhost:5000/health"
echo "  x402 proxy: http://localhost:5000/api/x402/medicine-verify"
echo "  x402 RS:    http://localhost:4021/health  (POST /medicine-verify → HTTP 402)"
echo ""
echo "Press Ctrl+C to stop."
wait
