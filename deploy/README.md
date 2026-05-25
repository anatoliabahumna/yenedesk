# Deploy

The deploy directory contains the files used to run YeneDesk through Docker,
nginx, systemd, Cloudflare Tunnel, and DigitalOcean-style VPS releases.

## Layout

```text
deploy/
  docker/
    frontend-nginx.conf
  digitalocean/
    bootstrap-server.sh
    deploy.sh
    rollback.sh
    verify.sh
    sqlite-backup.js
    yenedesk-backend.service
    yenedesk-watchdog.service
    yenedesk-watchdog.timer
    yenedesk-watchdog.sh
    yenedesk-deploy.sudoers
    nginx-desk.conf
    nginx-desk-local.conf
    nginx-bot.conf
    cloudflared-config.yml
    backend.env.example
```

## Docker

The repository root `docker-compose.yml` defines:

- `backend` on port `3010`
- `frontend` on port `8080`
- `ops-dashboard` on port `3020`
- `yenedesk-data` volume for `/data/database.db`

Run locally:

```bash
docker compose --profile local up -d
docker compose --profile local ps
docker compose --profile local down
```

The frontend nginx config proxies `/api/` to the backend service and serves the
React bundle for SPA routes.

## VPS Release Flow

Bootstrap the host:

```bash
sudo APP_ROOT=/opt/yenedesk bash deploy/digitalocean/bootstrap-server.sh
```

Configure backend secrets:

```bash
sudoedit /opt/yenedesk/shared/backend.env
```

Install systemd and nginx files from `/opt/yenedesk/shared/system/`, then reload
systemd and nginx on the host.

Deploy a release archive:

```bash
sudo -u yenedesk-deploy bash deploy/digitalocean/deploy.sh \
  --release-archive /tmp/release-bundle.tar.gz \
  --release-sha "$SHA"
```

Verify:

```bash
bash deploy/digitalocean/verify.sh
bash deploy/digitalocean/verify.sh --json
```

Rollback:

```bash
sudo -u yenedesk-deploy bash /opt/yenedesk/current/deploy/digitalocean/rollback.sh previous
```

## Configuration

The scripts use environment variables such as:

- `APP_ROOT`
- `RELEASES_DIR`
- `CURRENT_LINK`
- `SHARED_DIR`
- `STATE_DIR`
- `SHARED_ENV_FILE`
- `BACKUP_DIR`
- `DATABASE_PATH`
- `BACKEND_SERVICE`
- `APP_GROUP`
- `DEPLOY_USER`
- `APP_USER`
- `BACKEND_URL`
- `DESK_URL`
- `VERIFY_ATTEMPTS`
- `VERIFY_SLEEP_SECONDS`

The backend runtime environment is documented in
[../backend/README.md](../backend/README.md).

## Health and Backup

`verify.sh` checks backend health, readiness, the desk frontend, and the bot
host when configured. `sqlite-backup.js` performs SQLite online backups and is
also used by the backend backup library.
