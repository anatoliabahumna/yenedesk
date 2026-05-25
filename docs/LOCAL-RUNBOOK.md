# Local Runbook

This runbook covers local development and local Docker operation.

## Node Development

Install dependencies:

```bash
npm install
```

Start the backend:

```bash
npm -w @yenedesk/backend run dev
```

Start the web app:

```bash
npm -w @yenedesk/frontend run dev
```

Start the ops dashboard:

```bash
npm -w @yenedesk/ops-dashboard run dev:server
npm -w @yenedesk/ops-dashboard run dev
```

Development URLs:

- Backend: `http://127.0.0.1:3010`
- Web app: `http://127.0.0.1:5173`
- Ops dashboard SPA: `http://127.0.0.1:5174`
- Ops dashboard API: `http://127.0.0.1:3020`

## Docker Local Stack

Start all local services:

```bash
docker compose --profile local up -d
```

Check service status:

```bash
docker compose --profile local ps
```

Stop the stack:

```bash
docker compose --profile local down
```

Docker URLs:

- Backend: `http://127.0.0.1:3010`
- Web app: `http://127.0.0.1:8080`
- Ops dashboard: `http://127.0.0.1:3020`

The Docker backend stores SQLite at `/data/database.db` in the
`yenedesk-data` volume.

## Health Checks

Backend:

```bash
curl -sS http://127.0.0.1:3010/api/health
curl -sS http://127.0.0.1:3010/api/ready
```

Frontend through Docker:

```bash
curl -sS http://127.0.0.1:8080/
```

Ops dashboard:

```bash
curl -sS http://127.0.0.1:3020/admin-api/auth/status
```

## iOS Device Setup

Open `ios/YeneDeskNative.xcodeproj`, select the `YeneDeskNative` scheme, and
run on an iOS 17+ simulator or provisioned device.

The app stores its backend URL in Settings. Local HTTP is allowed for localhost,
private LAN addresses, Tailscale IPv4 addresses, and the configured tailnet host.

## Telegram Setup

Configure the backend with:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_ALLOWED_USER_ID`
- `TELEGRAM_WEBHOOK_SECRET`
- `APP_BASE_URL`

Webhook helpers:

```bash
npm -w @yenedesk/backend run telegram:set-webhook
npm -w @yenedesk/backend run telegram:delete-webhook
npm -w @yenedesk/backend run telegram:test-message
```

## Logs

Backend logs default to `backend/logs/` for local Node development. Docker logs
can be inspected with:

```bash
docker compose logs backend
docker compose logs frontend
docker compose logs ops-dashboard
```
