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

- Production secrets live at `/opt/yenedesk/shared/backend.env`, not inside release directories.
