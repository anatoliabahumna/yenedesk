#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: SSH_ALLOWED_CIDRS="203.0.113.10/32,2001:db8::/64" configure-origin-firewall.sh

Configures host firewall rules for tunnel-only public cloud beta ingress:
- deny public inbound 80/443
- allow SSH only from SSH_ALLOWED_CIDRS
- allow outbound traffic for Cloudflare Tunnel and package updates
EOF
}

SSH_PORT="${SSH_PORT:-22}"
SSH_ALLOWED_CIDRS="${SSH_ALLOWED_CIDRS:-}"

if [[ -z "$SSH_ALLOWED_CIDRS" ]]; then
  usage >&2
  echo "SSH_ALLOWED_CIDRS is required for tunnel-only ingress." >&2
  exit 1
fi

if ! command -v ufw >/dev/null 2>&1; then
  echo "ufw is required on this host." >&2
  exit 1
fi

ufw --force reset
ufw default deny incoming
ufw default allow outgoing

IFS=',' read -r -a cidrs <<<"$SSH_ALLOWED_CIDRS"
for cidr in "${cidrs[@]}"; do
  cidr="$(echo "$cidr" | xargs)"
  [[ -z "$cidr" ]] && continue
  ufw allow from "$cidr" to any port "$SSH_PORT" proto tcp comment "YeneDesk operator SSH"
done

ufw deny 80/tcp comment "YeneDesk tunnel-only blocks public HTTP origin"
ufw deny 443/tcp comment "YeneDesk tunnel-only blocks public HTTPS origin"
ufw allow in on lo comment "YeneDesk loopback nginx/backend"
ufw --force enable
ufw status verbose
