#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  DIGITALOCEAN_ACCESS_TOKEN=... PUBLIC_ORIGIN_IP=203.0.113.20 \
  SSH_ALLOWED_CIDRS="203.0.113.10/32" \
    configure-digitalocean-firewall.sh

Creates or updates a DigitalOcean cloud firewall for the controlled beta origin.
The firewall allows SSH only from SSH_ALLOWED_CIDRS and does not allow public
inbound 80/443. The script never prints API tokens.
EOF
}

DIGITALOCEAN_ACCESS_TOKEN="${DIGITALOCEAN_ACCESS_TOKEN:-}"
PUBLIC_ORIGIN_IP="${PUBLIC_ORIGIN_IP:-}"
DO_DROPLET_ID="${DO_DROPLET_ID:-}"
DO_DROPLET_NAME="${DO_DROPLET_NAME:-ubuntu-s-1vcpu-1gb-fra1}"
DO_FIREWALL_NAME="${DO_FIREWALL_NAME:-yenedesk-beta}"
SSH_ALLOWED_CIDRS="${SSH_ALLOWED_CIDRS:-}"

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

do_api() {
  local method="$1"
  local path="$2"
  local data="${3:-}"
  local args=(
    --fail
    --silent
    --show-error
    --request "$method"
    --header "Authorization: Bearer ${DIGITALOCEAN_ACCESS_TOKEN}"
    --header "Content-Type: application/json"
  )
  if [[ -n "$data" ]]; then
    args+=(--data "$data")
  fi
  local output
  local status
  set +e
  output="$(curl "${args[@]}" "https://api.digitalocean.com/v2${path}" 2>&1)"
  status=$?
  set -e
  if [[ $status -ne 0 ]]; then
    echo "$output" >&2
    fail "DigitalOcean API ${method} ${path} failed"
  fi
  printf '%s' "$output"
}

json_query() {
  local file="$1"
  local script="$2"
  shift 2
  node - "$file" "$script" "$@" <<'EOF'
const fs = require('node:fs');
const [file, script, ...args] = process.argv.slice(2);
const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
const result = new Function('payload', 'args', script)(payload, args);
if (result !== undefined && result !== null) process.stdout.write(String(result));
EOF
}

require_cmd curl
require_cmd node

if [[ -z "$DIGITALOCEAN_ACCESS_TOKEN" ]]; then
  usage >&2
  fail "DIGITALOCEAN_ACCESS_TOKEN is required"
fi
if [[ -z "$SSH_ALLOWED_CIDRS" ]]; then
  usage >&2
  fail "SSH_ALLOWED_CIDRS is required"
fi

tmp_dir="$(mktemp -d)"
cleanup() {
  rm -rf "$tmp_dir"
}
trap cleanup EXIT

if [[ -n "$DO_DROPLET_ID" ]]; then
  do_api GET "/droplets/${DO_DROPLET_ID}" >"${tmp_dir}/droplet.json"
else
  do_api GET "/droplets?per_page=200" >"${tmp_dir}/droplets.json"
  node - "${tmp_dir}/droplets.json" "${tmp_dir}/droplet.json" "$DO_DROPLET_NAME" "$PUBLIC_ORIGIN_IP" <<'EOF'
const fs = require('node:fs');
const [sourceFile, targetFile, dropletName, publicOriginIp] = process.argv.slice(2);
const payload = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
const rows = payload.droplets || [];
const hasPublicIp = (row) => (row.networks?.v4 || []).some(
  (network) => network.type === 'public' && network.ip_address === publicOriginIp,
);
const match =
  (publicOriginIp ? rows.find(hasPublicIp) : null) ||
  (dropletName ? rows.find((row) => row.name === dropletName) : null);
if (!match) process.exit(1);
fs.writeFileSync(targetFile, JSON.stringify({ droplet: match }));
EOF
fi

droplet_id="$(json_query "${tmp_dir}/droplet.json" "return payload.droplet?.id || ''")"
origin_ip="$(json_query "${tmp_dir}/droplet.json" "return (payload.droplet?.networks?.v4 || []).find((network) => network.type === 'public')?.ip_address || ''")"
if [[ -z "$droplet_id" ]]; then
  fail "DigitalOcean droplet was not found by DO_DROPLET_ID, DO_DROPLET_NAME, or PUBLIC_ORIGIN_IP"
fi
if [[ -n "$PUBLIC_ORIGIN_IP" && "$origin_ip" != "$PUBLIC_ORIGIN_IP" ]]; then
  fail "PUBLIC_ORIGIN_IP does not match DigitalOcean droplet public IPv4"
fi

node - "$DO_FIREWALL_NAME" "$droplet_id" "$SSH_ALLOWED_CIDRS" >"${tmp_dir}/firewall-payload.json" <<'EOF'
const [name, dropletId, cidrs] = process.argv.slice(2);
const addresses = cidrs.split(',').map((cidr) => cidr.trim()).filter(Boolean);
const cidrPattern = /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$|^[0-9a-fA-F:]+\/\d{1,3}$/;
if (!addresses.length || addresses.some((cidr) => !cidrPattern.test(cidr))) {
  throw new Error('SSH_ALLOWED_CIDRS must be a comma-separated list of CIDR ranges');
}
process.stdout.write(JSON.stringify({
  name,
  droplet_ids: [Number(dropletId)],
  inbound_rules: [
    { protocol: 'tcp', ports: '22', sources: { addresses } },
    { protocol: 'icmp', sources: { addresses } },
  ],
  outbound_rules: [
    { protocol: 'tcp', ports: 'all', destinations: { addresses: ['0.0.0.0/0', '::/0'] } },
    { protocol: 'udp', ports: 'all', destinations: { addresses: ['0.0.0.0/0', '::/0'] } },
    { protocol: 'icmp', destinations: { addresses: ['0.0.0.0/0', '::/0'] } },
  ],
}));
EOF

do_api GET "/firewalls?per_page=200" >"${tmp_dir}/firewalls.json"
firewall_id="$(json_query "${tmp_dir}/firewalls.json" "return (payload.firewalls || []).find((row) => row.name === args[0])?.id || ''" "$DO_FIREWALL_NAME")"
if [[ -n "$firewall_id" ]]; then
  do_api PUT "/firewalls/${firewall_id}" "$(cat "${tmp_dir}/firewall-payload.json")" >"${tmp_dir}/firewall.json"
else
  do_api POST "/firewalls" "$(cat "${tmp_dir}/firewall-payload.json")" >"${tmp_dir}/firewall.json"
  firewall_id="$(json_query "${tmp_dir}/firewall.json" "return payload.firewall?.id || ''")"
fi

ok "DigitalOcean firewall ${DO_FIREWALL_NAME} configured for droplet ${droplet_id}"
ok "SSH is restricted to ${SSH_ALLOWED_CIDRS}; public 80/443 are not allowed"
