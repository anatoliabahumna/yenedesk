# DigitalOcean VPS Deployment

This repo now deploys with:

- CI on GitHub for tests and frontend builds
- a separate production deploy workflow gated by the GitHub `production` environment
- release directories under `/opt/yenedesk/releases/<git-sha>`
- `/opt/yenedesk/current` as the active symlink
- SQLite backups before every production deploy
- rollback with `deploy/digitalocean/rollback.sh previous`

The recommended public shape is unchanged:

- `desk.example.com` for the app UI through Cloudflare Tunnel + Cloudflare Access
- `bot.example.com` for the Telegram webhook directly on the VPS

## 1. Create the VPS and install base packages

Use an Ubuntu droplet. Install:

```bash
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx rsync
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
```

## 2. Prepare the runtime user

Create the app runtime user once:

```bash
sudo useradd --system --create-home --home-dir /home/yenedesk --shell /usr/sbin/nologin yenedesk
sudo mkdir -p /opt/yenedesk /var/lib/yenedesk
sudo chown -R yenedesk:www-data /var/lib/yenedesk
```

## 3. Copy the repo once

Upload the repo to `/opt/yenedesk` once:

```bash
sudo mkdir -p /opt/yenedesk
sudo rsync -av --delete /local/path/to/yenedesk-claude/ /opt/yenedesk/
```

## 4. Bootstrap the release layout and deploy user

Run the bootstrap script as root from the repo checkout on the VPS:

```bash
cd /opt/yenedesk
sudo ./deploy/digitalocean/bootstrap-server.sh
```

This does four things:

- creates the `yenedesk-deploy` SSH user
- creates `/opt/yenedesk/releases`, `/opt/yenedesk/shared`, and `/var/lib/yenedesk/backups`
- installs the deploy-user sudoers file
- points systemd and nginx config paths at files under `/opt/yenedesk/shared`

## 5. Create the shared env file

If bootstrap did not copy an existing env file from the old layout, create it now:

```bash
sudo cp /opt/yenedesk/deploy/digitalocean/backend.env.example /opt/yenedesk/shared/backend.env
sudo nano /opt/yenedesk/shared/backend.env
sudo chown root:root /opt/yenedesk/shared/backend.env
sudo chmod 640 /opt/yenedesk/shared/backend.env
```

Required values:

- `ADMIN_PASSWORD`
- `SESSION_SECRET`
- `FIREWORKS_API_KEY`
- `FIREWORKS_MODEL`
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_ALLOWED_USER_ID`
- `TELEGRAM_WEBHOOK_SECRET`
- `APP_BASE_URL`
- `DATABASE_PATH=/var/lib/yenedesk/database.db`

After that, add your GitHub Actions deploy public key to:

```bash
/home/yenedesk-deploy/.ssh/authorized_keys
```

## 6. First production deploy

The first V1.5 deploy creates `/opt/yenedesk/current` and promotes the first real release. Until that deploy runs, do not restart `yenedesk-backend` or reload nginx with the new templates.

## 7. Nginx, TLS, and Cloudflare

The managed config files are:

- `/opt/yenedesk/shared/system/nginx-desk-local.conf`
- `/opt/yenedesk/shared/system/nginx-bot.conf`

They are symlinked into `/etc/nginx/sites-available/`.

`desk` stays local-only on `127.0.0.1:8080`. `bot` stays public for Telegram.

Public TLS stays only on `bot.example.com`:

```bash
sudo certbot --nginx -d bot.example.com
```

Cloudflare Tunnel continues to point `desk.example.com` at `http://localhost:8080`.

Cloudflare Access should protect only `desk.example.com`.

## 8. GitHub workflows

This repo now uses:

- `.github/workflows/ci.yml`
- `.github/workflows/deploy-production.yml`

`ci.yml`:

- runs on PRs and pushes to `main`
- detects whether a change is frontend-only, backend-affecting, or non-runtime
- skips backend work for frontend-only changes
- uploads:
  - `deploy-manifest-<sha>`
  - `frontend-dist-<sha>` when deployment is needed

`deploy-production.yml`:

- runs after successful CI on `main`
- also supports `workflow_dispatch`
- requires the GitHub `production` environment
- uploads source plus the CI frontend artifact to the VPS
- calls `deploy/digitalocean/deploy.sh` on the server
- keeps automatic `workflow_run` deploys disabled until repository variable `ENABLE_AUTOMATIC_PRODUCTION_DEPLOY=true`

Required GitHub secrets:

- `DO_SSH_HOST`
- `DO_SSH_PORT`
- `DO_SSH_USER` set this to `yenedesk-deploy`
- `DO_SSH_PRIVATE_KEY`

Recommended GitHub setup outside the repo:

- protect `main`
- require PRs
- require `CI` to pass before merge
- use manual `workflow_dispatch` as the production gate on plans that do not support required-reviewer environments
- if your GitHub plan supports environment reviewers, add them to `production` and set `ENABLE_AUTOMATIC_PRODUCTION_DEPLOY=true`

## 9. Release layout

The VPS release structure is:

```text
/opt/yenedesk/
  current -> /opt/yenedesk/releases/<sha>
  releases/<sha>/
  shared/
    backend.env
    backend-node-modules/<lockhash>/
    bin/
    release-state/{current,previous}
    system/
/var/lib/yenedesk/
  database.db
  backups/
```

Notes:

- frontend assets are served directly from `/opt/yenedesk/current/frontend/dist`
- backend runs from `/opt/yenedesk/current/backend`
- secrets stay outside releases in `/opt/yenedesk/shared/backend.env`
- backend prod dependencies are reused by `backend/package-lock.json` hash

## 10. Health, readiness, and monitoring

Use these checks:

- public liveness: `https://bot.example.com/api/health`
- local readiness: `http://127.0.0.1:3010/api/ready`
- services:
  - `systemctl status yenedesk-backend`
  - `systemctl status cloudflared`
  - `systemctl status nginx`

`/api/ready` verifies:

- DB reachability
- session auth config
- Fireworks config
- Telegram config
- current release structure

The desk nginx config intentionally blocks `/api/ready` from the browser-facing hostname.

## 11. Rollback and backups

Every production deploy:

- creates `/var/lib/yenedesk/backups/yenedesk-<timestamp>-<sha>.db`
- keeps the newest 10 backups
- records `current` and `previous` release SHAs

Rollback command:

```bash
cd /opt/yenedesk/current
./deploy/digitalocean/rollback.sh previous
```

That:

- repoints `/opt/yenedesk/current`
- restarts the backend
- reloads nginx

Optional but recommended:

- enable DigitalOcean backups or snapshots at the droplet level
- take a manual snapshot before high-risk upgrades

## 12. Day-two operations

Useful commands:

```bash
sudo systemctl status yenedesk-backend --no-pager
sudo journalctl -u yenedesk-backend -n 100 --no-pager
curl http://127.0.0.1:3010/api/ready
ls -1 /var/lib/yenedesk/backups
cat /opt/yenedesk/shared/release-state/current
cat /opt/yenedesk/shared/release-state/previous
```

If a production deploy fails, the deploy script already prints:

- backend systemd status
- recent backend logs
- `nginx -t`
- current and previous release pointers
