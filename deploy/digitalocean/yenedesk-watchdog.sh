#!/usr/bin/env bash
set -euo pipefail

ENV_FILE="/opt/yenedesk/shared/backend.env"
BOT_HOSTNAME="${BOT_HOSTNAME:-}"

if [[ -z "$BOT_HOSTNAME" && -f "$ENV_FILE" ]]; then
  raw_base_url="$(grep -E '^APP_BASE_URL=' "$ENV_FILE" | tail -n1 | cut -d= -f2- || true)"
  if [[ -n "$raw_base_url" ]]; then
    BOT_HOSTNAME="$(printf '%s' "$raw_base_url" | sed -E 's#^https?://([^/]+).*#\1#')"
  fi
fi

restart_and_verify() {
  local service="$1"
  shift

  systemctl restart "$service"
  sleep 3
  "$@"
}

check_backend() {
  curl --fail --silent --show-error --max-time 10 http://127.0.0.1:3010/api/health >/dev/null
}

check_desk() {
  curl --fail --silent --show-error --max-time 10 http://127.0.0.1:8080 >/dev/null
}

check_bot() {
  curl \
    --fail \
    --silent \
    --show-error \
    --max-time 10 \
    -H "Host: ${BOT_HOSTNAME}" \
    http://127.0.0.1/api/health >/dev/null
}

check_cloudflared() {
  curl --fail --silent --show-error --max-time 10 http://127.0.0.1:20241/metrics >/dev/null
}

systemctl is-active --quiet yenedesk-backend || restart_and_verify yenedesk-backend check_backend
check_backend || restart_and_verify yenedesk-backend check_backend

systemctl is-active --quiet nginx || restart_and_verify nginx check_desk
check_desk || restart_and_verify nginx check_desk

if [[ -n "$BOT_HOSTNAME" ]]; then
  check_bot || restart_and_verify nginx check_bot
fi

systemctl is-active --quiet cloudflared || restart_and_verify cloudflared check_cloudflared
check_cloudflared || restart_and_verify cloudflared check_cloudflared
