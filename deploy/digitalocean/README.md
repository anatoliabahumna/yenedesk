# DigitalOcean VPS Deployment

This repo deploys a small frontend + Node backend app to one DigitalOcean VPS with a simple release model:

- GitHub Actions `CI` always runs backend tests, frontend tests, and frontend build
- `CI` produces one immutable deploy artifact on pushes to `main`: `release-bundle.tar.gz`
- `Deploy Production` is manual-only and promotes the exact CI artifact for an exact SHA
- releases live under `/opt/yenedesk/releases/<git-sha>`
- `/opt/yenedesk/current` is the active symlink
- shared env/state stays under `/opt/yenedesk/shared` and `/var/lib/yenedesk`
- every deploy creates a SQLite backup before cutover
- failed deploys roll back to the previous release automatically

The public shape stays the same:

- `desk.example.com` for the app UI through Cloudflare Tunnel + Cloudflare Access
- `bot.example.com` for the Telegram webhook directly on the VPS

## 1. Create the VPS and install base packages

Use an Ubuntu droplet. Install:

```bash
sudo apt update
sudo apt install -y \
  nginx \
  certbot \
  python3 \
  python3-certbot-nginx \
  rsync \
  build-essential
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
```

`build-essential` is recommended because routine deploys now run `npm ci --omit=dev` inside each backend release, and native modules such as `better-sqlite3` may need compiler toolchain support if a prebuilt binary is unavailable.

## 2. Prepare the runtime user

Create the app runtime user once:

```bash
sudo useradd --system --create-home --home-dir /home/yenedesk --shell /usr/sbin/nologin yenedesk
sudo mkdir -p /opt/yenedesk /var/lib/yenedesk
sudo chown -R yenedesk:www-data /var/lib/yenedesk
```

## 3. Bootstrap host config and the deploy user

Run the bootstrap script as root from any checkout of this repo on the VPS:

```bash
cd /path/to/yenedesk-claude
sudo ./deploy/digitalocean/bootstrap-server.sh
```

Bootstrap is a manual host-maintenance action. It:

- creates the `yenedesk-deploy` SSH user
- creates `/opt/yenedesk/releases`, `/opt/yenedesk/shared`, and `/var/lib/yenedesk/backups`
- installs the deploy-user sudoers file
- copies shared host config files under `/opt/yenedesk/shared`
- points systemd and nginx at those shared files

Routine application deploys do not update those files.

If you change any of these files later:

- `deploy/digitalocean/yenedesk-backend.service`
- `deploy/digitalocean/yenedesk-watchdog.service`
- `deploy/digitalocean/yenedesk-watchdog.timer`
- `deploy/digitalocean/nginx-desk-local.conf`
- `deploy/digitalocean/nginx-bot.conf`
- `deploy/digitalocean/yenedesk-watchdog.sh`
- `deploy/digitalocean/yenedesk-deploy.sudoers`

re-run `bootstrap-server.sh` manually from a fresh checkout or from `/opt/yenedesk/current` after a deploy.

## 4. Create the shared env file

If bootstrap did not copy an existing env file from the old layout, create it now:

```bash
sudo cp /path/to/yenedesk-claude/deploy/digitalocean/backend.env.example /opt/yenedesk/shared/backend.env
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

Then add your GitHub Actions deploy public key to:

```bash
/home/yenedesk-deploy/.ssh/authorized_keys
```

## 5. Nginx, TLS, and Cloudflare

The shared host config files are:

- `/opt/yenedesk/shared/system/nginx-desk-local.conf`
- `/opt/yenedesk/shared/system/nginx-bot.conf`
- `/opt/yenedesk/shared/system/yenedesk-backend.service`
- `/opt/yenedesk/shared/system/yenedesk-watchdog.service`
- `/opt/yenedesk/shared/system/yenedesk-watchdog.timer`

`desk` stays local-only on `127.0.0.1:8080`. `bot` stays public for Telegram.

Public TLS stays only on `bot.example.com`:

```bash
sudo certbot --nginx -d bot.example.com
```

Cloudflare Tunnel continues to point `desk.example.com` at `http://localhost:8080`.

Cloudflare Access should protect only `desk.example.com`.

## 6. GitHub workflows

This repo uses:

- `.github/workflows/ci.yml`
- `.github/workflows/deploy-production.yml`

`ci.yml`:

- runs on PRs and pushes to `main`
- always runs backend tests
- always runs frontend tests
- always runs frontend build
- on pushes to `main`, packages one immutable deploy artifact named `release-bundle`

The artifact contains the deployable repo snapshot plus the built frontend `dist` directory.

`deploy-production.yml`:

- runs only via `workflow_dispatch`
- requires the GitHub `production` environment
- resolves the requested ref to an exact commit SHA
- verifies that SHA is on `main`
- finds the successful `CI` run for that exact SHA on `main`
- downloads the `release-bundle` artifact from that CI run
- uploads the bundle to the VPS
- runs `deploy/digitalocean/deploy.sh --release-archive ... --release-sha ...`

It does not build the frontend, package source, or mutate host config.

Required GitHub secrets:

- `DO_SSH_HOST`
- `DO_SSH_PORT`
- `DO_SSH_USER` set this to `yenedesk-deploy`
- `DO_SSH_PRIVATE_KEY`

Recommended GitHub setup outside the repo:

- protect `main`
- require PRs
- require `CI` or `CI Result` to pass before merge
- use `workflow_dispatch` as the production gate

## 7. Release layout

The VPS release structure is:

```text
/opt/yenedesk/
  current -> /opt/yenedesk/releases/<sha>
  releases/<sha>/
  shared/
    backend.env
    bin/
    release-state/{current,previous}
    system/
/var/lib/yenedesk/
  database.db
  backups/
```

Notes:

- frontend assets are served from `/opt/yenedesk/current/frontend/dist`
- backend runs from `/opt/yenedesk/current/backend`
- secrets stay outside releases in `/opt/yenedesk/shared/backend.env`
- backend production dependencies are installed directly into each release with `npm ci --omit=dev`

## 8. Routine deploy behavior

A normal production deploy now does exactly this:

1. upload `release-bundle.tar.gz` from a successful CI run
2. extract it into `/opt/yenedesk/releases/<sha>`
3. run `npm ci --omit=dev` in that release's backend
4. create a SQLite backup in `/var/lib/yenedesk/backups`
5. atomically repoint `/opt/yenedesk/current`
6. always restart `yenedesk-backend`
7. verify backend readiness and desk availability with a short retry loop
8. roll back to the previous release on failure

A routine deploy does not:

- rewrite nginx config
- rewrite systemd unit files
- rewrite watchdog files
- reload nginx
- branch on `backend_changed` or `frontend_changed`

## 9. Health and verification

Useful checks:

- local health: `curl http://127.0.0.1:3010/api/health`
- local readiness: `curl http://127.0.0.1:3010/api/ready`
- desk check: `curl http://127.0.0.1:8080`
- backend service: `sudo systemctl status yenedesk-backend --no-pager`
- backend logs: `sudo journalctl -u yenedesk-backend -n 100 --no-pager`

`/api/ready` verifies:

- DB reachability
- session/auth config
- Fireworks config
- Telegram config
- current release structure

The desk nginx config intentionally blocks `/api/ready` on the browser-facing hostname.

## 10. Rollback and backups

Every production deploy:

- creates `/var/lib/yenedesk/backups/yenedesk-<timestamp>-<sha>.db`
- keeps the newest 10 backups
- records `current` and `previous` release SHAs

Rollback command:

```bash
cd /opt/yenedesk/current
./deploy/digitalocean/rollback.sh previous
```

Rollback repoints `/opt/yenedesk/current` to the previously recorded release and restarts the backend. It does not rewrite or reload nginx.

Optional but recommended:

- enable DigitalOcean backups or snapshots at the droplet level
- take a manual snapshot before high-risk upgrades

## 11. One-time / manual VPS follow-up

If you are upgrading an existing server to this simplified model, run these manual host-maintenance steps once after the code changes are available on the VPS:

```bash
cd /path/to/yenedesk-claude
sudo ./deploy/digitalocean/bootstrap-server.sh
sudo nginx -t
sudo systemctl reload nginx
```

That reapplies the shared host config and installs the updated deploy-user sudoers file. Routine application deploys will not do this for you.

After the first successful deploy, enable the watchdog timer once:

```bash
sudo systemctl enable --now yenedesk-watchdog.timer
```

## 12. Day-two operations

Useful commands:

```bash
sudo systemctl status yenedesk-backend --no-pager
sudo journalctl -u yenedesk-backend -n 100 --no-pager
curl http://127.0.0.1:3010/api/ready
curl http://127.0.0.1:8080
ls -1 /var/lib/yenedesk/backups
cat /opt/yenedesk/shared/release-state/current
cat /opt/yenedesk/shared/release-state/previous
```

If a production deploy fails, the deploy script prints:

- backend systemd status
- recent backend logs
- current symlink target
- current and previous release pointers
