#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_URL="${BACKEND_URL:-http://127.0.0.1:3010}"
DESK_URL="${DESK_URL:-http://127.0.0.1:8080}"
API_PROXY_URL="${API_PROXY_URL:-http://127.0.0.1:8080}"
ENV_FILE="${ENV_FILE:-/opt/yenedesk/shared/backend.env}"
APP_HOSTNAME="${APP_HOSTNAME:-}"
API_HOSTNAME="${API_HOSTNAME:-}"
PUBLIC_ORIGIN_IP="${PUBLIC_ORIGIN_IP:-}"
INGRESS_MODE="${INGRESS_MODE:-}"
VERIFY_ATTEMPTS="${VERIFY_ATTEMPTS:-15}"
VERIFY_SLEEP_SECONDS="${VERIFY_SLEEP_SECONDS:-2}"
OUTPUT_JSON="0"

if [[ "${1:-}" == "--json" ]]; then
  OUTPUT_JSON="1"
fi

tmp_ready_json="$(mktemp)"
trap 'rm -f "$tmp_ready_json"' EXIT

env_value() {
  local key="$1"
  if [[ ! -f "$ENV_FILE" ]]; then
    return 0
  fi
  awk -F= -v key="$key" '
    $0 !~ /^[[:space:]]*#/ && $1 == key {
      sub(/^[^=]*=/, "")
      gsub(/^[[:space:]]+|[[:space:]]+$/, "")
      gsub(/^"|"$/, "")
      gsub(/^'\''|'\''$/, "")
      print
      exit
    }
  ' "$ENV_FILE"
}

host_from_url() {
  node -e "try { console.log(new URL(process.argv[1]).host) } catch { process.exit(0) }" "$1"
}

if [[ -z "$APP_HOSTNAME" ]]; then
  APP_HOSTNAME="$(host_from_url "$(env_value FRONTEND_URL)")"
fi

if [[ -z "$API_HOSTNAME" ]]; then
  api_base="$(env_value PUBLIC_API_BASE_URL)"
  if [[ -z "$api_base" ]]; then
    api_base="$(env_value APP_BASE_URL)"
  fi
  API_HOSTNAME="$(host_from_url "$api_base")"
fi
if [[ -z "$PUBLIC_ORIGIN_IP" ]]; then
  PUBLIC_ORIGIN_IP="$(env_value PUBLIC_ORIGIN_IP)"
fi
if [[ -z "$INGRESS_MODE" ]]; then
  INGRESS_MODE="$(env_value INGRESS_MODE)"
fi
INGRESS_MODE="${INGRESS_MODE:-tunnel-only}"

curl_with_host() {
  local url="$1"
  local host="$2"
  if [[ -n "$host" ]]; then
    curl --fail --silent --show-error --max-time 10 -H "Host: ${host}" "$url" >/dev/null
  else
    curl --fail --silent --show-error --max-time 10 "$url" >/dev/null
  fi
}

check_readiness() {
  curl --fail --silent --show-error --max-time 10 "${BACKEND_URL}/api/health" >/dev/null || return 1
  curl --fail --silent --show-error --max-time 10 "${BACKEND_URL}/api/ready" >"$tmp_ready_json" || return 1
  node -e "const fs=require('node:fs'); const payload=JSON.parse(fs.readFileSync(process.argv[1],'utf8')); if (payload.status !== 'ok') { console.error(JSON.stringify(payload, null, 2)); process.exit(1); }" "$tmp_ready_json" || return 1
  curl_with_host "${DESK_URL}" "$APP_HOSTNAME" || return 1
  curl_with_host "${API_PROXY_URL}/api/health" "$API_HOSTNAME" || return 1
  if [[ "$INGRESS_MODE" == "tunnel-only" && -n "$PUBLIC_ORIGIN_IP" ]]; then
    PUBLIC_ORIGIN_IP="$PUBLIC_ORIGIN_IP" APP_HOSTNAME="$APP_HOSTNAME" API_HOSTNAME="$API_HOSTNAME" INGRESS_MODE="$INGRESS_MODE" \
      bash "${SCRIPT_DIR}/verify-origin-ingress.sh" >/dev/null || return 1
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
