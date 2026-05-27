#!/usr/bin/env bash
set -euo pipefail

ENV_FILE="/opt/yenedesk/shared/backend.env"
APP_HOSTNAME="${APP_HOSTNAME:-}"
API_HOSTNAME="${API_HOSTNAME:-}"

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
  if [[ -n "$APP_HOSTNAME" ]]; then
    curl --fail --silent --show-error --max-time 10 -H "Host: ${APP_HOSTNAME}" http://127.0.0.1 >/dev/null
  else
    curl --fail --silent --show-error --max-time 10 http://127.0.0.1 >/dev/null
  fi
}

check_api_proxy() {
  if [[ -n "$API_HOSTNAME" ]]; then
    curl --fail --silent --show-error --max-time 10 -H "Host: ${API_HOSTNAME}" http://127.0.0.1/api/health >/dev/null
  else
    curl --fail --silent --show-error --max-time 10 http://127.0.0.1/api/health >/dev/null
  fi
}

systemctl is-active --quiet yenedesk-backend || restart_and_verify yenedesk-backend check_backend
check_backend || restart_and_verify yenedesk-backend check_backend

systemctl is-active --quiet nginx || restart_and_verify nginx check_desk
check_desk || restart_and_verify nginx check_desk
check_api_proxy || restart_and_verify nginx check_api_proxy
