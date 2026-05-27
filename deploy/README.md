# Deploy

The deploy directory contains the files used to run YeneDesk through Docker,
nginx, systemd, Cloudflare DNS, and DigitalOcean-style VPS releases.

## Layout

```text
deploy/
  docker/
    frontend-nginx.conf
  digitalocean/
    bootstrap-server.sh
    cloudflare-tunnel-dns.sh
    create-droplet.sh
    deploy.sh
    live-smoke.sh
    rollback.sh
    validate-cloud-env.sh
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

For a new DigitalOcean host, `create-droplet.sh` creates the requested Ubuntu
24.04 FRA1 droplet using `DIGITALOCEAN_ACCESS_TOKEN` from the environment and
the local SSH public key:

```bash
DIGITALOCEAN_ACCESS_TOKEN=... deploy/digitalocean/create-droplet.sh
```

For this public launch, Cloudflare DNS points `app.yenedesk.com` and
`api.yenedesk.com` directly at the DigitalOcean droplet. The older
Cloudflare Tunnel helper is kept for private/tunnel deployments only:

```bash
CLOUDFLARE_API_TOKEN=... CF_ZONE_ID=... CF_TUNNEL_ID=... YENEDESK_DOMAIN=yenedesk.com \
  deploy/digitalocean/cloudflare-tunnel-dns.sh
```

Configure backend secrets:

```bash
sudoedit /opt/yenedesk/shared/backend.env
```

Use `deploy/digitalocean/backend.env.example` as the shape. Public cloud
deployments must set `DATA_BACKEND=postgres`, `AUTH_PROVIDER=supabase`,
`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
`USER_SECRETS_ENCRYPTION_KEY`, `FRONTEND_URL`, `APP_BASE_URL`, and
`PUBLIC_API_BASE_URL`. The web bundle reads `/env.js` at runtime, so Supabase
and API host changes do not require rebuilding the frontend.

Validate the cloud env file before launching the service:

```bash
sudo BACKEND_ENV_FILE=/opt/yenedesk/shared/backend.env \
  bash deploy/digitalocean/validate-cloud-env.sh
```

Install systemd and nginx files from `/opt/yenedesk/shared/system/`, then reload
systemd and nginx on the host. `nginx-desk.conf` serves `app.yenedesk.com` and
proxies `api.yenedesk.com` to the backend on public port 80; Certbot can then
install the HTTPS listeners for both hosts.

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

Run the public launch smoke test after Cloudflare DNS and the Supabase migration
are live. The script never prints bearer tokens, publishable keys, AI keys, or
Telegram bot tokens:

```bash
APP_URL=https://app.yenedesk.com \
API_URL=https://api.yenedesk.com \
SUPABASE_URL=https://fsexqfgmybktohbroxyl.supabase.co \
SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx \
SMOKE_EMAIL=smoke@example.com \
SMOKE_PASSWORD='use-a-confirmed-smoke-user-password' \
  bash deploy/digitalocean/live-smoke.sh
```

If Supabase email confirmation or CAPTCHA prevents automated signup, provide
`SMOKE_ACCESS_TOKEN` for a confirmed smoke account. Optional destructive checks
that replace per-user BYOK keys require a dedicated smoke account or
`SMOKE_ALLOW_KEY_MUTATION=1`; set `SMOKE_AI_KEY` and `SMOKE_AI_PROVIDER`
(`openai`, `anthropic`, or `gemini`) to test AI BYOK storage, and
`SMOKE_TELEGRAM_BOT_TOKEN` to test Telegram BYOK/webhook/bind setup. Workspace
CRUD runs automatically for a newly created smoke account; set
`SMOKE_MUTATE_WORKSPACE=1` to run it against an existing smoke account.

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
- `SKIP_SQLITE_BACKUP` (set automatically for Postgres/Supabase env files)
- `BACKUP_DIR` (legacy SQLite deployments only)
- `DATABASE_PATH` (legacy SQLite deployments only)
- `BACKEND_SERVICE`
- `APP_GROUP`
- `DEPLOY_USER`
- `APP_USER`
- `BACKEND_URL`
- `DESK_URL`
- `VERIFY_ATTEMPTS`
- `VERIFY_SLEEP_SECONDS`
- `APP_URL`
- `API_URL`
- `SMOKE_EMAIL`
- `SMOKE_PASSWORD`
- `SMOKE_ACCESS_TOKEN`
- `SMOKE_ALLOW_KEY_MUTATION`
- `SMOKE_MUTATE_WORKSPACE`

The backend runtime environment is documented in
[../backend/README.md](../backend/README.md).

## Health

`verify.sh` checks backend health, readiness, the desk frontend, and the bot
host when configured. `validate-cloud-env.sh` checks that the production env is
configured for Supabase Auth/Postgres, HTTPS public URLs, encrypted per-user
secrets, and BYOK launch mode. `live-smoke.sh` checks the public app, `/env.js`,
API health/readiness, anonymous rejection, Supabase bearer auth, user-scoped
integration status, optional workspace CRUD, and optional AI/Telegram BYOK paths.
The public cloud launch uses Supabase Postgres, so the VPS deploy script skips
legacy SQLite backups when `DATA_BACKEND=postgres` or `DATABASE_URL` is set in
`/opt/yenedesk/shared/backend.env`.
