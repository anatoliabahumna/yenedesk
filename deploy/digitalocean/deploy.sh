#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: deploy.sh --release-archive <tar.gz> --release-sha <sha>
EOF
}

RELEASE_ARCHIVE=""
RELEASE_SHA=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --release-archive)
      RELEASE_ARCHIVE="$2"
      shift 2
      ;;
    --release-sha)
      RELEASE_SHA="$2"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage
      exit 1
      ;;
  esac
done

if [[ -z "$RELEASE_ARCHIVE" || -z "$RELEASE_SHA" ]]; then
  usage
  exit 1
fi

APP_ROOT="${APP_ROOT:-/opt/yenedesk}"
RELEASES_DIR="${RELEASES_DIR:-${APP_ROOT}/releases}"
CURRENT_LINK="${CURRENT_LINK:-${APP_ROOT}/current}"
SHARED_DIR="${SHARED_DIR:-${APP_ROOT}/shared}"
STATE_DIR="${STATE_DIR:-${SHARED_DIR}/release-state}"
DEPLOYMENTS_STATE_DIR="${STATE_DIR}/deployments"
SHARED_ENV_FILE="${SHARED_ENV_FILE:-${SHARED_DIR}/backend.env}"
MIGRATION_ENV_FILE="${MIGRATION_ENV_FILE:-${SHARED_DIR}/migration.env}"
SYSTEM_CONFIG_DIR="${SYSTEM_CONFIG_DIR:-${SHARED_DIR}/system}"
BACKUP_DIR="${BACKUP_DIR:-/var/lib/yenedesk/backups}"
DATABASE_PATH="${DATABASE_PATH:-/var/lib/yenedesk/database.db}"
BACKEND_SERVICE="${BACKEND_SERVICE:-yenedesk-backend}"
APP_GROUP="${APP_GROUP:-www-data}"
BOT_HOSTNAME="${BOT_HOSTNAME:-}"
SKIP_SQLITE_BACKUP="${SKIP_SQLITE_BACKUP:-}"
VERIFY_SCRIPT_RELATIVE="deploy/digitalocean/verify.sh"
BACKUP_SCRIPT_RELATIVE="deploy/digitalocean/sqlite-backup.js"
VALIDATE_ENV_SCRIPT_RELATIVE="deploy/digitalocean/validate-cloud-env.sh"
VALIDATE_ORIGIN_CONFIG_SCRIPT_RELATIVE="deploy/digitalocean/validate-origin-config.sh"
APPLY_MIGRATIONS_SCRIPT_RELATIVE="deploy/digitalocean/apply-postgres-migrations.sh"

NEW_RELEASE="${RELEASES_DIR}/${RELEASE_SHA}"
PREVIOUS_TARGET=""
PREVIOUS_SHA=""
ROLLED_FORWARD="0"
TEMP_RELEASE=""

if [[ ! -f "$RELEASE_ARCHIVE" ]]; then
  echo "Release archive does not exist: $RELEASE_ARCHIVE" >&2
  exit 1
fi

mkdir -p "$RELEASES_DIR" "$STATE_DIR" "$DEPLOYMENTS_STATE_DIR" "$BACKUP_DIR"

if [[ ! -f "$SHARED_ENV_FILE" ]]; then
  echo "Shared environment file is missing: $SHARED_ENV_FILE" >&2
  exit 1
fi

if [[ -L "$CURRENT_LINK" || -d "$CURRENT_LINK" ]]; then
  PREVIOUS_TARGET="$(readlink -f "$CURRENT_LINK" || true)"
fi

if [[ -n "$PREVIOUS_TARGET" && "$PREVIOUS_TARGET" != "$CURRENT_LINK" ]]; then
  PREVIOUS_SHA="$(basename "$PREVIOUS_TARGET")"
fi

switch_current_link() {
  local target="$1"
  local link_dir
  local temp_link

  link_dir="$(dirname "$CURRENT_LINK")"
  temp_link="${link_dir}/.current-link-${RELEASE_SHA}-$$"

  ln -sfn "$target" "$temp_link"
  mv -Tf "$temp_link" "$CURRENT_LINK"
}

cleanup_temp_release() {
  if [[ -n "$TEMP_RELEASE" && -d "$TEMP_RELEASE" ]]; then
    rm -rf "$TEMP_RELEASE"
  fi
}

env_value() {
  local key="$1"
  if [[ ! -f "$SHARED_ENV_FILE" ]]; then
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
  ' "$SHARED_ENV_FILE"
}

should_skip_sqlite_backup() {
  local data_backend
  local database_url
  data_backend="$(env_value DATA_BACKEND | tr '[:upper:]' '[:lower:]')"
  database_url="$(env_value DATABASE_URL)"

  [[ "$SKIP_SQLITE_BACKUP" == "1" ]] && return 0
  [[ "$data_backend" == "postgres" || "$data_backend" == "supabase" ]] && return 0
  [[ -n "$database_url" ]] && return 0
  return 1
}

diagnostics() {
  echo "Deploy diagnostics:" >&2
  echo "requested_release=${RELEASE_SHA}" >&2

  if [[ -L "$CURRENT_LINK" || -d "$CURRENT_LINK" ]]; then
    echo "current_target=$(readlink -f "$CURRENT_LINK" || true)" >&2
  fi

  if [[ -f "${STATE_DIR}/current" ]]; then
    echo "state_current=$(tr -d '\n' <"${STATE_DIR}/current")" >&2
  fi

  if [[ -f "${STATE_DIR}/previous" ]]; then
    echo "state_previous=$(tr -d '\n' <"${STATE_DIR}/previous")" >&2
  fi

  sudo systemctl status "${BACKEND_SERVICE}" --no-pager || true
  sudo journalctl -u "${BACKEND_SERVICE}" -n 100 --no-pager || true
}

rollback_on_error() {
  local exit_code="$1"
  set +e

  if [[ "$ROLLED_FORWARD" == "1" && -n "$PREVIOUS_TARGET" && -d "$PREVIOUS_TARGET" ]]; then
    echo "Deployment failed; rolling back to ${PREVIOUS_SHA}" >&2
    switch_current_link "$PREVIOUS_TARGET" || true
    printf '%s\n' "$PREVIOUS_SHA" >"${STATE_DIR}/current"
    printf '%s\n' "$RELEASE_SHA" >"${STATE_DIR}/previous"
    sudo systemctl restart "${BACKEND_SERVICE}" || true
  fi

  diagnostics
  exit "$exit_code"
}

trap 'rollback_on_error $?' ERR
trap cleanup_temp_release EXIT

if [[ "$PREVIOUS_TARGET" == "$NEW_RELEASE" && -d "$NEW_RELEASE" ]]; then
  echo "Release ${RELEASE_SHA} is already active; verifying current release"
  ENV_FILE="$SHARED_ENV_FILE" BOT_HOSTNAME="$BOT_HOSTNAME" bash "${NEW_RELEASE}/${VERIFY_SCRIPT_RELATIVE}"
  exit 0
fi

TEMP_RELEASE="$(mktemp -d "${RELEASES_DIR}/.${RELEASE_SHA}.tmp.XXXXXX")"
tar -xzf "$RELEASE_ARCHIVE" -C "$TEMP_RELEASE"

if [[ ! -f "${TEMP_RELEASE}/backend/package-lock.json" ]]; then
  echo "Release archive is missing backend/package-lock.json" >&2
  exit 1
fi

if [[ ! -d "${TEMP_RELEASE}/frontend/dist" ]]; then
  echo "Release archive is missing frontend/dist" >&2
  exit 1
fi

if [[ ! -f "${TEMP_RELEASE}/${VERIFY_SCRIPT_RELATIVE}" ]]; then
  echo "Release archive is missing ${VERIFY_SCRIPT_RELATIVE}" >&2
  exit 1
fi

if [[ ! -f "${TEMP_RELEASE}/${VALIDATE_ENV_SCRIPT_RELATIVE}" ]]; then
  echo "Release archive is missing ${VALIDATE_ENV_SCRIPT_RELATIVE}" >&2
  exit 1
fi

if [[ ! -f "${TEMP_RELEASE}/${VALIDATE_ORIGIN_CONFIG_SCRIPT_RELATIVE}" ]]; then
  echo "Release archive is missing ${VALIDATE_ORIGIN_CONFIG_SCRIPT_RELATIVE}" >&2
  exit 1
fi

if [[ ! -f "${TEMP_RELEASE}/${APPLY_MIGRATIONS_SCRIPT_RELATIVE}" ]]; then
  echo "Release archive is missing ${APPLY_MIGRATIONS_SCRIPT_RELATIVE}" >&2
  exit 1
fi

if [[ ! -f "${TEMP_RELEASE}/${BACKUP_SCRIPT_RELATIVE}" ]]; then
  echo "Release archive is missing ${BACKUP_SCRIPT_RELATIVE}" >&2
  exit 1
fi

BACKEND_ENV_FILE="$SHARED_ENV_FILE" bash "${TEMP_RELEASE}/${VALIDATE_ENV_SCRIPT_RELATIVE}" "$SHARED_ENV_FILE"
BACKEND_ENV_FILE="$SHARED_ENV_FILE" SYSTEM_CONFIG_DIR="$SYSTEM_CONFIG_DIR" \
  bash "${TEMP_RELEASE}/${VALIDATE_ORIGIN_CONFIG_SCRIPT_RELATIVE}" "$SHARED_ENV_FILE"
BACKEND_ENV_FILE="$SHARED_ENV_FILE" MIGRATION_ENV_FILE="$MIGRATION_ENV_FILE" \
  bash "${TEMP_RELEASE}/${APPLY_MIGRATIONS_SCRIPT_RELATIVE}" "$SHARED_ENV_FILE"

(
  cd "${TEMP_RELEASE}/backend"
  npm ci --omit=dev
)

rm -rf "$NEW_RELEASE"
mv "$TEMP_RELEASE" "$NEW_RELEASE"
TEMP_RELEASE=""

chgrp -R "$APP_GROUP" "$NEW_RELEASE"
chmod -R g+rX "$NEW_RELEASE"

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_path=""
if should_skip_sqlite_backup; then
  echo "Skipping SQLite backup for Postgres/Supabase deployment"
else
  backup_path="${BACKUP_DIR}/yenedesk-${timestamp}-${RELEASE_SHA}.db"
  BACKEND_NODE_MODULES="${NEW_RELEASE}/backend/node_modules" \
    node "${NEW_RELEASE}/${BACKUP_SCRIPT_RELATIVE}" "$DATABASE_PATH" "$backup_path"
fi

if [[ -n "$backup_path" ]]; then
  mapfile -t old_backups < <(ls -1dt "${BACKUP_DIR}"/yenedesk-*.db 2>/dev/null | sed -n '11,$p')
  if [[ ${#old_backups[@]} -gt 0 ]]; then
    rm -f "${old_backups[@]}"
  fi
fi

switch_current_link "$NEW_RELEASE"
ROLLED_FORWARD="1"

sudo systemctl restart "${BACKEND_SERVICE}"

ENV_FILE="$SHARED_ENV_FILE" BOT_HOSTNAME="$BOT_HOSTNAME" bash "${NEW_RELEASE}/${VERIFY_SCRIPT_RELATIVE}"

printf '%s\n' "$RELEASE_SHA" >"${STATE_DIR}/current"
printf '%s\n' "$PREVIOUS_SHA" >"${STATE_DIR}/previous"

deployed_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
node - "$RELEASE_SHA" "$PREVIOUS_SHA" "$backup_path" "$deployed_at" "${STATE_DIR}/last-deploy.json" "${DEPLOYMENTS_STATE_DIR}/${RELEASE_SHA}.json" <<'EOF'
const fs = require('node:fs');
const [sha, previousSha, backupPath, deployedAt, lastPath, releasePath] = process.argv.slice(2);
const payload = {
  sha,
  previousSha: previousSha || null,
  backupPath,
  deployedAt,
  status: 'succeeded',
  actor: process.env.USER || 'deploy',
  health: { verifiedAt: deployedAt, ok: true },
};
fs.writeFileSync(lastPath, `${JSON.stringify(payload, null, 2)}\n`);
fs.writeFileSync(releasePath, `${JSON.stringify(payload, null, 2)}\n`);
EOF

echo "Release ${RELEASE_SHA} deployed successfully"
