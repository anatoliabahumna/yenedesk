# deploy

## What it is

Static assets used by GitHub Actions and the production VPS to install,
upgrade, and roll back YeneDesk. Two sibling directories:

- `digitalocean/` — bash scripts, systemd units, nginx vhosts, and a
  Cloudflare-tunnel config that together turn a fresh Ubuntu droplet into
  the production host described in [../MINDMAP.md](../MINDMAP.md).
- `docker/` — a single nginx config baked into the frontend Docker image
  ([../Dockerfile.frontend](../Dockerfile.frontend)).

This is not a deployable Node package — there's no `package.json` here.
Everything is plain text consumed by other tooling.

## Requirements

For the DigitalOcean path on the host:

- Ubuntu 22.04+ (the scripts assume `systemctl`, `useradd`, `usermod`,
  `tar`, `curl`, `node`, `npm`, and `nginx`).
- Node.js 22 installed system-wide (for `sqlite-backup.js` and the
  `better-sqlite3` native module shipped inside each release bundle).
- Cloudflare Tunnel daemon `cloudflared` (optional but referenced by the
  watchdog).
- A configured letsencrypt cert for `bot.example.com` if you use the
  Telegram bot host directly without Cloudflare in front.

For CI/CD:

- The GitHub workflow expects repository secrets `DO_SSH_HOST`,
  `DO_SSH_PORT`, `DO_SSH_USER`, and `DO_SSH_PRIVATE_KEY` plus an
  `production` environment ([../.github/workflows/deploy-production.yml](../.github/workflows/deploy-production.yml)).

## Install & run (production bootstrap)

The intended sequence on a fresh droplet:

```bash
# 1. Provision users, directories, and shared templates (run as root).
sudo APP_ROOT=/opt/yenedesk bash deploy/digitalocean/bootstrap-server.sh

# 2. Drop the production secrets into the shared env file.
sudoedit /opt/yenedesk/shared/backend.env       # use backend.env.example as template

# 3. Install the systemd units + watchdog timer (the bootstrap script
#    has already copied them to /opt/yenedesk/shared/system/).
sudo install -m 644 /opt/yenedesk/shared/system/yenedesk-backend.service /etc/systemd/system/
sudo install -m 644 /opt/yenedesk/shared/system/yenedesk-watchdog.service /etc/systemd/system/
sudo install -m 644 /opt/yenedesk/shared/system/yenedesk-watchdog.timer /etc/systemd/system/
sudo install -m 440 deploy/digitalocean/yenedesk-deploy.sudoers /etc/sudoers.d/yenedesk-deploy
sudo systemctl daemon-reload
sudo systemctl enable --now yenedesk-watchdog.timer

# 4. Wire up nginx (desk + bot vhosts) and reload.
sudo install -m 644 /opt/yenedesk/shared/system/nginx-desk-local.conf /etc/nginx/sites-available/
sudo install -m 644 /opt/yenedesk/shared/system/nginx-bot.conf /etc/nginx/sites-available/
sudo ln -sf /etc/nginx/sites-available/nginx-desk-local.conf /etc/nginx/sites-enabled/
sudo ln -sf /etc/nginx/sites-available/nginx-bot.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# 5. (Optional) cloudflared tunnel — replace the placeholders first.
sudo install -m 640 -o cloudflared -g cloudflared deploy/digitalocean/cloudflared-config.yml /etc/cloudflared/config.yml
sudo systemctl enable --now cloudflared
```

Subsequent deploys are pushed by the
[deploy-production.yml](../.github/workflows/deploy-production.yml) GitHub
Action, which:

1. Verifies the requested ref is on `main` and has a green `CI` run.
2. Downloads the matching `release-bundle.tar.gz` artifact.
3. SCPs it to `/tmp/yenedesk-deploy-<sha>/` on the droplet.
4. SSHs in and runs `deploy/digitalocean/deploy.sh --release-archive ... --release-sha <sha>`.

Rollback ([rollback.sh](digitalocean/rollback.sh)) is also runnable
manually:

```bash
sudo -u yenedesk-deploy bash /opt/yenedesk/current/deploy/digitalocean/rollback.sh previous
```

## Project layout

```
deploy/
├── digitalocean/
│   ├── bootstrap-server.sh        # One-time provisioning: users, dirs, template copies
│   ├── deploy.sh                  # Run on host: unpack release, swap current symlink, restart, verify, prune
│   ├── rollback.sh                # Run on host: flip current back to the recorded "previous" release
│   ├── verify.sh                  # Health + readiness + desk + (optional) bot probes (JSON or human output)
│   ├── sqlite-backup.js           # Node script using better-sqlite3 .backup() — used by lib/backup.js too
│   ├── yenedesk-backend.service   # systemd unit for the Node backend (user `yenedesk`, EnvironmentFile)
│   ├── yenedesk-watchdog.sh       # Probes backend/nginx/cloudflared/bot; restarts the failing unit
│   ├── yenedesk-watchdog.service  # Oneshot service that runs the watchdog script
│   ├── yenedesk-watchdog.timer    # Persistent timer: OnUnitActiveSec=1min, OnBootSec=2min
│   ├── yenedesk-deploy.sudoers    # NOPASSWD for the deploy user: systemctl + journalctl yenedesk-backend
│   ├── nginx-desk.conf            # External vhost (desk.example.com) for Cloudflare-tunnel ingress
│   ├── nginx-desk-local.conf      # Same role, deployed alongside the current symlink
│   ├── nginx-bot.conf             # Bot hostname (bot.example.com): only /api/integrations/telegram/webhook + /api/health
│   ├── cloudflared-config.yml     # Tunnel YOUR_TUNNEL_UUID → http://localhost:8080
│   └── backend.env.example        # Template for /opt/yenedesk/shared/backend.env
└── docker/
    └── frontend-nginx.conf        # nginx config baked into the Dockerfile.frontend image
```

## Key entry points

- [digitalocean/bootstrap-server.sh](digitalocean/bootstrap-server.sh) —
  Creates the `yenedesk-deploy` user, adds it to `www-data`, ensures
  `/opt/yenedesk/{releases,shared/{release-state,system,bin}}` and
  `/var/lib/yenedesk/backups` exist with the right perms, copies the
  service/conf/script templates into `shared/`, and seeds
  `shared/backend.env` from `backend/.env` if present.
- [digitalocean/deploy.sh](digitalocean/deploy.sh) — Reads
  `--release-archive` and `--release-sha`, extracts to
  `/opt/yenedesk/releases/<sha>`, flips the `current` symlink atomically
  via a temporary link rename, restarts `yenedesk-backend`, runs
  `verify.sh`, records `previous`/`current` SHA files in
  `shared/release-state/`, and prunes old releases. On failure it rolls
  forward (back) to the previous SHA.
- [digitalocean/rollback.sh](digitalocean/rollback.sh) — Only the literal
  argument `previous` is supported (any other arg exits non-zero). Reads
  `shared/release-state/previous`, swaps the symlink, and restarts the
  backend.
- [digitalocean/verify.sh](digitalocean/verify.sh) — Polls
  `${BACKEND_URL}/api/health`, then `/api/ready` (with `node -e` to assert
  `status === 'ok'`), then `${DESK_URL}`, then optionally the bot host. Up
  to `${VERIFY_ATTEMPTS:-15}` retries spaced `${VERIFY_SLEEP_SECONDS:-2}`s
  apart. Emits JSON when called with `--json`.
- [digitalocean/sqlite-backup.js](digitalocean/sqlite-backup.js) — CLI:
  `sqlite-backup.js <source-db> <target-db>`. Uses `better-sqlite3`'s
  `.backup()` (online, hot-copy). Same script is invoked by
  [../backend/lib/backup.js](../backend/lib/backup.js).
- [digitalocean/yenedesk-backend.service](digitalocean/yenedesk-backend.service) —
  systemd unit. `User=yenedesk`, `Group=www-data`,
  `WorkingDirectory=/opt/yenedesk/current/backend`,
  `EnvironmentFile=/opt/yenedesk/shared/backend.env`,
  `ProtectSystem=strict`, `ReadWritePaths=/var/lib/yenedesk`.
- [digitalocean/yenedesk-watchdog.sh](digitalocean/yenedesk-watchdog.sh) —
  Restarts `yenedesk-backend` / `nginx` / `cloudflared` if their health
  probe fails. Bot host is probed only when `APP_BASE_URL` is set in
  `backend.env`.
- [digitalocean/yenedesk-deploy.sudoers](digitalocean/yenedesk-deploy.sudoers) —
  Three lines granting NOPASSWD for `systemctl restart` /
  `systemctl status` / `journalctl -u` against `yenedesk-backend`. Nothing
  else.
- [digitalocean/nginx-desk-local.conf](digitalocean/nginx-desk-local.conf) /
  [nginx-desk.conf](digitalocean/nginx-desk.conf) — Serve the frontend
  from `/opt/yenedesk/current/frontend/dist`, proxy `/api/` to
  `127.0.0.1:3010`. The "local" variant listens on `127.0.0.1:8080` and is
  the one the Cloudflare tunnel targets.
- [digitalocean/nginx-bot.conf](digitalocean/nginx-bot.conf) — Public bot
  vhost on ports 80/443. **Only** `/api/integrations/telegram/webhook` and
  `/api/health` are proxied; everything else returns 404.
- [docker/frontend-nginx.conf](docker/frontend-nginx.conf) — Bakes into
  the `yenedesk-frontend` Docker image; proxies `/api/` to the `backend`
  compose service and falls back to `index.html` for SPA routing.

## Configuration

Environment variables consulted by the deploy scripts (override at the
caller side, not from a config file in this directory):

| Variable | Used by | Default |
|---|---|---|
| `APP_ROOT` | bootstrap, deploy, rollback | `/opt/yenedesk` |
| `RELEASES_DIR` | deploy | `${APP_ROOT}/releases` |
| `CURRENT_LINK` | deploy, rollback | `${APP_ROOT}/current` |
| `SHARED_DIR` | deploy | `${APP_ROOT}/shared` |
| `STATE_DIR` | deploy, rollback | `${SHARED_DIR}/release-state` |
| `SHARED_ENV_FILE` | deploy | `${SHARED_DIR}/backend.env` |
| `BACKUP_DIR` | deploy | `/var/lib/yenedesk/backups` |
| `DATABASE_PATH` | deploy (pre-deploy backup) | `/var/lib/yenedesk/database.db` |
| `BACKEND_SERVICE` | deploy, rollback | `yenedesk-backend` |
| `APP_GROUP` | bootstrap, deploy | `www-data` |
| `DEPLOY_USER` | bootstrap | `yenedesk-deploy` |
| `APP_USER` | bootstrap | `yenedesk` |
| `BOT_HOSTNAME` | watchdog, verify (optional bot probe) | derived from `APP_BASE_URL` in `backend.env` |
| `BACKEND_URL` | verify | `http://127.0.0.1:3010` |
| `DESK_URL` | verify | `http://127.0.0.1:8080` |
| `VERIFY_ATTEMPTS` | verify | `15` |
| `VERIFY_SLEEP_SECONDS` | verify | `2` |

The runtime backend env (`backend.env`) is documented separately in
[../backend/README.md](../backend/README.md). The template in this
directory is at [digitalocean/backend.env.example](digitalocean/backend.env.example).

## Tests

There are no tests in `deploy/`. The bash scripts are exercised
implicitly during deploys; `verify.sh` is the closest thing to a smoke
test. The
[../ops-dashboard/server/deployment-manager.js](../ops-dashboard/server/deployment-manager.js)
shells out to the same scripts and has unit coverage in
[../ops-dashboard/tests/server.test.js](../ops-dashboard/tests/server.test.js).

## Build / deploy

These files are themselves the build artifacts — they ship inside the
CI-built `release-bundle.tar.gz` and are unpacked into
`/opt/yenedesk/releases/<sha>/deploy/`. The bootstrap step (`bootstrap-server.sh`)
copies the unit/conf/script templates into `/opt/yenedesk/shared/system/`
so subsequent deploys can update the on-disk copies if they change.

## Known gaps / dev-mode caveats

- **Placeholders in shipped configs.** `cloudflared-config.yml` contains
  literal `YOUR_TUNNEL_UUID`; the nginx vhosts hard-code
  `desk.example.com` / `bot.example.com`. Edit these on the host before
  enabling.
- **No Let's Encrypt automation here.** The bot vhost references
  `/etc/letsencrypt/live/bot.example.com/...` but the certificate
  provisioning is out-of-scope for these scripts (use `certbot --nginx`
  or your existing process).
- **`rollback.sh` only rolls back one step.** It reads the single
  `shared/release-state/previous` file. Multi-step rollback requires
  re-deploying an older SHA via the GitHub Action.
- **Backup script assumes WAL mode.** Fine for the backend's pragmas, but
  if you ever switch journal modes, `better-sqlite3 .backup()` should still
  work (it uses SQLite's online backup API).
- **No automated cleanup of `/tmp/yenedesk-deploy-*` staging
  directories** on the host — `deploy-production.yml` removes its own
  after a successful deploy, but a failed SCP could leave a directory
  behind.
- **Watchdog assumes the backend lives on `127.0.0.1:3010` and nginx
  serves the desk on `127.0.0.1:8080`.** Any host-level port change
  requires editing both `yenedesk-watchdog.sh` and the nginx vhosts.
- **No `compose.yml` for the prod-on-Docker path is committed here.** The
  Docker stack at the repo root ([../docker-compose.yml](../docker-compose.yml))
  is a generic compose file with `app`/`local`/`ops` profiles and is not
  produced or consumed by the DigitalOcean scripts.
- **systemd unit files are not auto-installed.** They are copied into
  `/opt/yenedesk/shared/system/` by `bootstrap-server.sh` but it's on
  the operator to `install` them into `/etc/systemd/system/` and run
  `daemon-reload`.
