# Ops Dashboard

The ops dashboard is an owner control plane for YeneDesk. It runs as a separate
Express server and Vite React SPA with its own auth, session, CSRF, mutation
confirmation, state store, and audit log.

## Run

```bash
npm install
cp ops-dashboard/.env.example ops-dashboard/.env
npm -w @yenedesk/ops-dashboard run dev:server
npm -w @yenedesk/ops-dashboard run dev
```

API default: `http://127.0.0.1:3020`.
Vite SPA default: `http://127.0.0.1:5174`.

For a built run:

```bash
npm -w @yenedesk/ops-dashboard run build
NODE_ENV=production npm -w @yenedesk/ops-dashboard start
```

## Scripts

```bash
npm -w @yenedesk/ops-dashboard test
npm -w @yenedesk/ops-dashboard run build
npm -w @yenedesk/ops-dashboard run auth:hash -- "a-long-password"
```

## Structure

```text
ops-dashboard/
  server/             Express /admin-api implementation
  src/                React SPA
  tests/              Node test runner coverage
  scripts/            Owner password hash helper
  vite.config.js
  package.json
```

## Capabilities

- Owner setup, login, logout, and session status.
- Backend health/readiness and integration status inspection.
- Job runner for configured npm and deployment tasks.
- Backend environment preview, update, backup, and restore.
- GitHub Actions status and deploy trigger integration.
- Telegram webhook and AI provider test helpers.
- Deployment and rollback helpers for the configured release path.
- Hash-chained audit log.
- AI-fixer parsing and explicit diff/config application.

The SPA fetch wrapper only talks to `/admin-api/*` and rejects product
`/api/*` paths.

## Configuration

Common environment values:

- `YENEDESK_ADMIN_HOST`, `YENEDESK_ADMIN_PORT`
- `YENEDESK_ADMIN_USERNAME`
- `YENEDESK_ADMIN_PASSWORD_HASH`
- `YENEDESK_ADMIN_SESSION_SECRET`
- `YENEDESK_ADMIN_DATA_DIR`
- `YENEDESK_ADMIN_REPO_ROOT`
- `YENEDESK_ADMIN_ENABLE_MUTATIONS`
- `YENEDESK_ADMIN_ACTION_CONFIRMATION`
- `YENEDESK_BACKEND_URL`
- `YENEDESK_FRONTEND_URL`
- `YENEDESK_API_KEY`
- `YENEDESK_ADMIN_GITHUB_REPO`
- `YENEDESK_ADMIN_GITHUB_TOKEN`

Mutations are disabled unless `YENEDESK_ADMIN_ENABLE_MUTATIONS=true`; the
confirmation phrase must also match `YENEDESK_ADMIN_ACTION_CONFIRMATION`.

## Tests

```bash
npm -w @yenedesk/ops-dashboard test
```

The suite covers auth, config validation, environment file update/restore,
server routes, setup flow, CSRF, mutation gate behavior, audit shape, owner
console endpoints, and regression scenarios.
