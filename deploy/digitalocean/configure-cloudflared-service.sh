#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  CF_TUNNEL_TOKEN_FROM_STDIN=1 configure-cloudflared-service.sh < /secure/token-file
  CF_TUNNEL_TOKEN_FILE=/etc/cloudflared/yenedesk-tunnel-token configure-cloudflared-service.sh

Installs cloudflared when needed and runs the YeneDesk Cloudflare Tunnel as a
systemd service using cloudflared's token-file mode. The script never prints
the tunnel token.
EOF
}

CF_TUNNEL_TOKEN="${CF_TUNNEL_TOKEN:-}"
CF_TUNNEL_TOKEN_FROM_STDIN="${CF_TUNNEL_TOKEN_FROM_STDIN:-0}"
CF_TUNNEL_TOKEN_FILE="${CF_TUNNEL_TOKEN_FILE:-/etc/cloudflared/yenedesk-tunnel-token}"
CLOUDFLARED_SERVICE_NAME="${CLOUDFLARED_SERVICE_NAME:-yenedesk-cloudflared}"
CLOUDFLARED_METRICS_ADDR="${CLOUDFLARED_METRICS_ADDR:-127.0.0.1:2000}"
INSTALL_CLOUDFLARED="${INSTALL_CLOUDFLARED:-1}"

fail() {
  echo "fail - $*" >&2
  exit 1
}

ok() {
  echo "ok - $*"
}

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    fail "$1 is required"
  fi
}

require_root() {
  if [[ "$(id -u)" != "0" ]]; then
    fail "configure-cloudflared-service.sh must run as root"
  fi
}

install_cloudflared() {
  if command -v cloudflared >/dev/null 2>&1; then
    return
  fi
  if [[ "$INSTALL_CLOUDFLARED" != "1" ]]; then
    fail "cloudflared is required"
  fi
  require_cmd apt-get
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl gpg
  install -d -m 0755 /usr/share/keyrings
  curl --fail --silent --show-error --location \
    https://pkg.cloudflare.com/cloudflare-main.gpg \
    | gpg --dearmor -o /usr/share/keyrings/cloudflare-main.gpg.tmp
  mv /usr/share/keyrings/cloudflare-main.gpg.tmp /usr/share/keyrings/cloudflare-main.gpg
  chmod 0644 /usr/share/keyrings/cloudflare-main.gpg
  printf '%s\n' \
    'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' \
    >/etc/apt/sources.list.d/cloudflared.list
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y cloudflared
}

write_token_file() {
  if [[ "$CF_TUNNEL_TOKEN_FROM_STDIN" == "1" ]]; then
    IFS= read -r CF_TUNNEL_TOKEN || true
  fi
  install -d -m 0700 -o root -g root "$(dirname "$CF_TUNNEL_TOKEN_FILE")"
  if [[ -n "$CF_TUNNEL_TOKEN" ]]; then
    umask 077
    printf '%s\n' "$CF_TUNNEL_TOKEN" >"$CF_TUNNEL_TOKEN_FILE"
  elif [[ ! -s "$CF_TUNNEL_TOKEN_FILE" ]]; then
    usage >&2
    fail "CF_TUNNEL_TOKEN, CF_TUNNEL_TOKEN_FROM_STDIN=1, or an existing CF_TUNNEL_TOKEN_FILE is required"
  fi
  chown root:root "$CF_TUNNEL_TOKEN_FILE"
  chmod 0600 "$CF_TUNNEL_TOKEN_FILE"
}

write_systemd_unit() {
  local cloudflared_bin
  cloudflared_bin="$(command -v cloudflared)"
  install -d -m 0755 /etc/systemd/system
  cat >"/etc/systemd/system/${CLOUDFLARED_SERVICE_NAME}.service" <<EOF
[Unit]
Description=YeneDesk Cloudflare Tunnel
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=${cloudflared_bin} tunnel --no-autoupdate --metrics ${CLOUDFLARED_METRICS_ADDR} run --token-file ${CF_TUNNEL_TOKEN_FILE}
Restart=always
RestartSec=5s
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
EOF
}

require_root
require_cmd systemctl
install_cloudflared
require_cmd cloudflared
write_token_file
write_systemd_unit
systemctl daemon-reload
systemctl enable --now "${CLOUDFLARED_SERVICE_NAME}.service"
systemctl is-active --quiet "${CLOUDFLARED_SERVICE_NAME}.service"
ok "Cloudflare Tunnel service ${CLOUDFLARED_SERVICE_NAME}.service is active"
