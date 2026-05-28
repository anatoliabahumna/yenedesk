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
    apply-postgres-migrations.sh
    cloudflare-tunnel-dns.sh
    configure-cloudflared-service.sh
    configure-digitalocean-firewall.sh
    create-droplet.sh
    deploy.sh
    live-smoke.sh
    validate-origin-config.sh
    rollback.sh
    validate-cloud-env.sh
    verify-cloud-edge-apis.sh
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

For the controlled public cloud beta, ingress is tunnel-only. Cloudflare DNS
points `app.yenedesk.com` and `api.yenedesk.com` at the Cloudflare Tunnel, nginx
binds the app/API vhosts on loopback, and public origin `80/443` must be blocked
by the DigitalOcean cloud firewall and host firewall.

Create or update the DigitalOcean cloud firewall before enabling public DNS:

```bash
DIGITALOCEAN_ACCESS_TOKEN=... \
PUBLIC_ORIGIN_IP=203.0.113.20 \
SSH_ALLOWED_CIDRS="203.0.113.10/32" \
DO_FIREWALL_NAME=yenedesk-beta \
  deploy/digitalocean/configure-digitalocean-firewall.sh
```

The DigitalOcean firewall script creates or updates `DO_FIREWALL_NAME`, attaches
it to the selected droplet by `DO_DROPLET_ID`, `PUBLIC_ORIGIN_IP`, or
`DO_DROPLET_NAME`, allows SSH only from `SSH_ALLOWED_CIDRS`, and does not allow
public inbound `80/443`. It consumes `DIGITALOCEAN_ACCESS_TOKEN` from the
operator environment and never prints it.

Create or update the Cloudflare Tunnel and DNS records:

```bash
CLOUDFLARE_API_TOKEN=... \
YENEDESK_DOMAIN=yenedesk.com \
CREATE_CLOUDFLARE_TUNNEL=1 \
CF_TUNNEL_TOKEN_FILE=/private/tmp/yenedesk-secrets/cloudflare-tunnel-token.txt \
  deploy/digitalocean/cloudflare-tunnel-dns.sh
```

The Cloudflare token must have zone DNS edit access and account-level
Cloudflare Tunnel read/edit access. The script creates or reuses the
`yenedesk-beta` tunnel, configures remote ingress for `app.yenedesk.com` and
`api.yenedesk.com` to `http://127.0.0.1:8080`, deletes stale `A`/`AAAA`/old
records for those hostnames, and recreates proxied tunnel CNAMEs. It does not
print the tunnel run token; when `CF_TUNNEL_TOKEN_FILE` is set, it writes that
token to the requested local operator path with `0600` permissions.

Install and start the Cloudflare Tunnel connector on the host using the tunnel
run token. Prefer token-file mode so the tunnel token is not passed as a long
process argument:

```bash
ssh root@203.0.113.20 \
  'CF_TUNNEL_TOKEN_FROM_STDIN=1 /opt/yenedesk/shared/bin/configure-cloudflared-service.sh' \
  </private/tmp/yenedesk-secrets/cloudflare-tunnel-token.txt
```

The script installs `cloudflared` from Cloudflare's package repository when it
is missing, writes `/etc/cloudflared/yenedesk-tunnel-token` with `0600`
permissions, creates `yenedesk-cloudflared.service`, and starts it with
`cloudflared tunnel --no-autoupdate run --token-file ...`.

Configure backend secrets:

```bash
sudoedit /opt/yenedesk/shared/backend.env
```

Use `deploy/digitalocean/backend.env.example` as the shape. Public cloud
deployments must set `DATA_BACKEND=postgres`, `AUTH_PROVIDER=supabase`,
`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
`USER_SECRETS_ENCRYPTION_KEY`, `USER_SECRETS_ENCRYPTION_KEY_ID`,
`FRONTEND_URL`, `APP_BASE_URL`, and
`PUBLIC_API_BASE_URL`. For tunnel-only ingress, set `INGRESS_MODE=tunnel-only`,
`PUBLIC_ORIGIN_IP`, and `SSH_ALLOWED_CIDRS`. The web bundle reads `/env.js` at
runtime, so Supabase and API host changes do not require rebuilding the frontend.

For encrypted BYOK key rotation, deploy the new random
`USER_SECRETS_ENCRYPTION_KEY` with a new `USER_SECRETS_ENCRYPTION_KEY_ID` and
place the previous key in rotation-only `USER_SECRETS_ENCRYPTION_KEYS` as
`old-id=old-key-material`. Restart the backend, run
`cd /opt/yenedesk/current/backend && node scripts/rewrap-user-secrets.js`, and
confirm the output shows only the new key id in `after`. Then remove the old key
from `USER_SECRETS_ENCRYPTION_KEYS`, restart, and check `/api/ready`. Emergency
disable is the same final step after a completed rewrap; do not remove an old
key before rewrap confirms no remaining rows for that key id.

Validate the cloud env file before launching the service:

```bash
sudo BACKEND_ENV_FILE=/opt/yenedesk/shared/backend.env \
  bash deploy/digitalocean/validate-cloud-env.sh
```

Edit `/opt/yenedesk/shared/system/cloudflared-config.yml` after bootstrap so it
contains the real tunnel UUID and credentials file. Re-running
`bootstrap-server.sh` preserves an existing host-specific Cloudflare Tunnel
config instead of overwriting it with the repository template.

Validate the host origin config before enabling traffic:

```bash
sudo BACKEND_ENV_FILE=/opt/yenedesk/shared/backend.env \
  SYSTEM_CONFIG_DIR=/opt/yenedesk/shared/system \
  bash deploy/digitalocean/validate-origin-config.sh
```

`validate-origin-config.sh` accepts either a placeholder-free static
`cloudflared-config.yml` that routes app/API hostnames to `127.0.0.1:8080`, or
the `yenedesk-cloudflared.service` token-file connector installed by
`configure-cloudflared-service.sh`.

Public cloud migrations run during `deploy.sh` before the active release link is
switched. Store the admin migration DSN separately from `backend.env` so the
runtime service never receives a table-owner or superuser connection string:

```bash
sudo install -m 0600 -o root -g root /dev/null /opt/yenedesk/shared/migration.env
sudoedit /opt/yenedesk/shared/migration.env
```

`/opt/yenedesk/shared/migration.env` must contain:

```bash
MIGRATION_DATABASE_URL=postgresql://postgres:replace-me@db.fsexqfgmybktohbroxyl.supabase.co:5432/postgres?sslmode=verify-full
```

The migration DSN is for schema changes only. It must not use the
`yenedesk_api` application role and must not be added to the systemd
`EnvironmentFile`. The deploy host needs `psql` available; the migration runner
records applied files in `yenedesk_migrations.schema_migrations` and skips
already-applied migrations.

Install systemd and nginx files from `/opt/yenedesk/shared/system/`, then reload
systemd and nginx on the host. `nginx-desk.conf` serves `app.yenedesk.com` and
proxies `api.yenedesk.com` to the backend on `127.0.0.1:8080`; Cloudflare Tunnel
is the public TLS edge for both hosts. From the operator machine, configure the
DigitalOcean cloud firewall and pipe the tunnel token to the host; on the host,
configure the host firewall before enabling DNS:

```bash
DIGITALOCEAN_ACCESS_TOKEN=... \
PUBLIC_ORIGIN_IP=203.0.113.20 \
SSH_ALLOWED_CIDRS="203.0.113.10/32" \
DO_FIREWALL_NAME=yenedesk-beta \
  deploy/digitalocean/configure-digitalocean-firewall.sh

ssh root@203.0.113.20 \
  'CF_TUNNEL_TOKEN_FROM_STDIN=1 /opt/yenedesk/shared/bin/configure-cloudflared-service.sh' \
  </private/tmp/yenedesk-secrets/cloudflare-tunnel-token.txt

sudo SSH_ALLOWED_CIDRS="203.0.113.10/32" \
  /opt/yenedesk/shared/bin/configure-origin-firewall.sh
```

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
PUBLIC_ORIGIN_IP=203.0.113.20 bash deploy/digitalocean/verify-origin-ingress.sh
```

`verify.sh` reads `/opt/yenedesk/shared/backend.env`, probes nginx on
`127.0.0.1:8080` with the configured hostnames, and runs
`verify-origin-ingress.sh` automatically in `tunnel-only` mode when
`PUBLIC_ORIGIN_IP` is configured.

Before opening the beta, verify the Cloudflare and DigitalOcean control planes
match the tunnel-only design. This is read-only and expects tokens in the
operator environment; it never prints token values:

```bash
CLOUDFLARE_API_TOKEN=... \
YENEDESK_DOMAIN=yenedesk.com \
CF_TUNNEL_ID=... \
DIGITALOCEAN_ACCESS_TOKEN=... \
PUBLIC_ORIGIN_IP=203.0.113.20 \
DO_FIREWALL_NAME=yenedesk-beta \
  bash deploy/digitalocean/verify-cloud-edge-apis.sh
```

The verifier requires `app.yenedesk.com` and `api.yenedesk.com` to be proxied
Cloudflare CNAME records pointing at the configured Tunnel, rejects direct
`A`/`AAAA` records for those hosts, checks that the tunnel exists when the
account is discoverable, confirms the DigitalOcean droplet public IPv4 when
provided, and rejects a selected DigitalOcean firewall that exposes public SSH
or public `80/443`. If `CF_TUNNEL_ID` is omitted, the verifier infers it only
when both app and API hostnames already point at the same `*.cfargotunnel.com`
CNAME.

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
- `MIGRATION_ENV_FILE`
- `MIGRATION_DATABASE_URL` (deployment environment or `migration.env` only)
- `MIGRATIONS_DIR`
- `SYSTEM_CONFIG_DIR`
- `DIGITALOCEAN_ACCESS_TOKEN`
- `PUBLIC_ORIGIN_IP`
- `DO_DROPLET_ID`
- `DO_DROPLET_NAME`
- `DO_FIREWALL_ID`
- `DO_FIREWALL_NAME`
- `SSH_ALLOWED_CIDRS`
- `CF_TUNNEL_TOKEN_FILE`
- `CF_TUNNEL_TOKEN_FROM_STDIN`
- `CLOUDFLARED_SERVICE_NAME`
- `REQUIRE_NGINX_CONFIG_TEST`
- `REQUIRE_SYSTEMD_VERIFY`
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
[../backend/README.md](../backend/README.md). The production database role
model and rotation checks are documented in
[../docs/Public_Cloud_DB_Role_Model.md](../docs/Public_Cloud_DB_Role_Model.md).
Public-cloud backup, restore, logical export, account app-data deletion, RPO/RTO,
and restore-owner procedures are documented in
[../docs/Public_Cloud_Backup_Restore_Export_Deletion_Runbook.md](../docs/Public_Cloud_Backup_Restore_Export_Deletion_Runbook.md).

## Health

`verify.sh` checks backend health, readiness, the desk frontend, and the bot
host when configured. `verify-origin-ingress.sh` checks that the public droplet
IP does not serve `80/443` in tunnel-only mode while Cloudflare hostnames still
respond. `verify-cloud-edge-apis.sh` checks Cloudflare DNS/Tunnel state and,
when a DigitalOcean firewall is named, rejects broad public SSH or `80/443`
ingress in the cloud firewall. `validate-cloud-env.sh` checks that the
production env is configured for Supabase Auth/Postgres, HTTPS public URLs,
encrypted per-user secrets, tunnel-only ingress, and BYOK launch mode.
`validate-origin-config.sh` rejects stale Cloudflare Tunnel placeholders, public
nginx `80/443` listeners in tunnel-only mode, app systemd units that do not bind
loopback, and migration admin credentials in the runtime unit. `live-smoke.sh`
checks the public app, `/env.js`, API health/readiness, anonymous rejection,
Supabase bearer auth, user-scoped integration status, optional workspace CRUD,
and optional AI/Telegram BYOK paths.
The public cloud launch uses Supabase Postgres, so the VPS deploy script skips
legacy SQLite backups when `DATA_BACKEND=postgres` or `DATABASE_URL` is set in
`/opt/yenedesk/shared/backend.env`.
