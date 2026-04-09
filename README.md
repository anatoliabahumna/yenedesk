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

## Production Deployment

This repo is set up for a single Ubuntu VPS on DigitalOcean with:

- `desk.example.com` for the web app
- `bot.example.com` for the Telegram webhook
- `nginx` in front of the backend
- `systemd` for the backend process
- optional Cloudflare Access as an extra perimeter layer

See the full guide in `deploy/digitalocean/README.md`.

## GitHub Actions Deployment

The repo now uses two workflows:

- `.github/workflows/ci.yml`
- `.github/workflows/deploy-production.yml`

`ci.yml` runs on PRs and `main`, then uploads a deploy manifest and the built frontend artifact when runtime deployment is needed.

`deploy-production.yml` consumes those artifacts after the GitHub `production` environment approves the deploy, stages a release under `/opt/yenedesk/releases/<sha>`, flips `/opt/yenedesk/current`, and rolls back automatically if verification fails.

On GitHub plans without required-reviewer environments, use `workflow_dispatch` as the production gate and leave automatic production deploys disabled.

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
