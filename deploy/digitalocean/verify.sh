#!/usr/bin/env bash
set -euo pipefail

BACKEND_URL="${BACKEND_URL:-http://127.0.0.1:3010}"
DESK_URL="${DESK_URL:-http://127.0.0.1:8080}"
BOT_HOSTNAME="${BOT_HOSTNAME:-}"
VERIFY_ATTEMPTS="${VERIFY_ATTEMPTS:-15}"
VERIFY_SLEEP_SECONDS="${VERIFY_SLEEP_SECONDS:-2}"
OUTPUT_JSON="0"

if [[ "${1:-}" == "--json" ]]; then
  OUTPUT_JSON="1"
fi

tmp_ready_json="$(mktemp)"
trap 'rm -f "$tmp_ready_json"' EXIT

check_readiness() {
  curl --fail --silent --show-error --max-time 10 "${BACKEND_URL}/api/health" >/dev/null
  curl --fail --silent --show-error --max-time 10 "${BACKEND_URL}/api/ready" >"$tmp_ready_json"
  node -e "const fs=require('node:fs'); const payload=JSON.parse(fs.readFileSync(process.argv[1],'utf8')); if (payload.status !== 'ok') { console.error(JSON.stringify(payload, null, 2)); process.exit(1); }" "$tmp_ready_json"
  curl --fail --silent --show-error --max-time 10 "${DESK_URL}" >/dev/null

  if [[ -n "$BOT_HOSTNAME" ]]; then
    curl \
      --fail \
      --silent \
      --show-error \
      --max-time 10 \
      -H "Host: ${BOT_HOSTNAME}" \
      http://127.0.0.1/api/health >/dev/null
  fi
}

for attempt in $(seq 1 "$VERIFY_ATTEMPTS"); do
  if check_readiness; then
    if [[ "$OUTPUT_JSON" == "1" ]]; then
      printf '{"ok":true,"checkedAt":"%s","attempt":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$attempt"
    fi
    exit 0
  fi

  if [[ "$attempt" -lt "$VERIFY_ATTEMPTS" ]]; then
    echo "Readiness check failed on attempt ${attempt}/${VERIFY_ATTEMPTS}; retrying..." >&2
    sleep "$VERIFY_SLEEP_SECONDS"
  fi
done

echo "Readiness checks failed after ${VERIFY_ATTEMPTS} attempts." >&2
if [[ "$OUTPUT_JSON" == "1" ]]; then
  printf '{"ok":false,"checkedAt":"%s","attempts":%s,"error":"Readiness checks failed."}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$VERIFY_ATTEMPTS"
fi
exit 1
