#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  CLOUDFLARE_API_TOKEN=... YENEDESK_DOMAIN=yenedesk.com [CF_TUNNEL_ID=...] \
  DIGITALOCEAN_ACCESS_TOKEN=... PUBLIC_ORIGIN_IP=203.0.113.20 \
    verify-cloud-edge-apis.sh

Checks read-only Cloudflare and DigitalOcean API state for the tunnel-only
controlled beta. CF_TUNNEL_ID is optional when the app and API hostnames already
point at the same Cloudflare Tunnel CNAME. The script never prints API tokens.
EOF
}

CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN:-}"
DIGITALOCEAN_ACCESS_TOKEN="${DIGITALOCEAN_ACCESS_TOKEN:-}"
YENEDESK_DOMAIN="${YENEDESK_DOMAIN:-yenedesk.com}"
CF_ZONE_ID="${CF_ZONE_ID:-}"
CF_ACCOUNT_ID="${CF_ACCOUNT_ID:-}"
CF_TUNNEL_ID="${CF_TUNNEL_ID:-}"
PUBLIC_ORIGIN_IP="${PUBLIC_ORIGIN_IP:-}"
DO_DROPLET_ID="${DO_DROPLET_ID:-}"
DO_DROPLET_NAME="${DO_DROPLET_NAME:-ubuntu-s-1vcpu-1gb-fra1}"
DO_FIREWALL_ID="${DO_FIREWALL_ID:-}"
DO_FIREWALL_NAME="${DO_FIREWALL_NAME:-}"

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

cf_api() {
  local method="$1"
  local path="$2"
  curl --fail --silent --show-error \
    --request "$method" \
    --header "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
    --header "Content-Type: application/json" \
    "https://api.cloudflare.com/client/v4${path}"
}

do_api() {
  local method="$1"
  local path="$2"
  curl --fail --silent --show-error \
    --request "$method" \
    --header "Authorization: Bearer ${DIGITALOCEAN_ACCESS_TOKEN}" \
    --header "Content-Type: application/json" \
    "https://api.digitalocean.com/v2${path}"
}

json_query() {
  local file="$1"
  local script="$2"
  node - "$file" "$script" <<'EOF'
const fs = require('node:fs');
const [file, script] = process.argv.slice(2);
const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
const result = new Function('payload', script)(payload);
if (result !== undefined && result !== null) process.stdout.write(String(result));
EOF
}

require_cmd curl
require_cmd node

tmp_dir="$(mktemp -d)"
cleanup() {
  rm -rf "$tmp_dir"
}
trap cleanup EXIT

if [[ -z "$CLOUDFLARE_API_TOKEN" ]]; then
  usage >&2
  fail "CLOUDFLARE_API_TOKEN is required"
fi

if [[ -z "$CF_ZONE_ID" ]]; then
  cf_api GET "/zones?name=${YENEDESK_DOMAIN}" >"${tmp_dir}/cf-zone.json"
  CF_ZONE_ID="$(json_query "${tmp_dir}/cf-zone.json" "return (payload.result || [])[0]?.id || ''")"
  discovered_account_id="$(json_query "${tmp_dir}/cf-zone.json" "return (payload.result || [])[0]?.account?.id || ''")"
else
  cf_api GET "/zones/${CF_ZONE_ID}" >"${tmp_dir}/cf-zone.json"
  discovered_account_id="$(json_query "${tmp_dir}/cf-zone.json" "return payload.result?.account?.id || ''")"
fi

if [[ -z "$CF_ACCOUNT_ID" ]]; then
  CF_ACCOUNT_ID="$discovered_account_id"
fi

if [[ -z "$CF_ZONE_ID" ]]; then
  fail "Cloudflare zone was not found for ${YENEDESK_DOMAIN}"
fi

target=""
if [[ -n "$CF_TUNNEL_ID" ]]; then
  target="${CF_TUNNEL_ID}.cfargotunnel.com"
fi
discovered_target=""
for hostname in "app.${YENEDESK_DOMAIN}" "api.${YENEDESK_DOMAIN}"; do
  cf_api GET "/zones/${CF_ZONE_ID}/dns_records?name=${hostname}" >"${tmp_dir}/cf-dns-${hostname}.json"
  hostname_target="$(
    node - "${tmp_dir}/cf-dns-${hostname}.json" "$hostname" "$target" <<'EOF'
const fs = require('node:fs');
const [file, expectedName, expectedTarget] = process.argv.slice(2);
const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
const exact = (payload.result || []).filter((row) => row.name === expectedName);
const hasPublicAddress = exact.some((row) => row.type === 'A' || row.type === 'AAAA');
if (
  exact.length !== 1 ||
  hasPublicAddress ||
  exact[0].type !== 'CNAME' ||
  exact[0].proxied !== true
) {
  process.exit(1);
}
if (expectedTarget && exact[0].content !== expectedTarget) {
  process.exit(1);
}
if (!expectedTarget && !/^[a-z0-9-]+\.cfargotunnel\.com$/i.test(exact[0].content || '')) {
  process.exit(1);
}
process.stdout.write(exact[0].content);
EOF
  )" || fail "Cloudflare DNS ${hostname} must be exactly one proxied CNAME to ${target:-a Cloudflare Tunnel target}"
  if [[ -z "$discovered_target" ]]; then
    discovered_target="$hostname_target"
  elif [[ "$hostname_target" != "$discovered_target" ]]; then
    fail "Cloudflare DNS app/API hosts must point to the same tunnel CNAME"
  fi
  ok "Cloudflare DNS ${hostname} points to the configured tunnel"
done
target="$discovered_target"
if [[ -z "$CF_TUNNEL_ID" ]]; then
  CF_TUNNEL_ID="${target%.cfargotunnel.com}"
fi
if [[ -z "$CF_TUNNEL_ID" || "$target" == "$CF_TUNNEL_ID" ]]; then
  fail "CF_TUNNEL_ID could not be inferred from Cloudflare DNS"
fi

if [[ -n "$CF_ACCOUNT_ID" ]]; then
  cf_api GET "/accounts/${CF_ACCOUNT_ID}/cfd_tunnel/${CF_TUNNEL_ID}" >"${tmp_dir}/cf-tunnel.json" || fail "Cloudflare tunnel ${CF_TUNNEL_ID} was not readable"
  deleted_at="$(json_query "${tmp_dir}/cf-tunnel.json" "return payload.result?.deleted_at || ''")"
  if [[ -n "$deleted_at" ]]; then
    fail "Cloudflare tunnel ${CF_TUNNEL_ID} is deleted"
  fi
  ok "Cloudflare tunnel exists and is not deleted"
fi

if [[ -z "$DIGITALOCEAN_ACCESS_TOKEN" ]]; then
  ok "DigitalOcean checks skipped because DIGITALOCEAN_ACCESS_TOKEN is not set"
  exit 0
fi

if [[ -n "$DO_DROPLET_ID" ]]; then
  do_api GET "/droplets/${DO_DROPLET_ID}" >"${tmp_dir}/do-droplet.json"
else
  do_api GET "/droplets?per_page=200" >"${tmp_dir}/do-droplets.json"
  if ! node - "${tmp_dir}/do-droplets.json" "${tmp_dir}/do-droplet.json" "$DO_DROPLET_NAME" "$PUBLIC_ORIGIN_IP" <<'EOF'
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
  then
    fail "DigitalOcean droplet was not found by DO_DROPLET_NAME or PUBLIC_ORIGIN_IP"
  fi
fi

origin_ip="$(json_query "${tmp_dir}/do-droplet.json" "return (payload.droplet?.networks?.v4 || []).find((network) => network.type === 'public')?.ip_address || ''")"
if [[ -z "$origin_ip" ]]; then
  fail "DigitalOcean droplet has no public IPv4 address"
fi
if [[ -n "$PUBLIC_ORIGIN_IP" && "$origin_ip" != "$PUBLIC_ORIGIN_IP" ]]; then
  fail "PUBLIC_ORIGIN_IP does not match DigitalOcean droplet public IPv4"
fi
ok "DigitalOcean droplet public IPv4 matches PUBLIC_ORIGIN_IP"

if [[ -n "$DO_FIREWALL_ID" || -n "$DO_FIREWALL_NAME" ]]; then
  do_api GET "/firewalls?per_page=200" >"${tmp_dir}/do-firewalls.json"
  if ! node - "${tmp_dir}/do-firewalls.json" "${tmp_dir}/do-firewall.json" "$DO_FIREWALL_ID" "$DO_FIREWALL_NAME" <<'EOF'
const fs = require('node:fs');
const [sourceFile, targetFile, firewallId, firewallName] = process.argv.slice(2);
const payload = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
const rows = payload.firewalls || [];
const match =
  (firewallId ? rows.find((row) => row.id === firewallId) : null) ||
  (firewallName ? rows.find((row) => row.name === firewallName) : null);
if (!match) process.exit(1);
fs.writeFileSync(targetFile, JSON.stringify({ firewall: match }));
EOF
  then
    fail "DigitalOcean firewall was not found"
  fi
  if ! node - "${tmp_dir}/do-firewall.json" "${tmp_dir}/do-droplet.json" <<'EOF'
const fs = require('node:fs');
const [firewallFile, dropletFile] = process.argv.slice(2);
const { firewall } = JSON.parse(fs.readFileSync(firewallFile, 'utf8'));
const { droplet } = JSON.parse(fs.readFileSync(dropletFile, 'utf8'));
const publicCidrs = new Set(['0.0.0.0/0', '::/0']);
const dropletIds = new Set(firewall.droplet_ids || []);
const firewallTags = new Set(firewall.tags || []);
const dropletTags = new Set(droplet.tags || []);

function portTokenExposes(portToken, watchedPorts) {
  const token = String(portToken || '').trim().toLowerCase();
  if (!token || token === 'all') return true;
  const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    return watchedPorts.some((port) => start <= port && port <= end);
  }
  const value = Number(token);
  return Number.isInteger(value) && watchedPorts.includes(value);
}

function ruleExposes(rule, watchedPorts) {
  if (rule.protocol !== 'tcp') return false;
  const hasPublicSource = (rule.sources?.addresses || []).some((cidr) => publicCidrs.has(cidr));
  if (!hasPublicSource) return false;
  return String(rule.ports || '')
    .split(',')
    .some((portToken) => portTokenExposes(portToken, watchedPorts));
}

const appliesToDroplet =
  dropletIds.has(droplet.id) ||
  [...dropletTags].some((tag) => firewallTags.has(tag));
const exposesPublicOrigin = (firewall.inbound_rules || []).some((rule) => ruleExposes(rule, [80, 443]));
const exposesPublicSsh = (firewall.inbound_rules || []).some((rule) => ruleExposes(rule, [22]));

if (!appliesToDroplet || exposesPublicOrigin || exposesPublicSsh) {
  process.exit(1);
}
EOF
  then
    fail "DigitalOcean firewall must apply to the droplet and must not allow public inbound SSH or 80/443"
  fi
  ok "DigitalOcean firewall applies to the droplet and blocks public SSH and 80/443"
else
  ok "DigitalOcean firewall API check skipped because DO_FIREWALL_ID/DO_FIREWALL_NAME is not set"
fi
