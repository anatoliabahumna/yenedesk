#!/usr/bin/env bash
set -euo pipefail

require_env() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "Missing required environment variable: ${name}" >&2
    exit 1
  fi
}

require_env DIGITALOCEAN_ACCESS_TOKEN

REGION="${DO_REGION:-fra1}"
SIZE="${DO_SIZE:-s-1vcpu-1gb}"
IMAGE="${DO_IMAGE:-ubuntu-24-04-x64}"
VPC_UUID="${DO_VPC_UUID:-0968f212-ea76-4e86-a283-e1ee5323dd9b}"
DROPLET_NAME="${DO_DROPLET_NAME:-ubuntu-s-1vcpu-1gb-fra1}"
SSH_KEY_PATH="${DO_SSH_KEY_PATH:-$HOME/.ssh/id_ed25519.pub}"
SSH_KEY_NAME="${DO_SSH_KEY_NAME:-yenedesk-$(hostname -s)-$(date -u +%Y%m%d)}"

if [[ ! -f "$SSH_KEY_PATH" ]]; then
  echo "SSH public key not found: ${SSH_KEY_PATH}" >&2
  exit 1
fi

api() {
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
  curl "${args[@]}" "https://api.digitalocean.com/v2${path}"
}

json_value() {
  local file="$1"
  local script="$2"
  node - "$file" "$script" <<'EOF'
const fs = require('node:fs');
const [file, script] = process.argv.slice(2);
const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
const fn = new Function('payload', script);
const result = fn(payload);
if (result !== undefined && result !== null) process.stdout.write(String(result));
EOF
}

tmp_dir="$(mktemp -d)"
cleanup() {
  rm -rf "$tmp_dir"
}
trap cleanup EXIT

public_key="$(tr -d '\n' <"$SSH_KEY_PATH")"

api GET "/account/keys?per_page=200" >"${tmp_dir}/keys.json"
ssh_key_id="$(node - "$public_key" "$SSH_KEY_NAME" "${tmp_dir}/keys.json" <<'EOF'
const fs = require('node:fs');
const [publicKey, keyName, file] = process.argv.slice(2);
const keys = JSON.parse(fs.readFileSync(file, 'utf8')).ssh_keys || [];
const match = keys.find((key) => key.public_key === publicKey || key.name === keyName);
if (match) process.stdout.write(String(match.id));
EOF
)"

if [[ -z "$ssh_key_id" ]]; then
  node - "$SSH_KEY_NAME" "$public_key" >"${tmp_dir}/key-payload.json" <<'EOF'
const [name, public_key] = process.argv.slice(2);
process.stdout.write(JSON.stringify({ name, public_key }));
EOF
  api POST "/account/keys" "$(cat "${tmp_dir}/key-payload.json")" >"${tmp_dir}/created-key.json"
  ssh_key_id="$(json_value "${tmp_dir}/created-key.json" "return payload.ssh_key && payload.ssh_key.id")"
fi

api GET "/droplets?per_page=200" >"${tmp_dir}/droplets.json"
existing="$(node - "$DROPLET_NAME" "${tmp_dir}/droplets.json" <<'EOF'
const fs = require('node:fs');
const [name, file] = process.argv.slice(2);
const droplets = JSON.parse(fs.readFileSync(file, 'utf8')).droplets || [];
const match = droplets.find((droplet) => droplet.name === name);
if (!match) process.exit(0);
const ipv4 = (match.networks?.v4 || []).find((network) => network.type === 'public')?.ip_address || '';
process.stdout.write(JSON.stringify({ id: match.id, status: match.status, ip: ipv4 }));
EOF
)"

if [[ -n "$existing" ]]; then
  printf '%s\n' "$existing"
  exit 0
fi

node - "$DROPLET_NAME" "$REGION" "$SIZE" "$IMAGE" "$ssh_key_id" "$VPC_UUID" >"${tmp_dir}/droplet-payload.json" <<'EOF'
const [name, region, size, image, sshKeyId, vpcUuid] = process.argv.slice(2);
process.stdout.write(JSON.stringify({
  name,
  region,
  size,
  image,
  ssh_keys: [Number(sshKeyId)],
  backups: false,
  ipv6: false,
  monitoring: true,
  tags: ['yenedesk'],
  user_data: '',
  vpc_uuid: vpcUuid,
}));
EOF

api POST "/droplets" "$(cat "${tmp_dir}/droplet-payload.json")" >"${tmp_dir}/created-droplet.json"
droplet_id="$(json_value "${tmp_dir}/created-droplet.json" "return payload.droplet && payload.droplet.id")"

for _ in $(seq 1 60); do
  api GET "/droplets/${droplet_id}" >"${tmp_dir}/droplet.json"
  result="$(node - "${tmp_dir}/droplet.json" <<'EOF'
const fs = require('node:fs');
const [file] = process.argv.slice(2);
const droplet = JSON.parse(fs.readFileSync(file, 'utf8')).droplet;
const ipv4 = (droplet.networks?.v4 || []).find((network) => network.type === 'public')?.ip_address || '';
process.stdout.write(JSON.stringify({ id: droplet.id, status: droplet.status, ip: ipv4 }));
EOF
)"
  if [[ "$result" == *'"status":"active"'* && "$result" == *'"ip":"'*
  ]]; then
    printf '%s\n' "$result"
    exit 0
  fi
  sleep 5
done

printf '%s\n' "$result"
