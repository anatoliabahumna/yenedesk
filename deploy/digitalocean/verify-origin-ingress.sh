#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: PUBLIC_ORIGIN_IP=203.0.113.20 APP_HOSTNAME=app.yenedesk.com API_HOSTNAME=api.yenedesk.com verify-origin-ingress.sh

In tunnel-only mode, the droplet public IP must not serve app/API traffic on
80 or 443, while the Cloudflare hostnames must remain reachable.
EOF
}

PUBLIC_ORIGIN_IP="${PUBLIC_ORIGIN_IP:-}"
APP_HOSTNAME="${APP_HOSTNAME:-app.yenedesk.com}"
API_HOSTNAME="${API_HOSTNAME:-api.yenedesk.com}"
INGRESS_MODE="${INGRESS_MODE:-tunnel-only}"

if [[ "$INGRESS_MODE" != "tunnel-only" ]]; then
  echo "Skipping direct-origin check because INGRESS_MODE=${INGRESS_MODE}" >&2
  exit 0
fi

if [[ -z "$PUBLIC_ORIGIN_IP" ]]; then
  usage >&2
  echo "PUBLIC_ORIGIN_IP is required for tunnel-only origin verification." >&2
  exit 1
fi

check_closed() {
  local port="$1"
  local scheme="http"
  if [[ "$port" == "443" ]]; then
    scheme="https"
  fi
  local url="${scheme}://${PUBLIC_ORIGIN_IP}:${port}/api/health"
  if curl --insecure --silent --show-error --max-time 5 --connect-timeout 3 "$url" >/tmp/yenedesk-origin-check.$$ 2>/tmp/yenedesk-origin-check.err.$$; then
    echo "Direct origin unexpectedly responded on port ${port}" >&2
    cat /tmp/yenedesk-origin-check.$$ >&2 || true
    rm -f /tmp/yenedesk-origin-check.$$ /tmp/yenedesk-origin-check.err.$$
    exit 1
  fi
  rm -f /tmp/yenedesk-origin-check.$$ /tmp/yenedesk-origin-check.err.$$
}

check_hostname() {
  local hostname="$1"
  curl --fail --silent --show-error --max-time 10 "https://${hostname}/api/health" >/dev/null
}

check_closed 80
check_closed 443
check_hostname "$API_HOSTNAME"
curl --fail --silent --show-error --max-time 10 "https://${APP_HOSTNAME}/" >/dev/null

echo "Tunnel-only origin verification passed: public origin is closed and Cloudflare hostnames respond."
