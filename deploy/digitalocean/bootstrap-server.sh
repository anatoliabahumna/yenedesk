#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="${APP_ROOT:-/opt/yenedesk}"
DEPLOY_USER="${DEPLOY_USER:-yenedesk-deploy}"
APP_USER="${APP_USER:-yenedesk}"
APP_GROUP="${APP_GROUP:-www-data}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir /var/lib/yenedesk --shell /usr/sbin/nologin "$APP_USER"
fi

if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  useradd --create-home --home-dir "/home/${DEPLOY_USER}" --shell /bin/bash "$DEPLOY_USER"
fi

usermod -aG "$APP_GROUP" "$APP_USER"
usermod -aG "$APP_GROUP" "$DEPLOY_USER"

mkdir -p \
  "${APP_ROOT}/releases" \
  "${APP_ROOT}/shared/release-state" \
  "${APP_ROOT}/shared/system" \
  "${APP_ROOT}/shared/bin" \
  /var/lib/yenedesk/backups

chown "${DEPLOY_USER}:${APP_GROUP}" "$APP_ROOT"
chown "${APP_USER}:${APP_GROUP}" /var/lib/yenedesk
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
cp "${SCRIPT_DIR}/nginx-desk.conf" "${APP_ROOT}/shared/system/nginx-desk.conf"
cp "${SCRIPT_DIR}/nginx-desk-local.conf" "${APP_ROOT}/shared/system/nginx-desk-local.conf"
cp "${SCRIPT_DIR}/nginx-bot.conf" "${APP_ROOT}/shared/system/nginx-bot.conf"
if [[ ! -f "${APP_ROOT}/shared/system/cloudflared-config.yml" ]]; then
  cp "${SCRIPT_DIR}/cloudflared-config.yml" "${APP_ROOT}/shared/system/cloudflared-config.yml"
fi
cp "${SCRIPT_DIR}/yenedesk-watchdog.sh" "${APP_ROOT}/shared/bin/yenedesk-watchdog.sh"
cp "${SCRIPT_DIR}/cloudflare-tunnel-dns.sh" "${APP_ROOT}/shared/bin/cloudflare-tunnel-dns.sh"
cp "${SCRIPT_DIR}/configure-cloudflared-service.sh" "${APP_ROOT}/shared/bin/configure-cloudflared-service.sh"
cp "${SCRIPT_DIR}/configure-digitalocean-firewall.sh" "${APP_ROOT}/shared/bin/configure-digitalocean-firewall.sh"
cp "${SCRIPT_DIR}/configure-origin-firewall.sh" "${APP_ROOT}/shared/bin/configure-origin-firewall.sh"
cp "${SCRIPT_DIR}/verify-origin-ingress.sh" "${APP_ROOT}/shared/bin/verify-origin-ingress.sh"
cp "${SCRIPT_DIR}/verify-cloud-edge-apis.sh" "${APP_ROOT}/shared/bin/verify-cloud-edge-apis.sh"
cp "${SCRIPT_DIR}/apply-postgres-migrations.sh" "${APP_ROOT}/shared/bin/apply-postgres-migrations.sh"
cp "${SCRIPT_DIR}/validate-origin-config.sh" "${APP_ROOT}/shared/bin/validate-origin-config.sh"
chmod 755 \
  "${APP_ROOT}/shared/bin/yenedesk-watchdog.sh" \
  "${APP_ROOT}/shared/bin/cloudflare-tunnel-dns.sh" \
  "${APP_ROOT}/shared/bin/configure-cloudflared-service.sh" \
  "${APP_ROOT}/shared/bin/configure-digitalocean-firewall.sh" \
  "${APP_ROOT}/shared/bin/configure-origin-firewall.sh" \
  "${APP_ROOT}/shared/bin/verify-origin-ingress.sh" \
  "${APP_ROOT}/shared/bin/verify-cloud-edge-apis.sh" \
  "${APP_ROOT}/shared/bin/apply-postgres-migrations.sh" \
  "${APP_ROOT}/shared/bin/validate-origin-config.sh"
chown -R "${DEPLOY_USER}:${APP_GROUP}" "${APP_ROOT}/shared/system" "${APP_ROOT}/shared/bin"
chmod -R g+rX "${APP_ROOT}/shared/system" "${APP_ROOT}/shared/bin"

install -m 0440 "${SCRIPT_DIR}/yenedesk-deploy.sudoers" /etc/sudoers.d/yenedesk-deploy

ln -sfn "${APP_ROOT}/shared/system/yenedesk-backend.service" /etc/systemd/system/yenedesk-backend.service
ln -sfn "${APP_ROOT}/shared/system/yenedesk-watchdog.service" /etc/systemd/system/yenedesk-watchdog.service
ln -sfn "${APP_ROOT}/shared/system/yenedesk-watchdog.timer" /etc/systemd/system/yenedesk-watchdog.timer
ln -sfn "${APP_ROOT}/shared/system/nginx-desk.conf" /etc/nginx/sites-available/yenedesk-desk
ln -sfn "${APP_ROOT}/shared/system/nginx-desk-local.conf" /etc/nginx/sites-available/yenedesk-desk-local
ln -sfn "${APP_ROOT}/shared/system/nginx-bot.conf" /etc/nginx/sites-available/yenedesk-bot

rm -f /etc/nginx/sites-enabled/default

if [[ ! -e /etc/nginx/sites-enabled/yenedesk-desk ]]; then
  ln -s /etc/nginx/sites-available/yenedesk-desk /etc/nginx/sites-enabled/yenedesk-desk
fi

# The public launch is tunnel-only: nginx binds app.yenedesk.com and
# api.yenedesk.com to loopback, and Cloudflare Tunnel is the public ingress.
# Keep the alternate loopback and legacy bot vhosts available but disabled.
rm -f /etc/nginx/sites-enabled/yenedesk-desk-local
rm -f /etc/nginx/sites-enabled/yenedesk-bot

systemctl daemon-reload

echo "Bootstrap complete."
echo "Next:"
echo "1. Add the deploy user's SSH key to /home/${DEPLOY_USER}/.ssh/authorized_keys"
echo "2. Update GitHub secrets so DO_SSH_USER=${DEPLOY_USER}"
echo "3. Run the first production deploy to create /opt/yenedesk/current"
echo "4. Configure cloudflared with configure-cloudflared-service.sh or /opt/yenedesk/shared/system/cloudflared-config.yml"
echo "5. Run configure-digitalocean-firewall.sh and configure-origin-firewall.sh with SSH_ALLOWED_CIDRS before enabling public DNS"
echo "6. Re-run bootstrap-server.sh only for manual host maintenance when nginx/systemd/watchdog or sudoers files change"
echo "7. After the first successful deploy, enable the watchdog timer once: sudo systemctl enable --now yenedesk-watchdog.timer"
