# YeneDesk Admin Dashboard

External admin dashboard for the active YeneDesk repo. It runs as the `@yenedesk/ops-dashboard` workspace with its own process, port, auth, data directory, audit chain, and `/admin-api/*` server API.

## Local Development

Generate admin auth values:

```bash
npm -w @yenedesk/ops-dashboard run auth:hash -- "a-long-unique-password"
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Run the API and Vite UI:

```bash
YENEDESK_ADMIN_PASSWORD_HASH='pbkdf2$...' \
YENEDESK_ADMIN_SESSION_SECRET='replace-with-generated-secret' \
npm run dev:ops:server

npm run dev:ops
```

Open `http://127.0.0.1:5174`. Vite proxies `/admin-api` to `http://127.0.0.1:3020`.

## Production Settings

Use `YENEDESK_ADMIN_*` for dashboard config and `YENEDESK_*` for product targets:

- `YENEDESK_ADMIN_HOST=127.0.0.1`
- `YENEDESK_ADMIN_PORT=3020`
- `YENEDESK_ADMIN_USERNAME=admin`
- `YENEDESK_ADMIN_PASSWORD_HASH`
- `YENEDESK_ADMIN_SESSION_SECRET`
- `YENEDESK_ADMIN_DATA_DIR`
- `YENEDESK_ADMIN_REPO_ROOT`
- `YENEDESK_BACKEND_URL`
- `YENEDESK_FRONTEND_URL`

Keep the host bound to loopback unless a trusted HTTPS perimeter, VPN, or SSH tunnel is in front of it.

## Mutation Gate

Mutating deployment, CI, webhook, rollback, and systemd restart actions are disabled unless:

- `YENEDESK_ADMIN_ENABLE_MUTATIONS=true`
- the request body includes `confirmation` equal to `YENEDESK_ADMIN_ACTION_CONFIRMATION`
- the request has a valid server-side session and CSRF token

Routine checks, preflights, integration tests, env backup/restore, and support bundles still require auth and CSRF where applicable.

## Capabilities

- `/admin-api/auth/*`: PBKDF2 password auth, server-side sessions, CSRF.
- `/admin-api/workspace/snapshot`: repo health, package layout, findings, service/job state.
- `/admin-api/config/env`: allowlisted editor for `backend/.env` with `0600` writes and backups.
- `/admin-api/deployments/*`: local, Docker, and VPS deployment status/preflight/deploy/rollback.
- `/admin-api/ci/*`: GitHub Actions status and protected workflow dispatch.
- `/admin-api/integrations/*`: Telegram and AI status/tests.
- `/admin-api/audit`: hash-chained JSONL audit events in `${YENEDESK_ADMIN_DATA_DIR}/audit.jsonl`.
- `/admin-api/support-bundle`: redacted snapshot with deployments, integrations, audit, and backups.
- Runbooks tab: static operational commands retained from the previous ops dashboard.

## Data And Hygiene

Runtime data lives under `YENEDESK_ADMIN_DATA_DIR` and is ignored by git. Do not commit `.env`, `.data`, `state/`, `dist/`, `node_modules`, or temporary files.
