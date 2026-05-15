# Yene Desk

Yene Desk is a private personal workspace for:

- notes and journals
- reminders and focus items
- finance tracking
- fitness logs
- meal planning
- Telegram capture with Fireworks parsing

## Project Structure

- `frontend/` - Vite + React app
- `backend/` - Express + SQLite API
- `ops-dashboard/` - optional external control center for deployment, integrations, jobs, audit, and recovery
- `deploy/digitalocean/` - production deployment templates

## Local Development

Backend:

```bash
cd backend
npm ci
npm run dev
```

Frontend:

```bash
cd frontend
npm ci
npm run dev
```

The frontend proxies `/api` to `http://localhost:3010` during development.

Optional admin dashboard:

```bash
npm run dev:ops:server
npm run dev:ops
```

The admin dashboard is a separate external control plane at `ops-dashboard/`, with its own auth, port, data directory, and `/admin-api/*` endpoints. Keep it bound to `127.0.0.1` unless it is behind VPN, SSH tunnel, Cloudflare Access, or another trusted HTTPS perimeter. Production mutations are disabled unless `YENEDESK_ADMIN_ENABLE_MUTATIONS=true`; every gated action still requires `YENEDESK_ADMIN_ACTION_CONFIRMATION` and is written to the hash-chained audit log.

See `ops-dashboard/README.md` for auth setup, env vars, deployment controls, integrations, runbooks, and Docker usage.

## Production Deployment

This repo is set up for a single Ubuntu VPS on DigitalOcean with:

- `desk.example.com` for the web app
- `bot.example.com` for the Telegram webhook
- `nginx` in front of the backend
- `systemd` for the backend process
- optional Cloudflare Access as an extra perimeter layer

See the full guide in `deploy/digitalocean/README.md`.

## Docker Compose

The optional Docker surface is intended for local smoke runs or a small self-hosted deployment:

```bash
docker compose --profile local up --build
```

Ports:

- `http://localhost:8080` - frontend, with `/api` proxied to the backend container
- `http://localhost:3010` - backend API
- `http://localhost:3020` - optional admin dashboard

Set production secrets through your shell or a local `.env` file before starting Docker. At minimum configure backend `ADMIN_PASSWORD` and `SESSION_SECRET`; configure `YENEDESK_ADMIN_PASSWORD_HASH` and `YENEDESK_ADMIN_SESSION_SECRET` before using the admin dashboard.

## GitHub Actions Deployment

The repo now uses two workflows:

- `.github/workflows/ci.yml`
- `.github/workflows/deploy-production.yml`

`ci.yml` runs on PRs and `main`, always runs backend/frontend tests, always builds the frontend, and uploads one immutable `release-bundle.tar.gz` artifact on pushes to `main`.

`deploy-production.yml` is manual-only, resolves the requested ref to an exact SHA, downloads the matching CI release bundle for that SHA, stages a release under `/opt/yenedesk/releases/<sha>`, flips `/opt/yenedesk/current`, and rolls back automatically if verification fails.

On GitHub plans without required-reviewer environments, use `workflow_dispatch` as the production gate.

Repository secrets:

- `DO_SSH_HOST`
- `DO_SSH_PORT`
- `DO_SSH_USER` set this to `yenedesk-deploy`
- `DO_SSH_PRIVATE_KEY`

## Important Notes

- Do not commit `backend/.env`.
- Do not store the SQLite database inside the repo on the server.
- Set `ADMIN_PASSWORD` and `SESSION_SECRET` in production for browser access.
- `API_KEY` is optional and should only be used for non-browser automation.
- Fireworks and Telegram secrets are managed through environment variables, not the app UI or SQLite.
- Production secrets live at `/opt/yenedesk/shared/backend.env`, not inside release directories.
