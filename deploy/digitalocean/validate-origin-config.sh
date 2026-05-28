#!/usr/bin/env bash
set -euo pipefail

BACKEND_ENV_FILE="${BACKEND_ENV_FILE:-${1:-/opt/yenedesk/shared/backend.env}}"
SYSTEM_CONFIG_DIR="${SYSTEM_CONFIG_DIR:-/opt/yenedesk/shared/system}"
NGINX_CONFIG_FILE="${NGINX_CONFIG_FILE:-${SYSTEM_CONFIG_DIR}/nginx-desk.conf}"
CLOUDFLARED_CONFIG_FILE="${CLOUDFLARED_CONFIG_FILE:-${SYSTEM_CONFIG_DIR}/cloudflared-config.yml}"
CLOUDFLARED_SERVICE_FILE="${CLOUDFLARED_SERVICE_FILE:-/etc/systemd/system/yenedesk-cloudflared.service}"
BACKEND_SERVICE_FILE="${BACKEND_SERVICE_FILE:-${SYSTEM_CONFIG_DIR}/yenedesk-backend.service}"
REQUIRE_NGINX_CONFIG_TEST="${REQUIRE_NGINX_CONFIG_TEST:-1}"
REQUIRE_SYSTEMD_VERIFY="${REQUIRE_SYSTEMD_VERIFY:-1}"

fail() {
  echo "fail - $*" >&2
  exit 1
}

ok() {
  echo "ok - $*"
}

env_value() {
  local key="$1"
  if [[ ! -f "$BACKEND_ENV_FILE" ]]; then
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
  ' "$BACKEND_ENV_FILE"
}

ingress_mode="$(env_value INGRESS_MODE)"
ingress_mode="${ingress_mode:-tunnel-only}"
if [[ "$ingress_mode" != "tunnel-only" ]]; then
  fail "INGRESS_MODE must be tunnel-only for controlled public cloud beta origin validation"
fi

host_value="$(env_value HOST)"
case "$host_value" in
  ""|"127.0.0.1"|"localhost"|"::1") ;;
  *) fail "backend HOST in EnvironmentFile must bind to loopback in tunnel-only mode" ;;
esac

for file in "$NGINX_CONFIG_FILE" "$BACKEND_SERVICE_FILE"; do
  if [[ ! -f "$file" ]]; then
    fail "required host config is missing: ${file}"
  fi
done

if awk '
  function fail_public_listener() {
    print "fail - nginx desk config must not bind public 80/443 in tunnel-only mode" > "/dev/stderr"
    exit 1
  }
  /^[[:space:]]*#/ { next }
  /^[[:space:]]*listen[[:space:]]+/ {
    target = $0
    sub(/^[[:space:]]*listen[[:space:]]+/, "", target)
    sub(/;.*/, "", target)
    sub(/[[:space:]].*/, "", target)
    gsub(/\[|\]/, "", target)
    if (target ~ /^(80|443)$/) fail_public_listener()
    if (target ~ /^(\*|0\.0\.0\.0|::):?(80|443)$/) fail_public_listener()
    if (target ~ /^.+:(80|443)$/ && target !~ /^(127\.0\.0\.1|\[?::1\]?):/) fail_public_listener()
  }
' "$NGINX_CONFIG_FILE"; then
  :
else
  exit 1
fi
if grep -Eq 'listen[[:space:]]+(\[::\]:)?(80|443)([[:space:];]|$)' "$NGINX_CONFIG_FILE"; then
  fail "nginx desk config must not bind public 80/443 in tunnel-only mode"
fi
if ! grep -Eq 'listen[[:space:]]+127\.0\.0\.1:8080;' "$NGINX_CONFIG_FILE"; then
  fail "nginx desk config must bind tunnel vhosts to 127.0.0.1:8080"
fi

cloudflared_config_ok=0
if [[ -f "$CLOUDFLARED_CONFIG_FILE" ]]; then
  if ! grep -Eq 'YOUR_|replace-me|replace-with|example\.com' "$CLOUDFLARED_CONFIG_FILE" &&
    grep -Eq 'service:[[:space:]]+http://127\.0\.0\.1:8080' "$CLOUDFLARED_CONFIG_FILE"; then
    cloudflared_config_ok=1
  fi
fi

cloudflared_service_ok=0
if [[ -f "$CLOUDFLARED_SERVICE_FILE" ]]; then
  if grep -Eq 'cloudflared .*tunnel .*run .*--token-file[[:space:]]+/etc/cloudflared/yenedesk-tunnel-token' "$CLOUDFLARED_SERVICE_FILE" &&
    ! grep -Eq 'run[[:space:]].*--token[[:space:]]+' "$CLOUDFLARED_SERVICE_FILE"; then
    cloudflared_service_ok=1
  fi
fi

if [[ "$cloudflared_config_ok" != "1" && "$cloudflared_service_ok" != "1" ]]; then
  fail "cloudflared must use either a placeholder-free loopback config or the yenedesk token-file service"
fi
if ! grep -Eq '^Environment=NODE_ENV=production$' "$BACKEND_SERVICE_FILE"; then
  fail "backend systemd unit must set NODE_ENV=production"
fi
if ! grep -Eq '^Environment=HOST=127\.0\.0\.1$' "$BACKEND_SERVICE_FILE"; then
  fail "backend systemd unit must bind the app to loopback"
fi
if grep -Eq '^Environment=.*MIGRATION_DATABASE_URL' "$BACKEND_SERVICE_FILE"; then
  fail "backend systemd unit must not expose migration admin credentials to the app"
fi

ok "origin config files are present and cloudflared is configured for tunnel-only ingress"

if [[ "$REQUIRE_NGINX_CONFIG_TEST" == "1" ]]; then
  if ! command -v nginx >/dev/null 2>&1; then
    fail "nginx is required for host config validation"
  fi
  nginx -t >/dev/null
  ok "nginx configuration test passed"
fi

if [[ "$REQUIRE_SYSTEMD_VERIFY" == "1" ]]; then
  if ! command -v systemd-analyze >/dev/null 2>&1; then
    fail "systemd-analyze is required for backend unit validation"
  fi
  systemd-analyze verify "$BACKEND_SERVICE_FILE" >/dev/null
  ok "systemd unit verification passed"
fi
