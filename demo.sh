#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-3000}"
BASE_URL="http://127.0.0.1:${PORT}"

SERVER_PID=""
if curl -fsS "${BASE_URL}/health" >/dev/null; then
  echo "Reusing the existing VelocityGuard development server."
else
  echo "Starting VelocityGuard development server…"
  pnpm dev &
  SERVER_PID=$!
  trap '[[ -z "$SERVER_PID" ]] || kill "$SERVER_PID" 2>/dev/null || true' EXIT INT TERM
  until curl -fsS "${BASE_URL}/health" >/dev/null; do sleep 1; done
fi
echo "Dashboard: ${BASE_URL}"

echo "Replaying baseline traffic…"
curl -fsS -X POST "${BASE_URL}/api/demo/scenario" -H 'Content-Type: application/json' -d '{"scenario":"normal","count":24}' >/dev/null
sleep 4
echo "Injecting card-testing burst…"
curl -fsS -X POST "${BASE_URL}/api/demo/scenario" -H 'Content-Type: application/json' -d '{"scenario":"card_testing","count":32}' >/dev/null
sleep 5
echo "Injecting critical flash-sale spike…"
curl -fsS -X POST "${BASE_URL}/api/demo/scenario" -H 'Content-Type: application/json' -d '{"scenario":"flash_sale","count":140}' >/dev/null
echo "Demo events injected. Keep the process running and view the dashboard in your browser."
if [[ "${DEMO_ONCE:-0}" == "1" ]]; then
  echo "Finite demo verification completed."
  exit 0
fi
if [[ -n "$SERVER_PID" ]]; then
  wait "$SERVER_PID"
fi
