#!/usr/bin/env bash
set -euo pipefail

TARGET="${1:-previous}"

APP_ROOT="${APP_ROOT:-/opt/yenedesk}"
CURRENT_LINK="${CURRENT_LINK:-${APP_ROOT}/current}"
STATE_DIR="${STATE_DIR:-${APP_ROOT}/shared/release-state}"
BACKEND_SERVICE="${BACKEND_SERVICE:-yenedesk-backend}"

switch_current_link() {
  local target="$1"
  local link_dir
  local temp_link

  link_dir="$(dirname "$CURRENT_LINK")"
  temp_link="${link_dir}/.rollback-link-$$"

  ln -sfn "$target" "$temp_link"
  mv -Tf "$temp_link" "$CURRENT_LINK"
}

if [[ "$TARGET" != "previous" ]]; then
  echo "Only 'previous' rollback is supported." >&2
  exit 1
fi

if [[ ! -f "${STATE_DIR}/previous" ]]; then
  echo "No previous release is recorded." >&2
  exit 1
fi

previous_sha="$(tr -d '\n' <"${STATE_DIR}/previous")"
if [[ -z "$previous_sha" ]]; then
  echo "Previous release pointer is empty." >&2
  exit 1
fi

previous_release="${APP_ROOT}/releases/${previous_sha}"
if [[ ! -d "$previous_release" ]]; then
  echo "Previous release directory does not exist: $previous_release" >&2
  exit 1
fi

current_target="$(readlink -f "$CURRENT_LINK" || true)"
current_sha=""
if [[ -n "$current_target" ]]; then
  current_sha="$(basename "$current_target")"
fi

switch_current_link "$previous_release"
printf '%s\n' "$previous_sha" >"${STATE_DIR}/current"
printf '%s\n' "$current_sha" >"${STATE_DIR}/previous"

sudo systemctl restart "$BACKEND_SERVICE"

rolled_back_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
cat >"${STATE_DIR}/rollback-notes.json" <<EOF
{
  "rolledBackAt": "${rolled_back_at}",
  "fromSha": "${current_sha}",
  "toSha": "${previous_sha}",
  "status": "succeeded"
}
EOF

echo "Rolled back to ${previous_sha}"
