#!/usr/bin/env bash
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ ! -d backend/node_modules ]; then
  npm ci --prefix backend
fi

if [ -z "${JWT_SECRET:-}" ] && [ ! -f .env ]; then
  export JWT_SECRET="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')"
fi

BACKEND_PID=
PROXY_PID=
DEV_PROFILE=
API_PORT="${SSV_DEV_API_PORT:-4827}"
PROXY_PORT="${SSV_DEV_PROXY_PORT:-8080}"
cleanup() {
  if [ -n "$PROXY_PID" ]; then kill "$PROXY_PID" 2>/dev/null || true; fi
  if [ -n "$BACKEND_PID" ]; then kill "$BACKEND_PID" 2>/dev/null || true; fi
  if [ -n "$DEV_PROFILE" ]; then
    rm -rf -- "$DEV_PROFILE"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

HOST=127.0.0.1 PORT="$API_PORT" DB_PATH="${SSV_DEV_DB_PATH:-$ROOT/backend/data/stoparica.db}" node backend/index.js &
BACKEND_PID=$!
for ((attempt=0; attempt<50; attempt++)); do
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then wait "$BACKEND_PID"; exit 1; fi
  if curl -fsS --max-time 1 "http://127.0.0.1:$API_PORT/api/health" >/dev/null 2>&1; then break; fi
  sleep .2
done
if ! curl -fsS --max-time 1 "http://127.0.0.1:$API_PORT/api/health" >/dev/null; then exit 1; fi

SSV_DEV_API_PORT="$API_PORT" python3 scripts/dev-proxy.py "$PROXY_PORT" &
PROXY_PID=$!
echo "Stoparica runs at http://localhost:$PROXY_PORT (demo: test / test1234)."
if [ "${1:-}" != "--no-browser" ] && command -v google-chrome >/dev/null; then
  DEV_PROFILE="$(mktemp -d /tmp/ssv-dev-chrome-XXXXX)"
  google-chrome --new-window --user-data-dir="$DEV_PROFILE" "http://localhost:$PROXY_PORT" 2>/dev/null &
fi
wait -n "$BACKEND_PID" "$PROXY_PID"
