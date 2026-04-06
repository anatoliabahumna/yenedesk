# DigitalOcean VPS Deployment

This repo deploys cleanly to a single Ubuntu VPS using:

- `desk.example.com` for the web app
- `bot.example.com` for the Telegram webhook
- `nginx` for static hosting and reverse proxying
- `cloudflared` for a private app tunnel to `desk.example.com`
- `systemd` for the backend process
- optional Cloudflare Access in front of `desk.example.com` as an extra perimeter layer

## 1. Create the VPS

Use an Ubuntu droplet. A small shared CPU instance is enough for a personal app.

## 2. Point DNS

Create DNS records:

- `bot.example.com` -> VPS public IP

Recommended:

- `desk.example.com` should be published through Cloudflare Tunnel and protected by Cloudflare Access.
- `bot.example.com` points directly to the VPS and stays public for Telegram webhook delivery.
- Do not create a direct `A` record for `desk.example.com` when you are using the tunnel.

## 3. Install base packages

```bash
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
node -v
npm -v
```

DigitalOcean references:

- Node.js install guide: https://www.digitalocean.com/community/tutorials/how-to-install-node-js-on-ubuntu-22-04
- Nginx install guide: https://www.digitalocean.com/community/tutorials/install-nginx-ubuntu

## 4. Create the app user and directories

```bash
sudo useradd --system --create-home --home-dir /home/yenedesk --shell /usr/sbin/nologin yenedesk
sudo mkdir -p /opt/yenedesk
sudo mkdir -p /var/www/yenedesk/frontend
sudo mkdir -p /var/lib/yenedesk
sudo chown -R yenedesk:www-data /opt/yenedesk /var/www/yenedesk /var/lib/yenedesk
```

## 5. Upload the code

Because this workspace is not a git repo, copy the project to the server manually for now:

```bash
rsync -av --delete \
  --exclude node_modules \
  --exclude dist \
  /local/path/to/yenedesk-claude/ root@your-server:/opt/yenedesk/
```

Then fix ownership:

```bash
sudo chown -R yenedesk:www-data /opt/yenedesk
```

## 6. Configure backend environment

Copy `deploy/digitalocean/backend.env.example` to `/opt/yenedesk/backend/.env` and fill in real values:

```bash
sudo cp /opt/yenedesk/deploy/digitalocean/backend.env.example /opt/yenedesk/backend/.env
sudo nano /opt/yenedesk/backend/.env
sudo chown yenedesk:www-data /opt/yenedesk/backend/.env
sudo chmod 640 /opt/yenedesk/backend/.env
```

Required production values:

- `HOST=127.0.0.1`
- `ADMIN_PASSWORD=<strong unique password>`
- `SESSION_SECRET=<long random secret>`
- `FRONTEND_URL=https://desk.example.com`
- `APP_BASE_URL=https://bot.example.com`
- `DATABASE_PATH=/var/lib/yenedesk/database.db`
- `API_KEY` only if you need separate non-browser automation access
- keep `FIREWORKS_API_KEY`, `TELEGRAM_BOT_TOKEN`, and `TELEGRAM_WEBHOOK_SECRET` in the environment only

## 7. Install dependencies and build

```bash
cd /opt/yenedesk/backend
sudo -u yenedesk npm ci

cd /opt/yenedesk/frontend
sudo -u yenedesk npm ci
sudo -u yenedesk npm run build

sudo rm -rf /var/www/yenedesk/frontend/dist
sudo mkdir -p /var/www/yenedesk/frontend
sudo cp -R /opt/yenedesk/frontend/dist /var/www/yenedesk/frontend/dist
sudo chown -R yenedesk:www-data /var/www/yenedesk/frontend
```

## 8. Install the systemd service

```bash
sudo cp /opt/yenedesk/deploy/digitalocean/yenedesk-backend.service /etc/systemd/system/yenedesk-backend.service
sudo install -m 0755 /opt/yenedesk/deploy/digitalocean/yenedesk-watchdog.sh /usr/local/bin/yenedesk-watchdog.sh
sudo cp /opt/yenedesk/deploy/digitalocean/yenedesk-watchdog.service /etc/systemd/system/yenedesk-watchdog.service
sudo cp /opt/yenedesk/deploy/digitalocean/yenedesk-watchdog.timer /etc/systemd/system/yenedesk-watchdog.timer
sudo systemctl daemon-reload
sudo systemctl enable yenedesk-backend
sudo systemctl start yenedesk-backend
sudo systemctl enable --now yenedesk-watchdog.timer
sudo systemctl status yenedesk-backend
```

Useful logs:

```bash
journalctl -u yenedesk-backend -f
```

## 9. Install Nginx site configs

```bash
sudo cp /opt/yenedesk/deploy/digitalocean/nginx-bot.conf /etc/nginx/sites-available/yenedesk-bot
sudo cp /opt/yenedesk/deploy/digitalocean/nginx-desk-local.conf /etc/nginx/sites-available/yenedesk-desk-local
```

Edit both files and replace placeholder hostnames with your real domains.

Enable them:

```bash
sudo ln -s /etc/nginx/sites-available/yenedesk-bot /etc/nginx/sites-enabled/yenedesk-bot
sudo ln -s /etc/nginx/sites-available/yenedesk-desk-local /etc/nginx/sites-enabled/yenedesk-desk-local
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

The `desk` site is bound only to `127.0.0.1:8080` and is meant to be reached through Cloudflare Tunnel, not directly from the internet.

## 10. Enable HTTPS for the public bot hostname only

```bash
sudo certbot --nginx -d bot.example.com
```

The `desk` hostname will use Cloudflare-managed TLS through the tunnel, so you do not need a public certificate on the VPS for that hostname.

## 11. Install Cloudflare Tunnel for the desk hostname

On the VPS, install `cloudflared` and authenticate it with your Cloudflare account.

References:

- Cloudflare Tunnel overview: https://developers.cloudflare.com/tunnel/
- Create a tunnel: https://developers.cloudflare.com/learning-paths/zero-trust-web-access/connect-private-applications/create-tunnel/
- Run `cloudflared` as a service on Linux: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/local-management/as-a-service/linux/

After you create a named tunnel in the Cloudflare Zero Trust dashboard, copy `deploy/digitalocean/cloudflared-config.yml` to `/etc/cloudflared/config.yml`, replacing:

- `YOUR_TUNNEL_UUID`
- `desk.example.com`

Then install and start the service:

```bash
sudo cloudflared service install
sudo systemctl enable cloudflared
sudo systemctl start cloudflared
sudo systemctl status cloudflared
```

In Cloudflare Zero Trust, attach the public hostname `desk.example.com` to that tunnel and route it to `http://localhost:8080`.

## 12. Optional: put Cloudflare Access in front of the desk hostname

Protect only `desk.example.com`, not `bot.example.com`.

Recommended rule:

- application hostname: `desk.example.com`
- identity provider: Google or One-Time PIN
- allow policy: only your email
- session duration: 1 week is a reasonable default for a personal app

Do not protect `bot.example.com`, or Telegram webhook delivery will fail.

Cloudflare Access is now defense in depth only. The app still requires its own admin session login and should not rely on Access headers as the sole authentication control.

## 13. Final verification

Check backend:

```bash
curl https://bot.example.com/api/health
```

Open:

- `https://desk.example.com`

Then set the Telegram webhook from the app Settings page. The app should compute:

- `https://bot.example.com/api/integrations/telegram/webhook`

## Updating the app later

Re-copy the code, then:

```bash
cd /opt/yenedesk/backend
sudo -u yenedesk npm ci

cd /opt/yenedesk/frontend
sudo -u yenedesk npm ci
sudo -u yenedesk npm run build

sudo rm -rf /var/www/yenedesk/frontend/dist
sudo cp -R /opt/yenedesk/frontend/dist /var/www/yenedesk/frontend/dist
sudo chown -R yenedesk:www-data /var/www/yenedesk/frontend

sudo systemctl restart yenedesk-backend
sudo systemctl start yenedesk-watchdog.timer
sudo systemctl reload nginx
```

## GitHub auto-deploy

This repo includes `.github/workflows/deploy-digitalocean.yml`.

Pushes to `main` will update the live server automatically after these GitHub Actions secrets are set:

- `DO_SSH_HOST`
- `DO_SSH_PORT`
- `DO_SSH_USER`
- `DO_SSH_PRIVATE_KEY`

Use a dedicated deploy key for the workflow. Do not reuse your personal SSH key.

## Notes specific to this repo

- The frontend already uses same-origin `/api` calls, so no API base URL patch is needed.
- The backend SQLite file should live under `/var/lib/yenedesk/database.db`.
- This app uses the backend for Fireworks, Telegram, and all persisted data, so a static-only deployment is not appropriate.
- The recommended secure setup is:
  - `desk.example.com` via Cloudflare Tunnel + Access
  - `bot.example.com` directly on the VPS for Telegram webhook delivery
