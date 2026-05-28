#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  CLOUDFLARE_API_TOKEN=... YENEDESK_DOMAIN=yenedesk.com \
  CREATE_CLOUDFLARE_TUNNEL=1 CONFIGURE_CLOUDFLARE_TUNNEL=1 \
  CF_TUNNEL_TOKEN_FILE=/private/tmp/yenedesk-secrets/cloudflare-tunnel-token.txt \
    cloudflare-tunnel-dns.sh

Creates or reuses a Cloudflare Tunnel and replaces app/API DNS records with
proxied CNAMEs to <tunnel-id>.cfargotunnel.com. The script never prints tokens.
EOF
}

CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN:-}"
YENEDESK_DOMAIN="${YENEDESK_DOMAIN:-}"
CF_ZONE_ID="${CF_ZONE_ID:-}"
CF_ACCOUNT_ID="${CF_ACCOUNT_ID:-}"
CF_TUNNEL_ID="${CF_TUNNEL_ID:-}"
CF_TUNNEL_NAME="${CF_TUNNEL_NAME:-yenedesk-beta}"
CF_TUNNEL_TOKEN_FILE="${CF_TUNNEL_TOKEN_FILE:-}"
CREATE_CLOUDFLARE_TUNNEL="${CREATE_CLOUDFLARE_TUNNEL:-0}"
CONFIGURE_CLOUDFLARE_TUNNEL="${CONFIGURE_CLOUDFLARE_TUNNEL:-1}"
TUNNEL_SERVICE_URL="${TUNNEL_SERVICE_URL:-http://127.0.0.1:8080}"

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
  local data="${3:-}"
  local args=(
    --fail
    --silent
    --show-error
    --request "$method"
    --header "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}"
    --header "Content-Type: application/json"
  )
  if [[ -n "$data" ]]; then
    args+=(--data "$data")
  fi
  local output
  local status
  set +e
  output="$(curl "${args[@]}" "https://api.cloudflare.com/client/v4${path}" 2>&1)"
  status=$?
  set -e
  if [[ $status -ne 0 ]]; then
    echo "$output" >&2
    fail "Cloudflare API ${method} ${path} failed"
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

json_payload() {
  node - "$@" <<'EOF'
const [kind, ...args] = process.argv.slice(2);
if (kind === 'tunnel') {
  const [name, secret] = args;
  process.stdout.write(JSON.stringify({ name, config_src: 'cloudflare', tunnel_secret: secret }));
} else if (kind === 'config') {
  const [domain, service] = args;
  process.stdout.write(JSON.stringify({
    config: {
      ingress: [
        { hostname: `app.${domain}`, service },
        { hostname: `api.${domain}`, service },
        { service: 'http_status:404' },
      ],
    },
  }));
} else if (kind === 'dns') {
  const [name, target] = args;
  process.stdout.write(JSON.stringify({ type: 'CNAME', name, content: target, proxied: true, ttl: 1 }));
} else {
  process.exit(1);
}
EOF
}

random_secret() {
  node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"
}

require_cmd curl
require_cmd node

if [[ -z "$CLOUDFLARE_API_TOKEN" ]]; then
  usage >&2
  fail "CLOUDFLARE_API_TOKEN is required"
fi
if [[ -z "$YENEDESK_DOMAIN" ]]; then
  usage >&2
  fail "YENEDESK_DOMAIN is required"
fi

tmp_dir="$(mktemp -d)"
cleanup() {
  rm -rf "$tmp_dir"
}
trap cleanup EXIT

if [[ -z "$CF_ZONE_ID" ]]; then
  cf_api GET "/zones?name=${YENEDESK_DOMAIN}" >"${tmp_dir}/zone.json"
  CF_ZONE_ID="$(json_query "${tmp_dir}/zone.json" "return (payload.result || [])[0]?.id || ''")"
  discovered_account_id="$(json_query "${tmp_dir}/zone.json" "return (payload.result || [])[0]?.account?.id || ''")"
else
  cf_api GET "/zones/${CF_ZONE_ID}" >"${tmp_dir}/zone.json"
  discovered_account_id="$(json_query "${tmp_dir}/zone.json" "return payload.result?.account?.id || ''")"
fi
if [[ -z "$CF_ZONE_ID" ]]; then
  fail "Cloudflare zone was not found for ${YENEDESK_DOMAIN}"
fi
if [[ -z "$CF_ACCOUNT_ID" ]]; then
  CF_ACCOUNT_ID="$discovered_account_id"
fi
if [[ -z "$CF_ACCOUNT_ID" ]]; then
  fail "Cloudflare account id was not discoverable for ${YENEDESK_DOMAIN}"
fi

if [[ -z "$CF_TUNNEL_ID" ]]; then
  cf_api GET "/accounts/${CF_ACCOUNT_ID}/cfd_tunnel?per_page=100" >"${tmp_dir}/tunnels.json"
  CF_TUNNEL_ID="$(json_query "${tmp_dir}/tunnels.json" "return (payload.result || []).find((row) => row.name === args[0] && !row.deleted_at)?.id || ''" "$CF_TUNNEL_NAME")"
fi

if [[ -z "$CF_TUNNEL_ID" && "$CREATE_CLOUDFLARE_TUNNEL" == "1" ]]; then
  tunnel_secret="$(random_secret)"
  cf_api POST "/accounts/${CF_ACCOUNT_ID}/cfd_tunnel" \
    "$(json_payload tunnel "$CF_TUNNEL_NAME" "$tunnel_secret")" >"${tmp_dir}/created-tunnel.json"
  CF_TUNNEL_ID="$(json_query "${tmp_dir}/created-tunnel.json" "return payload.result?.id || ''")"
  ok "Cloudflare Tunnel created: ${CF_TUNNEL_ID}"
fi

if [[ -z "$CF_TUNNEL_ID" ]]; then
  fail "CF_TUNNEL_ID is required, or set CREATE_CLOUDFLARE_TUNNEL=1 with a token that can edit Cloudflare Tunnel"
fi

if [[ "$CONFIGURE_CLOUDFLARE_TUNNEL" == "1" ]]; then
  cf_api PUT "/accounts/${CF_ACCOUNT_ID}/cfd_tunnel/${CF_TUNNEL_ID}/configurations" \
    "$(json_payload config "$YENEDESK_DOMAIN" "$TUNNEL_SERVICE_URL")" >/dev/null
  ok "Cloudflare Tunnel ingress configured for app/API to ${TUNNEL_SERVICE_URL}"
fi

if [[ -n "$CF_TUNNEL_TOKEN_FILE" ]]; then
  mkdir -p "$(dirname "$CF_TUNNEL_TOKEN_FILE")"
  chmod 700 "$(dirname "$CF_TUNNEL_TOKEN_FILE")"
  cf_api GET "/accounts/${CF_ACCOUNT_ID}/cfd_tunnel/${CF_TUNNEL_ID}/token" >"${tmp_dir}/tunnel-token.json"
  json_query "${tmp_dir}/tunnel-token.json" "return payload.result || ''" >"$CF_TUNNEL_TOKEN_FILE"
  printf '\n' >>"$CF_TUNNEL_TOKEN_FILE"
  chmod 600 "$CF_TUNNEL_TOKEN_FILE"
  ok "Cloudflare Tunnel run token written to ${CF_TUNNEL_TOKEN_FILE}"
fi

target="${CF_TUNNEL_ID}.cfargotunnel.com"
for hostname in "app.${YENEDESK_DOMAIN}" "api.${YENEDESK_DOMAIN}"; do
  cf_api GET "/zones/${CF_ZONE_ID}/dns_records?name=${hostname}" >"${tmp_dir}/dns-${hostname}.json"
  node - "${tmp_dir}/dns-${hostname}.json" >"${tmp_dir}/delete-${hostname}.sh" <<'EOF'
const fs = require('node:fs');
const [file] = process.argv.slice(2);
for (const record of JSON.parse(fs.readFileSync(file, 'utf8')).result || []) {
  if (record.id) console.log(record.id);
}
EOF
  while IFS= read -r record_id; do
    [[ -z "$record_id" ]] && continue
    cf_api DELETE "/zones/${CF_ZONE_ID}/dns_records/${record_id}" >/dev/null
  done <"${tmp_dir}/delete-${hostname}.sh"
  cf_api POST "/zones/${CF_ZONE_ID}/dns_records" \
    "$(json_payload dns "$hostname" "$target")" >/dev/null
  ok "Cloudflare DNS ${hostname} points to ${target}"
done

ok "Cloudflare tunnel-only edge DNS is configured"
