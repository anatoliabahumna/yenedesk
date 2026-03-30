# DigitalOcean VPS Deployment

This repo deploys cleanly to a single Ubuntu VPS using:

- `desk.example.com` for the web app
- `bot.example.com` for the Telegram webhook
- `nginx` for static hosting and reverse proxying
- `systemd` for the backend process
- optional Cloudflare Access in front of `desk.example.com`

## 1. Create the VPS

Use an Ubuntu droplet. A small shared CPU instance is enough for a personal app.

## 2. Point DNS

Create DNS records:

- `desk.example.com` -> VPS public IP
- `bot.example.com` -> VPS public IP

If you are using Cloudflare Access, keep `desk.example.com` proxied through Cloudflare.
`bot.example.com` should stay reachable for Telegram webhook delivery.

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

Recommended production values:

- `FRONTEND_URL=https://desk.example.com`
- `APP_BASE_URL=https://bot.example.com`
- `DATABASE_PATH=/var/lib/yenedesk/database.db`
- leave `API_KEY` unset if Cloudflare Access protects `desk.example.com`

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
sudo systemctl daemon-reload
sudo systemctl enable yenedesk-backend
sudo systemctl start yenedesk-backend
sudo systemctl status yenedesk-backend
```

Useful logs:

```bash
journalctl -u yenedesk-backend -f
```

## 9. Install Nginx site configs

```bash
sudo cp /opt/yenedesk/deploy/digitalocean/nginx-desk.conf /etc/nginx/sites-available/yenedesk-desk
sudo cp /opt/yenedesk/deploy/digitalocean/nginx-bot.conf /etc/nginx/sites-available/yenedesk-bot
```

Edit both files and replace placeholder hostnames with your real domains.

Enable them:

```bash
sudo ln -s /etc/nginx/sites-available/yenedesk-desk /etc/nginx/sites-enabled/yenedesk-desk
sudo ln -s /etc/nginx/sites-available/yenedesk-bot /etc/nginx/sites-enabled/yenedesk-bot
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

## 10. Enable HTTPS

```bash
sudo certbot --nginx -d desk.example.com -d bot.example.com
```

If `desk.example.com` is proxied through Cloudflare, you can still use origin certificates or standard Let's Encrypt. Standard Let's Encrypt is usually simplest.

## 11. Put Cloudflare Access in front of the desk hostname

Protect only `desk.example.com`, not `bot.example.com`.

Recommended rule:

- application hostname: `desk.example.com`
- identity provider: Google or One-Time PIN
- allow policy: only your email

Do not protect `bot.example.com`, or Telegram webhook delivery will fail.

## 12. Final verification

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
sudo systemctl reload nginx
```

## Notes specific to this repo

- The frontend already uses same-origin `/api` calls, so no API base URL patch is needed.
- The backend SQLite file should live under `/var/lib/yenedesk/database.db`.
- This app uses the backend for Fireworks, Telegram, and all persisted data, so a static-only deployment is not appropriate.
