# YeneDesk local deployment handoff

Local-dev stack on Anatoli's Mac, reachable from the iPhone through Tailscale.

## Verified working

- Branch: `yenedesk-latest`.
- Docker profile: `local`.
- Services:
  - `backend`: `http://127.0.0.1:3010`, healthy, restart policy `unless-stopped`.
  - `frontend`: `http://127.0.0.1:8080`, healthy, restart policy `unless-stopped`.
  - `ops-dashboard`: `http://127.0.0.1:3020`, healthy, restart policy `unless-stopped`.
- Persistent database volume: `yenedesk_clean_main_yenedesk-data`, mounted at `/data/database.db`.
- `sqlite-vec` loads successfully in the backend container; semantic search is enabled.
- Private web URL: `https://anatolis-macbook-pro.tailb8b5c1.ts.net:8443/`.
- iPhone backend URL: `http://100.121.127.46:3010`.
- Telegram bot: `@yenedesk_bot`.
- Telegram webhook URL: `https://anatolis-macbook-pro.tailb8b5c1.ts.net/api/integrations/telegram/webhook`.
- Tailscale routing:
  - `:8443` is tailnet-only and proxies the frontend nginx service.
  - `:443` Funnel exposes only `/api/integrations/telegram/webhook`.
  - The old unused `:3011` Serve route has been removed.
- `.env` path: `/Users/mac/Desktop/YeneDesk_clean_main/.env`.
- Restart everything:

```sh
cd /Users/mac/Desktop/YeneDesk_clean_main
docker compose --profile local up -d
```

## Current caveats

- Backend is in development auth-bypass mode: `NODE_ENV=development`, no `API_KEY`, no `SESSION_SECRET`, no `ADMIN_PASSWORD`.
- The iOS app currently sends no auth header, so enabling backend API auth requires an iOS app change first.
- AI provider is Gemini, not Fireworks: `AI_PROVIDER=gemini`, `AI_MODEL=gemini-3.1-flash-lite`.
- The iOS app uses `NSAllowsArbitraryLoads=true` for the local HTTP backend. This is a dev-only ATS exception.
- Telegram `getWebhookInfo` may still show an old `last_error_message` from before the webhook path fix, even though direct webhook probing returns `{"ok":true}`.
- Free personal-team iOS sideloading may require re-signing periodically.
- iOS test target still has empty `DEVELOPMENT_TEAM`; app build/run target is signed and installed.

## Useful verification commands

```sh
docker compose --profile local ps
/usr/local/bin/tailscale status
/usr/local/bin/tailscale serve status
curl -sS http://127.0.0.1:3010/api/health
curl -sS https://anatolis-macbook-pro.tailb8b5c1.ts.net:8443/api/health
curl -sS http://100.121.127.46:3010/api/health
```

Backend structured logs are inside the container:

```sh
docker compose exec backend sh -c 'tail -n 80 /app/logs/*.jsonl'
```

## Do not commit

- `.env` is gitignored and dockerignored. It contains API tokens and webhook secrets.
