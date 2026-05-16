# ops-dashboard

## What it is

A separate owner-facing control plane for YeneDesk. It is its own Node.js +
Express server on port 3020 with its own Vite + React SPA bundle, completely
independent of the product API. From here the owner can:

- inspect the running backend (workspace snapshot, readiness, integration
  status),
- start/stop dev services and run jobs (backend/frontend tests, builds, root
  CI) by spawning npm processes,
- preview and update `/opt/yenedesk/shared/backend.env` with on-disk backups,
- trigger production deployments via GitHub Actions or the local deploy
  scripts, and roll back to the previous release,
- set/delete the Telegram webhook and send a test message,
- view a tamper-evident audit log,
- accept an "AI fixer" reply (free-form text) and apply it as either a
  config change or a unified diff against the repo.

It does **not** call the product API for data; it only probes its health
endpoints. The SPA refuses to issue requests to `/api/*` paths
([src/lib/api.js:21-25](src/lib/api.js)).

## Requirements

- Node.js >= 22.
- A repo checkout to point `YENEDESK_ADMIN_REPO_ROOT` at (defaults to two
  levels above `ops-dashboard/`).
- `git`, `npm`, `systemctl` (production only), and `tar` on `PATH` for the
  deployment manager. CI/CD integrations also need a GitHub PAT scoped to
  `actions:read,write` and the target repo.

## Install & run (dev)

```bash
# from repo root
npm install
cp ops-dashboard/.env.example ops-dashboard/.env

# generate an owner password hash and paste it into .env
npm -w @yenedesk/ops-dashboard run auth:hash -- "a-long-unique-password"
# then either set YENEDESK_ADMIN_PASSWORD_HASH=... in .env,
# or skip it and use the first-run /admin-api/auth/setup flow

# run the API
npm -w @yenedesk/ops-dashboard run dev:server   # node server/index.js, port 3020

# in another terminal, run the SPA dev server with proxy
npm -w @yenedesk/ops-dashboard run dev          # vite, port 5174
```

For a production-style run against a built SPA bundle:

```bash
npm -w @yenedesk/ops-dashboard run build
NODE_ENV=production npm -w @yenedesk/ops-dashboard start
```

**Auth state on first run.** If no `YENEDESK_ADMIN_PASSWORD_HASH` and no
`owner-auth.json` exists in `YENEDESK_ADMIN_DATA_DIR`, the server logs
`[admin] Auth is not configured` and every authenticated route 503s. The
SPA's first screen is the setup flow that calls
`POST /admin-api/auth/setup` to write `owner-auth.json` (mode `0600`) and
create the first session ([server/app.js:122-157](server/app.js)). Once
`owner-auth.json` exists, `/admin-api/auth/setup` returns 409.

## Project layout

```
ops-dashboard/
├── package.json
├── vite.config.js          # SPA build + 5174 dev server with /admin-api proxy to :3020
├── tailwind.config.js, postcss.config.js, components.json, eslint.config.js
├── index.html
├── .env.example
├── scripts/
│   └── hash-password.js    # CLI: print a PBKDF2-SHA512 hash for the owner password
├── server/                 # The Express API at /admin-api/*
│   ├── index.js            # Process bootstrap, signal handling
│   ├── app.js              # Route table — all /admin-api/* endpoints
│   ├── env.js              # Loads .env into process.env at boot
│   ├── config.js           # getConfig + getAuthStatus (validates hash + secret)
│   ├── auth.js             # PBKDF2 password, in-memory session map, login limiter
│   ├── security.js         # CSRF, same-origin, mutation gate, security headers, jsonParser
│   ├── state-store.js      # Single JSON file: jobs, deployments, integrationTests, backups, enrollments
│   ├── audit.js, audit-log.js    # Hash-chained audit log
│   ├── actions.js          # SERVICE_DEFINITIONS, JOB_DEFINITIONS, spawn helpers
│   ├── workspace.js        # Snapshot: git state, health probes, integration summary
│   ├── deployment-manager.js     # Compose detection, preflight, deploy, rollback
│   ├── cicd-manager.js     # GitHub Actions workflow_dispatch wrapper
│   ├── github.js           # GitHub REST client (CI status, deploy workflows)
│   ├── integration-manager.js    # Telegram webhook + AI provider test runners
│   ├── env-config.js       # Read / preview-diff / update / restore backend.env
│   └── owner-console.js    # Overview, diagnostic markdown, AI fixer parsing + apply
├── src/                    # The SPA
│   ├── main.jsx, App.jsx, index.css
│   ├── lib/api.js          # /admin-api fetch wrapper; refuses /api/* paths
│   ├── lib/runbooks.js, lib/utils.js
│   └── components/ui/      # Radix-based UI primitives (alert, badge, button, card,
│                           #   field, input, label, progress, separator, skeleton,
│                           #   switch, table, tabs, toggle-group, tooltip)
└── tests/                  # node --test
    ├── auth.test.js
    ├── config.test.js
    ├── env-config.test.js
    ├── regressions.test.js
    └── server.test.js
```

## Key entry points

- [server/index.js](server/index.js) — boot, listen, shutdown handling.
- [server/app.js](server/app.js) — every `/admin-api/*` route. Mutations are
  gated by `requireMutationConfirmation` (from `security.js`); the explicit
  allowlist of read-only/auth-only routes is enumerated in
  `READ_ONLY_OR_AUTH_ROUTES` ([app.js:50-59](server/app.js)).
- [server/config.js](server/config.js) — env precedence, validation of the
  password hash and session secret formats, public-config projection sent
  to the SPA.
- [server/auth.js](server/auth.js) — `hashPassword`, `verifyPassword`,
  `createSessionManager` (in-memory map keyed by HMAC-SHA256 digest of the
  session token), `createLoginLimiter` (per-IP + username, 5 attempts in 15
  minutes → 10-minute lockout).
- [server/state-store.js](server/state-store.js) — read/write to
  `admin-state.json` in `YENEDESK_ADMIN_DATA_DIR`. Limits each list to
  100 entries (50 for config backups).
- [server/deployment-manager.js](server/deployment-manager.js) — detects
  `docker-compose.yml`/`compose.yaml`, runs preflight (git status, disk
  space, env-file presence), invokes
  `deploy/digitalocean/deploy.sh` for VPS deploys, and `rollback.sh` for the
  rollback path.
- [server/cicd-manager.js](server/cicd-manager.js) + [server/github.js](server/github.js) —
  GitHub REST integration; needs `YENEDESK_ADMIN_GITHUB_REPO` and
  `YENEDESK_ADMIN_GITHUB_TOKEN`.
- [server/integration-manager.js](server/integration-manager.js) — calls the
  backend's Telegram CLI scripts and runs an end-to-end AI provider test
  via the product API (using `YENEDESK_API_KEY` if set).
- [server/owner-console.js](server/owner-console.js) — parses an AI-fixer
  reply (free-form text or a unified diff) and exposes
  `applyUnifiedDiff(config, diffText)` so the owner can patch the repo from
  the dashboard. Confirmation strings are `APPLY FIX` for config changes
  and `APPLY CODE FIX` for diffs.

## Configuration

Every `process.env.*` referenced under `server/` or `scripts/`:

| Env var | Where used | Default |
|---|---|---|
| `NODE_ENV` | `config.js`, `app.js` | unset (treated as dev) |
| `YENEDESK_ADMIN_HOST` | `config.js` | `127.0.0.1` |
| `YENEDESK_ADMIN_PORT` | `config.js` | `3020` |
| `YENEDESK_ADMIN_USERNAME` | `config.js` | `admin` |
| `YENEDESK_ADMIN_PASSWORD_HASH` | `config.js` (PBKDF2-SHA512 format string) | unset |
| `YENEDESK_ADMIN_SESSION_SECRET` | `config.js` (HMAC key, ≥32 chars) | unset |
| `YENEDESK_ADMIN_SESSION_HOURS` | `config.js` | `8` |
| `YENEDESK_ADMIN_AUTH_FILE` | `config.js` | `${dataDir}/owner-auth.json` |
| `YENEDESK_ADMIN_DATA_DIR` | `config.js` | `/var/lib/yenedesk/ops-dashboard` (prod) or `ops-dashboard/.data` (dev) |
| `YENEDESK_ADMIN_REPO_ROOT` | `config.js` | `path.resolve(__dirname, '../..')` |
| `YENEDESK_ADMIN_RELEASE_STATE_DIR` | `config.js` | `/opt/yenedesk/shared/release-state` |
| `YENEDESK_ADMIN_BACKUP_DIR` | `config.js` | `/var/lib/yenedesk/backups` |
| `YENEDESK_ADMIN_BACKEND_SERVICE` | `config.js`, deployment-manager | `yenedesk-backend` |
| `YENEDESK_ADMIN_ENABLE_MUTATIONS` | `config.js`, gated in `security.js` | `false` |
| `YENEDESK_ADMIN_ACTION_CONFIRMATION` | `config.js` | `YENEDESK` |
| `YENEDESK_ADMIN_REQUEST_TIMEOUT_MS` | `config.js` | `5000` |
| `YENEDESK_BACKEND_URL` | `config.js`, used by integration tests | `http://127.0.0.1:3010` |
| `YENEDESK_FRONTEND_URL` | `config.js` | `http://127.0.0.1:5173` |
| `YENEDESK_API_KEY` | `config.js`, integration tests | unset |
| `YENEDESK_ADMIN_GITHUB_REPO` | `config.js`, github.js | unset |
| `YENEDESK_ADMIN_GITHUB_TOKEN` | `config.js`, github.js | unset |
| `YENEDESK_ADMIN_GITHUB_DEPLOY_WORKFLOW` | `config.js`, cicd-manager | `deploy-production.yml` |
| `YENEDESK_VPS_APP_ROOT` | deployment-manager (VPS root override) | `/opt/yenedesk` |
| `YENEDESK_ENABLE_LOCAL_VPS_ROLLBACK` | deployment-manager (feature flag) | unset |

The session secret and password hash must pass strict format checks
([config.js:18-39](server/config.js)) — placeholder values
(`replace_salt`, `replace-`, etc.) are rejected and treated as if unset.

## Tests

Run with `npm -w @yenedesk/ops-dashboard test` (uses Node's built-in test
runner). Coverage:

- [tests/auth.test.js](tests/auth.test.js) — password hashing, session
  manager, login limiter.
- [tests/config.test.js](tests/config.test.js) — env-derived config defaults,
  validation of the hash/secret formats.
- [tests/env-config.test.js](tests/env-config.test.js) — backend.env
  read/preview/update/restore plus backup retention.
- [tests/server.test.js](tests/server.test.js) — `createApp({...})` end-to-end:
  setup flow, CSRF, mutation gate, audit log shape, owner-console endpoints,
  Telegram and AI integration adapters (mocked).
- [tests/regressions.test.js](tests/regressions.test.js) — pinned scenarios
  that previously broke (route precedence, public config shape, etc.).

Not covered: real GitHub Actions API (mocked via `fetch` stubs), real
`systemctl` (assertions only check the spawned command line), the SPA UI
(no Vitest setup in this workspace).

## Build / deploy

- **Docker:** [Dockerfile.ops-dashboard](../Dockerfile.ops-dashboard) at the
  repo root — two-stage Alpine build that produces `ops-dashboard/dist/`,
  runs `node ops-dashboard/server/index.js` as the `node` user on port
  3020. Wired into [docker-compose.yml](../docker-compose.yml) under the
  `ops` and `local` profiles. Bind-mounts the repo root at `/workspace` and
  state at `/data/ops-dashboard` — the `/workspace` mount is how
  `deployment-manager.js` can run git/npm against the source tree.
- **Bare-metal:** ship the built `ops-dashboard/dist/` + `ops-dashboard/server/`
  + `node_modules` alongside the production backend. There is no systemd
  unit file checked into this branch (the existing release path treats
  the ops-dashboard as a Docker-only deployment).

## Known gaps / dev-mode caveats

- **The ops-dashboard has its own owner credential** — completely separate
  from the product API's `ADMIN_PASSWORD`. Forgetting this is the most
  common source of "I can log in to the app but not the dashboard" confusion.
- **`YENEDESK_ADMIN_ENABLE_MUTATIONS=false` by default.** Even after login,
  every mutating route returns 403 until this flag flips to `true`. The
  per-request confirmation phrase (`YENEDESK_ADMIN_ACTION_CONFIRMATION`)
  must also be submitted with each mutation.
- **In-memory sessions.** Restarting the server logs every owner out. Fine
  for a single-owner deployment; mention it before scaling.
- **AI-fixer "apply code diff" path runs `git apply`** against
  `YENEDESK_ADMIN_REPO_ROOT`. In Docker, that's the bind-mounted host repo.
  Treat this endpoint as privileged.
- **Audit log is append-only and hash-chained**, but it lives in the same
  JSON file as the rest of the state and is not externally shipped. Anyone
  with shell access to `YENEDESK_ADMIN_DATA_DIR` can rewrite it.
- **`/admin-api` does not stream long-running jobs.** `runJob` returns a job
  id; the SPA polls `/admin-api/jobs/:id` for updates. Output above 16 KB
  is truncated by `trimOutput` in [server/actions.js:90-93](server/actions.js).
- **No CSRF on `POST /admin-api/agent/enroll`.** This endpoint exists to
  exchange an enrollment token for a registration record before a session
  cookie exists — the token itself is the credential. Audit logs record
  the resulting `agent.enroll` event.
- **`replace_*` placeholders in env are treated as missing.** This is
  intentional ([config.js:18-39](server/config.js)) so accidentally
  committing the example file does not appear "configured".
