# Yene Desk

Yene Desk is a private personal workspace for:

- notes and journals
- reminders and focus items
- finance tracking
- fitness logs
- meal planning
- PC build tracking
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

The repo includes a workflow at `.github/workflows/deploy-digitalocean.yml`.

Add these repository secrets before enabling deploys:

- `DO_SSH_HOST`
- `DO_SSH_PORT` set this to `22` unless you changed the SSH port
- `DO_SSH_USER` use `root` unless you already prepared a deployment user with the required permissions
- `DO_SSH_PRIVATE_KEY`

The workflow:

1. installs dependencies
2. runs backend tests
3. builds the frontend
4. syncs the repo to `/opt/yenedesk` on the VPS
5. rebuilds on the VPS
6. restarts `yenedesk-backend`
7. reloads `nginx`

## Important Notes

- Do not commit `backend/.env`.
- Do not store the SQLite database inside the repo on the server.
- Set `ADMIN_PASSWORD` and `SESSION_SECRET` in production for browser access.
- `API_KEY` is optional and should only be used for non-browser automation.
- Fireworks and Telegram secrets are managed through environment variables, not the app UI or SQLite.
