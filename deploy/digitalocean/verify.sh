#!/usr/bin/env bash
set -euo pipefail

BACKEND_URL="${BACKEND_URL:-http://127.0.0.1:3010}"
DESK_URL="${DESK_URL:-http://127.0.0.1:8080}"
BOT_HOSTNAME="${BOT_HOSTNAME:-}"

tmp_ready_json="$(mktemp)"
trap 'rm -f "$tmp_ready_json"' EXIT

curl --fail --silent --show-error --max-time 10 "${BACKEND_URL}/api/health" >/dev/null
curl --fail --silent --show-error --max-time 10 "${DESK_URL}" >/dev/null
curl --fail --silent --show-error --max-time 10 "${BACKEND_URL}/api/ready" >"$tmp_ready_json"

node -e "const fs=require('node:fs'); const payload=JSON.parse(fs.readFileSync(process.argv[1],'utf8')); if (payload.status !== 'ok') { console.error(JSON.stringify(payload, null, 2)); process.exit(1); }" "$tmp_ready_json"

if [[ -n "$BOT_HOSTNAME" ]]; then
  curl \
    --fail \
    --silent \
    --show-error \
    --max-time 10 \
    -H "Host: ${BOT_HOSTNAME}" \
    http://127.0.0.1/api/health >/dev/null
fi
