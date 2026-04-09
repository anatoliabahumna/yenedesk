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
SHARED_ENV_FILE="${SHARED_ENV_FILE:-${SHARED_DIR}/backend.env}"
BACKUP_DIR="${BACKUP_DIR:-/var/lib/yenedesk/backups}"
DATABASE_PATH="${DATABASE_PATH:-/var/lib/yenedesk/database.db}"
BACKEND_SERVICE="${BACKEND_SERVICE:-yenedesk-backend}"
VERIFY_SCRIPT_RELATIVE="deploy/digitalocean/verify.sh"
BACKUP_SCRIPT_RELATIVE="deploy/digitalocean/sqlite-backup.js"
SYSTEMD_UNIT_PATH="/etc/systemd/system/${BACKEND_SERVICE}.service"
WATCHDOG_SERVICE_PATH="/etc/systemd/system/yenedesk-watchdog.service"
WATCHDOG_TIMER_PATH="/etc/systemd/system/yenedesk-watchdog.timer"
NGINX_DESK_PATH="/etc/nginx/sites-available/yenedesk-desk-local"
NGINX_BOT_PATH="/etc/nginx/sites-available/yenedesk-bot"
APP_GROUP="${APP_GROUP:-www-data}"
BOT_HOSTNAME="${BOT_HOSTNAME:-}"

NEW_RELEASE="${RELEASES_DIR}/${RELEASE_SHA}"
PREVIOUS_TARGET=""
PREVIOUS_SHA=""
ROLLED_FORWARD="0"

if [[ -L "$CURRENT_LINK" || -d "$CURRENT_LINK" ]]; then
  PREVIOUS_TARGET="$(readlink -f "$CURRENT_LINK" || true)"
fi

if [[ -n "$PREVIOUS_TARGET" && "$PREVIOUS_TARGET" != "$CURRENT_LINK" ]]; then
  PREVIOUS_SHA="$(basename "$PREVIOUS_TARGET")"
fi

diagnostics() {
  echo "Deploy diagnostics:" >&2
  if [[ -f "${STATE_DIR}/current" ]]; then
    echo "current=$(tr -d '\n' <"${STATE_DIR}/current")" >&2
  fi
  if [[ -f "${STATE_DIR}/previous" ]]; then
    echo "previous=$(tr -d '\n' <"${STATE_DIR}/previous")" >&2
  fi
  sudo systemctl status "${BACKEND_SERVICE}" --no-pager || true
  sudo journalctl -u "${BACKEND_SERVICE}" -n 100 --no-pager || true
}

rollback_on_error() {
  local exit_code="$1"
  if [[ "$ROLLED_FORWARD" == "1" && -n "$PREVIOUS_TARGET" && "$PREVIOUS_TARGET" != "$CURRENT_LINK" && -d "$PREVIOUS_TARGET" ]]; then
    ln -sfn "$PREVIOUS_TARGET" "${CURRENT_LINK}.tmp"
    mv -Tf "${CURRENT_LINK}.tmp" "$CURRENT_LINK"
    printf '%s\n' "$PREVIOUS_SHA" >"${STATE_DIR}/current"
    printf '%s\n' "$RELEASE_SHA" >"${STATE_DIR}/previous"

    sudo systemctl restart "${BACKEND_SERVICE}" || true
  fi

  diagnostics
  exit "$exit_code"
}

trap 'rollback_on_error $?' ERR

mkdir -p "$RELEASES_DIR" "$STATE_DIR" "$BACKUP_DIR"

if [[ ! -f "$SHARED_ENV_FILE" ]]; then
  echo "Shared environment file is missing: $SHARED_ENV_FILE" >&2
  exit 1
fi

for required_symlink in "$SYSTEMD_UNIT_PATH" "$WATCHDOG_SERVICE_PATH" "$WATCHDOG_TIMER_PATH" "$NGINX_DESK_PATH" "$NGINX_BOT_PATH"; do
  if [[ ! -e "$required_symlink" ]]; then
    echo "Server bootstrap is incomplete; missing: $required_symlink" >&2
    exit 1
  fi
done

rm -rf "$NEW_RELEASE"
mkdir -p "$NEW_RELEASE"
tar -xzf "$RELEASE_ARCHIVE" -C "$NEW_RELEASE"

(cd "${NEW_RELEASE}/backend" && npm ci --omit=dev)

chgrp -R "$APP_GROUP" "$NEW_RELEASE"
chmod -R g+rX "$NEW_RELEASE"

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_path="${BACKUP_DIR}/yenedesk-${timestamp}-${RELEASE_SHA}.db"
BACKEND_NODE_MODULES="${NEW_RELEASE}/backend/node_modules" \
  node "${NEW_RELEASE}/${BACKUP_SCRIPT_RELATIVE}" "$DATABASE_PATH" "$backup_path"
ls -1dt "${BACKUP_DIR}"/yenedesk-*.db 2>/dev/null | tail -n +11 | xargs -r rm -f

ln -sfn "$NEW_RELEASE" "${CURRENT_LINK}.tmp"
mv -Tf "${CURRENT_LINK}.tmp" "$CURRENT_LINK"
ROLLED_FORWARD="1"

sudo systemctl restart "${BACKEND_SERVICE}"

BOT_HOSTNAME="$BOT_HOSTNAME" bash "${NEW_RELEASE}/${VERIFY_SCRIPT_RELATIVE}"

printf '%s\n' "$RELEASE_SHA" >"${STATE_DIR}/current"
printf '%s\n' "$PREVIOUS_SHA" >"${STATE_DIR}/previous"

ls -1dt "${RELEASES_DIR}"/*/ 2>/dev/null | tail -n +6 | xargs -r rm -rf

echo "Release ${RELEASE_SHA} deployed successfully"
