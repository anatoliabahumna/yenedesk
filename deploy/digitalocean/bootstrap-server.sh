#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="${APP_ROOT:-/opt/yenedesk}"
DEPLOY_USER="${DEPLOY_USER:-yenedesk-deploy}"
APP_USER="${APP_USER:-yenedesk}"
APP_GROUP="${APP_GROUP:-www-data}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

id "$APP_USER" >/dev/null 2>&1 || {
  echo "Missing app user: $APP_USER" >&2
  exit 1
}

if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  useradd --create-home --home-dir "/home/${DEPLOY_USER}" --shell /bin/bash "$DEPLOY_USER"
fi

usermod -aG "$APP_GROUP" "$DEPLOY_USER"

mkdir -p \
  "${APP_ROOT}/releases" \
  "${APP_ROOT}/shared/release-state" \
  "${APP_ROOT}/shared/system" \
  "${APP_ROOT}/shared/bin" \
  /var/lib/yenedesk/backups

chown "${DEPLOY_USER}:${APP_GROUP}" "$APP_ROOT"
chown -R "${DEPLOY_USER}:${APP_GROUP}" \
  "${APP_ROOT}/releases" \
  "${APP_ROOT}/shared/release-state" \
  "${APP_ROOT}/shared/system" \
  "${APP_ROOT}/shared/bin" \
  /var/lib/yenedesk/backups

chmod 2775 \
  "${APP_ROOT}/releases" \
  "${APP_ROOT}/shared/release-state" \
  "${APP_ROOT}/shared/system" \
  "${APP_ROOT}/shared/bin" \
  /var/lib/yenedesk/backups

if [[ ! -f "${APP_ROOT}/shared/backend.env" && -f "${APP_ROOT}/backend/.env" ]]; then
  cp "${APP_ROOT}/backend/.env" "${APP_ROOT}/shared/backend.env"
fi

if [[ -f "${APP_ROOT}/shared/backend.env" ]]; then
  chown root:root "${APP_ROOT}/shared/backend.env"
  chmod 640 "${APP_ROOT}/shared/backend.env"
fi

cp "${SCRIPT_DIR}/yenedesk-backend.service" "${APP_ROOT}/shared/system/yenedesk-backend.service"
cp "${SCRIPT_DIR}/yenedesk-watchdog.service" "${APP_ROOT}/shared/system/yenedesk-watchdog.service"
cp "${SCRIPT_DIR}/yenedesk-watchdog.timer" "${APP_ROOT}/shared/system/yenedesk-watchdog.timer"
cp "${SCRIPT_DIR}/nginx-desk-local.conf" "${APP_ROOT}/shared/system/nginx-desk-local.conf"
cp "${SCRIPT_DIR}/nginx-bot.conf" "${APP_ROOT}/shared/system/nginx-bot.conf"
cp "${SCRIPT_DIR}/yenedesk-watchdog.sh" "${APP_ROOT}/shared/bin/yenedesk-watchdog.sh"
chmod 755 "${APP_ROOT}/shared/bin/yenedesk-watchdog.sh"
chown -R "${DEPLOY_USER}:${APP_GROUP}" "${APP_ROOT}/shared/system" "${APP_ROOT}/shared/bin"
chmod -R g+rX "${APP_ROOT}/shared/system" "${APP_ROOT}/shared/bin"

install -m 0440 "${SCRIPT_DIR}/yenedesk-deploy.sudoers" /etc/sudoers.d/yenedesk-deploy

ln -sfn "${APP_ROOT}/shared/system/yenedesk-backend.service" /etc/systemd/system/yenedesk-backend.service
ln -sfn "${APP_ROOT}/shared/system/yenedesk-watchdog.service" /etc/systemd/system/yenedesk-watchdog.service
ln -sfn "${APP_ROOT}/shared/system/yenedesk-watchdog.timer" /etc/systemd/system/yenedesk-watchdog.timer
ln -sfn "${APP_ROOT}/shared/system/nginx-desk-local.conf" /etc/nginx/sites-available/yenedesk-desk-local
ln -sfn "${APP_ROOT}/shared/system/nginx-bot.conf" /etc/nginx/sites-available/yenedesk-bot

if [[ ! -e /etc/nginx/sites-enabled/yenedesk-desk-local ]]; then
  ln -s /etc/nginx/sites-available/yenedesk-desk-local /etc/nginx/sites-enabled/yenedesk-desk-local
fi

if [[ ! -e /etc/nginx/sites-enabled/yenedesk-bot ]]; then
  ln -s /etc/nginx/sites-available/yenedesk-bot /etc/nginx/sites-enabled/yenedesk-bot
fi

systemctl daemon-reload

echo "Bootstrap complete."
echo "Next:"
echo "1. Add the deploy user's SSH key to /home/${DEPLOY_USER}/.ssh/authorized_keys"
echo "2. Update GitHub secrets so DO_SSH_USER=${DEPLOY_USER}"
echo "3. Run the first production deploy to create /opt/yenedesk/current"
echo "4. Re-run bootstrap-server.sh only for manual host maintenance when nginx/systemd/watchdog or sudoers files change"
echo "5. After the first successful deploy, enable the watchdog timer once: sudo systemctl enable --now yenedesk-watchdog.timer"
