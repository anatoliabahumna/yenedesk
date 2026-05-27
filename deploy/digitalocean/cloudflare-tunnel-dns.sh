#!/usr/bin/env bash
set -euo pipefail

require_env() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "Missing required environment variable: ${name}" >&2
    exit 1
  fi
}

require_env CLOUDFLARE_API_TOKEN
require_env CF_ZONE_ID
require_env CF_TUNNEL_ID
require_env YENEDESK_DOMAIN

api() {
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
  curl "${args[@]}" "https://api.cloudflare.com/client/v4${path}"
}

upsert_cname() {
  local name="$1"
  local target="${CF_TUNNEL_ID}.cfargotunnel.com"
  local tmp
  tmp="$(mktemp)"
  api GET "/zones/${CF_ZONE_ID}/dns_records?type=CNAME&name=${name}" >"$tmp"
  local record_id
  record_id="$(node - "$tmp" <<'EOF'
const fs = require('node:fs');
const [file] = process.argv.slice(2);
const result = JSON.parse(fs.readFileSync(file, 'utf8')).result || [];
if (result[0]) process.stdout.write(result[0].id);
EOF
)"
  rm -f "$tmp"

  local payload
  payload="$(node - "$name" "$target" <<'EOF'
const [name, content] = process.argv.slice(2);
process.stdout.write(JSON.stringify({
  type: 'CNAME',
  name,
  content,
  proxied: true,
  ttl: 1,
}));
EOF
)"

  if [[ -n "$record_id" ]]; then
    api PUT "/zones/${CF_ZONE_ID}/dns_records/${record_id}" "$payload" >/dev/null
  else
    api POST "/zones/${CF_ZONE_ID}/dns_records" "$payload" >/dev/null
  fi
}

upsert_cname "app.${YENEDESK_DOMAIN}"
upsert_cname "api.${YENEDESK_DOMAIN}"

printf 'Cloudflare CNAMEs point app.%s and api.%s to tunnel %s\n' \
  "$YENEDESK_DOMAIN" "$YENEDESK_DOMAIN" "$CF_TUNNEL_ID"
