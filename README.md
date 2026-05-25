# YeneDesk

YeneDesk is a private personal workspace with a web app, native iOS companion,
Telegram capture, and an owner operations dashboard. One Node.js backend owns the
SQLite data store and exposes the product API used by every client.

## Repository Layout

```text
backend/        Express API, SQLite schema, AI agent, Telegram integration
frontend/       Vite React workspace app and PWA
ios/            SwiftUI iOS/iPadOS companion app
ops-dashboard/  Owner control plane for health, jobs, config, and deploys
deploy/         Docker, nginx, systemd, Cloudflare, and VPS deploy assets
docs/           Current architecture, local runbook, and verification notes
```

## Runtime Shape

- Backend API: Node.js 22, Express, `better-sqlite3`, WAL mode, FTS5, optional
  `sqlite-vec`, provider-neutral AI adapters, JSONL logs, and a one-minute
  scheduler.
- Web app: React 19, Vite, TanStack Query, Tailwind, command palette, persistent
  Desk Chat, and PWA assets.
- iOS app: SwiftUI, SwiftData offline cache, runtime backend URL configuration,
  native capture/review flows, and streaming Desk Chat.
- Ops dashboard: separate Express/Vite app on its own auth/session boundary for
  health checks, jobs, config review, audit log, and deployment controls.
- Deployment: Docker Compose for local operation and DigitalOcean/nginx/systemd
  scripts for VPS operation.

## Quick Start

Install all Node workspaces from the repository root:

```bash
npm install
```

Run the backend:

```bash
npm -w @yenedesk/backend run dev
```

Run the web app:

```bash
npm -w @yenedesk/frontend run dev
```

Run the ops dashboard API and SPA:

```bash
npm -w @yenedesk/ops-dashboard run dev:server
npm -w @yenedesk/ops-dashboard run dev
```

Run the Docker local stack:

```bash
docker compose --profile local up -d
```

Default local ports:

- Backend: `http://127.0.0.1:3010`
- Web app through Docker: `http://127.0.0.1:8080`
- Web app through Vite: `http://127.0.0.1:5173`
- Ops dashboard API through Docker: `http://127.0.0.1:3020`
- Ops dashboard SPA through Vite: `http://127.0.0.1:5174`

## Configuration

The backend reads optional environment values from `backend/.env` and normal
process env. Browser/API auth is required unless you explicitly opt into the
local development bypass with `YENEDESK_DEV_AUTH_BYPASS=1`. That bypass must
stay on loopback; startup refuses unauthenticated development bypass on
non-loopback hosts such as `0.0.0.0`. Configure `API_KEY` or browser session
auth before exposing the backend outside your machine.

Important backend values:

- `DATABASE_PATH`
- `SESSION_SECRET`
- `ADMIN_PASSWORD`
- `API_KEY`
- `AI_PROVIDER`
- `AI_MODEL`
- `AI_API_KEY` or provider-specific API keys
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_ALLOWED_USER_ID`
- `TELEGRAM_WEBHOOK_SECRET`
- `APP_BASE_URL`

The web app talks to same-origin `/api/*`. In Vite dev, `/api` proxies to
`http://localhost:3010`.

The iOS app stores its backend URL in `UserDefaults`; the default is the local
Tailscale backend URL configured in `AppConfiguration.swift`.

## Verification

Run the main checks:

```bash
npm -w @yenedesk/backend test
npm -w @yenedesk/frontend test
npm -w @yenedesk/frontend run build
npm -w @yenedesk/ops-dashboard test
npm -w @yenedesk/ops-dashboard run build
```

Run the aggregate Node gate:

```bash
npm run ci
```

iOS validation is performed through Xcode with the `YeneDeskNative` scheme and
the `YeneDeskNativeTests` target.

## Current Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Local Runbook](docs/LOCAL-RUNBOOK.md)
- [Verification](docs/VERIFICATION.md)
- [Backend](backend/README.md)
- [Frontend](frontend/README.md)
- [iOS](ios/README.md)
- [Ops Dashboard](ops-dashboard/README.md)
- [Deploy](deploy/README.md)
