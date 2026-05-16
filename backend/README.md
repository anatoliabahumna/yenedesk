# backend

## What it is

Node.js 22 Express API for YeneDesk. Single-process server on port 3010 backed
by one SQLite file (via `better-sqlite3`, WAL mode, FTS5 + optional
`sqlite-vec`). Exposes `/api/*` to the web frontend and iOS app, and a
`/api/integrations/telegram/webhook` endpoint for the Telegram bot. Hosts a
provider-neutral AI agent (`lib/ai/`) that powers the command palette,
Telegram captures, and the in-app "Ask" feature. A 1-minute internal scheduler
materializes recurring tasks/transactions and runs scheduled backups.

## Requirements

- Node.js >= 22 (root [package.json:23-24](../package.json) `engines.node`).
- Build toolchain for `better-sqlite3` native bindings (Xcode CLT on macOS;
  build-essential + python on Linux).
- SQLite library with FTS5 compiled in — `better-sqlite3` bundles this. The
  `sqlite-vec` extension is loaded best-effort; if it fails, semantic notes
  search is silently disabled and a warn line is logged.

## Install & run (dev)

```bash
# from repo root
npm install                              # installs every workspace
cp backend/.env.example backend/.env     # optional — see "Configuration" below
npm -w @yenedesk/backend run dev         # nodemon on server.js, port 3010
```

The first request initializes the DB at `./backend/database.db` (or
`$DATABASE_PATH`) and runs migrations.

**Dev-mode auth bypass.** With no `.env` (or with `API_KEY` and
`SESSION_SECRET`/`ADMIN_PASSWORD` all unset) and `NODE_ENV !== 'production'`,
`authMiddleware` lets every `/api/*` request through and sets
`req.auth = { type: 'development_bypass' }` ([lib/auth.js:37-40](lib/auth.js)).
A `WARN: api auth is not configured` log line is emitted on boot. This is the
mode the iOS app currently expects. Re-enable auth before any deployment by
setting `SESSION_SECRET` + `ADMIN_PASSWORD` (browser session) and/or `API_KEY`
(bearer token).

Other commands:

```bash
npm -w @yenedesk/backend test              # node --test tests/*.test.js
npm -w @yenedesk/backend run lint          # eslint
npm -w @yenedesk/backend run ai:smoke-test # quick AI provider check
npm -w @yenedesk/backend run ai:eval       # run prompt fixtures under tests/fixtures/ai-prompts/
npm -w @yenedesk/backend run notes:rebuild-fts
npm -w @yenedesk/backend run telegram:set-webhook
npm -w @yenedesk/backend run telegram:delete-webhook
npm -w @yenedesk/backend run telegram:poll
npm -w @yenedesk/backend run telegram:test-message
```

## Project layout

```
backend/
├── server.js              # Express bootstrap: env loader, middleware, routes, scheduler, signals
├── database.js            # better-sqlite3 init, schema.sql, sqlite-vec, migrations
├── schema.sql             # Full DDL — CREATE TABLE IF NOT EXISTS for every table
├── routes/                # One Express router per /api/* prefix
├── lib/                   # Domain logic + shared utilities
│   ├── ai/                # Provider-neutral AI client, agent, tools, prompts
│   ├── commands/          # parser.js + executor.js for /api/commands/*
│   └── integrations/      # Telegram bot, message ingestions, AI workspace helpers
├── validators/            # zod schemas + validate() middleware
├── scripts/               # CLI helpers (Telegram webhook lifecycle, AI eval, FTS rebuild)
├── tests/                 # node --test + helpers/ + fixtures/
├── .env.example, .eslintrc.cjs, .eslintignore, .gitignore
└── package.json
```

## Key entry points

- [server.js](server.js) — Express bootstrap; loads `.env`, registers
  middleware (request-id, CORS, rate limit, security headers, compression,
  10 MB JSON), mounts `/api/auth/*` before `authMiddleware`, then per-domain
  routers; starts `createScheduler(...)` and handles `SIGINT/SIGTERM`.
- [database.js](database.js) — opens SQLite, sets pragmas, applies
  `schema.sql`, runs migrations, exports the shared `db` instance.
- [lib/auth.js](lib/auth.js) — `authMiddleware`. API key → session → dev
  bypass (non-prod only) → 503/401.
- [lib/session.js](lib/session.js) — PBKDF2-SHA512 admin password,
  HMAC-signed cookie sessions, CSRF token cookie.
- [lib/scheduler.js](lib/scheduler.js) — 60-second tick: generates next
  occurrences for recurring tasks and `finance_recurring` entries, prunes
  old `scheduler_runs`, and triggers scheduled `lib/backup.js` snapshots.
- [lib/ai/agent.js](lib/ai/agent.js) — `runAgent({ surface, conversationId, input })`,
  max 4 chat steps, dispatches tool calls into `lib/integrations/query-executor.js`
  or into `message_ingestions` rows (for capture/edit drafts).
- [lib/ai/client.js](lib/ai/client.js) — `chatComplete()` provider-agnostic
  wrapper around `fetchWithTimeout`, with retry, streaming, and one
  `ai_calls` row per call via `lib/ai/observer.js`.
- [lib/integrations/telegram-service.js](lib/integrations/telegram-service.js) —
  Webhook handler: verifies the allowed user id, normalizes the message,
  drives `runAgent`, sends previews with inline confirm/cancel buttons, and
  applies confirmed ingestions.
- [routes/commands.js](routes/commands.js) — `/api/commands/preview` and
  `/execute`. Calls `parseCommand()` then `executeParsedCommand()`.
- [routes/ai.js](routes/ai.js) — `/api/ai/ask` (SSE-capable) and
  `/api/ai/calls` (observability).
- [routes/auth.js](routes/auth.js) — `/api/auth/{session,login,logout,change-password}`.
- [routes/integrations.js](routes/integrations.js) — read-only `/status`
  and the Telegram webhook receiver.
- [routes/inbox.js](routes/inbox.js) — list pending captures, confirm,
  cancel, edit drafts.

## Configuration

Every `process.env.*` referenced in the code:

| Env var | Where used | Default |
|---|---|---|
| `NODE_ENV` | `server.js`, several libs | unset (treated as dev) |
| `HOST` | [server.js:36](server.js) | `127.0.0.1` |
| `PORT` | [server.js:37](server.js) | `3010` |
| `TRUST_PROXY` | [server.js:45-48](server.js) | unset (off) |
| `TZ` | [server.js:121](server.js), scheduler, datetime helpers | `UTC` |
| `DATABASE_PATH` | [database.js:39](database.js) | `backend/database.db` |
| `LOG_DIR` | [lib/logger.js:61](lib/logger.js) | `backend/logs/` (or `tmp/yenedesk-backend-logs` in tests) |
| `LOG_LEVEL` | [lib/logger.js:169](lib/logger.js) | `info` (silent in tests) |
| `LOG_RETENTION_DAYS` | [lib/logger.js:62-65](lib/logger.js) | `30` |
| `ADMIN_PASSWORD` | [lib/session.js:41](lib/session.js) | unset (bootstraps the admin credential row on first use) |
| `SESSION_SECRET` | [lib/session.js:37](lib/session.js) | unset (no session auth without it) |
| `SESSION_TTL_HOURS` | [lib/session.js:113](lib/session.js) | `12` |
| `API_KEY` | [lib/auth.js:5](lib/auth.js) | unset |
| `AI_PROVIDER` | [lib/ai/config.js:60-67](lib/ai/config.js) | `fireworks` |
| `AI_MODEL` | [lib/ai/config.js:84-90](lib/ai/config.js) | provider default (Fireworks: `accounts/fireworks/models/llama-v3p1-70b-instruct`) |
| `AI_BASE_URL` | [lib/ai/config.js:92-96](lib/ai/config.js) | provider default |
| `AI_API_KEY` | [lib/ai/config.js:79-82](lib/ai/config.js) | unset (provider-specific key tried first) |
| `OPENAI_API_KEY` / `FIREWORKS_API_KEY` / `TOGETHER_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` / `DEEPSEEK_API_KEY` / `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` | per-provider in `lib/ai/config.js` | unset |
| `AI_EMBED_PROVIDER` / `AI_EMBED_MODEL` / `AI_EMBED_BASE_URL` / `AI_EMBED_API_KEY` | embeddings ([lib/ai/config.js:108-144](lib/ai/config.js)) | OpenAI / `text-embedding-3-small` |
| `AI_TIMEOUT_MS` | [lib/ai/client.js:45-48](lib/ai/client.js) | `20000` |
| `AI_AUDIO_PROVIDER` / `AI_AUDIO_MODEL` / `AI_AUDIO_BASE_URL` / `AI_AUDIO_API_KEY` | audio transcription (input-normalizer) | provider default |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_ALLOWED_USER_ID` / `TELEGRAM_WEBHOOK_SECRET` | [lib/integrations/config.js:26-32](lib/integrations/config.js) | unset |
| `APP_BASE_URL` | webhook URL derivation, [lib/integrations/config.js:30](lib/integrations/config.js) | unset |
| `BACKUP_DIR` | [lib/backup.js](lib/backup.js) | `/var/lib/yenedesk/backups` (overridable) |
| `ALLOW_UNENCRYPTED_BACKUPS` | [lib/backup.js](lib/backup.js) | unset (encryption required) |
| `MAX_UPLOAD_BYTES` | input normalizer | implementation default |
| `UPLOAD_DIR` | input normalizer | implementation default |
| `RELEASE_ROOT` | [lib/readiness.js:11](lib/readiness.js) | `/opt/yenedesk/current` |
| `SHARED_ENV_PATH` | [lib/readiness.js:15](lib/readiness.js) | `/opt/yenedesk/shared/backend.env` |

A few non-secret settings (provider, model, base URL, allowed Telegram user
id, `APP_BASE_URL`) are also resolvable from the `app_settings` SQLite table
— env wins. Secrets (API keys, webhook secret, bot token) are env-only and
are never persisted to or returned from the database.

## Tests

Run with `npm -w @yenedesk/backend test` (uses Node's built-in test runner).

Coverage areas (33 files under `tests/`):

- **HTTP layer:** `routes.test.js` (single largest, exercises every router via
  `light-my-request`), `auth-routes.test.js`, `commands.test.js`.
- **Auth & session:** `auth.test.js`, `auth-routes.test.js`.
- **DB & migrations:** `database.test.js`, `migrations.test.js`.
- **AI:** `ai-adapters.test.js`, `ai-agent.test.js`, `ai-conversations.test.js`,
  `ai-eval.test.js`, `ai-observer.test.js`, `ai-pricing.test.js`,
  `ai-retry.test.js`, `ai-workspace.test.js`.
- **Notes search:** `notes-search.test.js`, `notes-embeddings.test.js`.
- **Integrations:** `telegram-api.test.js`, `telegram-service.test.js`,
  `input-normalizer.test.js`.
- **Scheduler/recurrence:** `recurrence.test.js` + scheduler paths in
  `core-modules.test.js`.
- **Pure utilities:** `dates.test.js`, `datetime.test.js`,
  `fitness-validation.test.js`, `http-client.test.js`, `logger.test.js`,
  `query-executor.test.js`, `readiness.test.js`, `sanitize.test.js`,
  `settings-store.test.js`, `sqlite-errors.test.js`.
- **Prompt fixtures:** `tests/fixtures/ai-prompts/{capture,edit,follow-up,prompt-leak,query}/*.jsonl`
  drive the `ai:eval` script and the `ai-eval.test.js` smoke test.

Not covered: real AI provider HTTP (mocked), real Telegram API (mocked), and
the rotating log file integration with pino's worker (the fallback writer is
exercised instead).

## Build / deploy

- **Docker:** [Dockerfile.backend](../Dockerfile.backend) at the repo root —
  Node 22 Alpine, `npm ci --omit=dev`, copies `backend/`, exposes 3010, runs
  `npm start`. Wired into [docker-compose.yml](../docker-compose.yml) under the
  `app`/`local` profiles with a `yenedesk-data` volume mounted at `/data`.
- **Bare-metal (DigitalOcean droplet):** runs as the `yenedesk` user under
  systemd from `/opt/yenedesk/current/backend`, reading
  `/opt/yenedesk/shared/backend.env`. See [deploy/digitalocean/](../deploy/digitalocean/)
  for the unit file, deploy/rollback scripts, watchdog, and nginx configs.

## Known gaps / dev-mode caveats

- **Auth is disabled in dev.** As described above, `authMiddleware` falls
  through to `development_bypass` when no auth is configured and
  `NODE_ENV !== 'production'`. Anyone with network access to port 3010 in dev
  can read and write every endpoint. Re-enable before any non-local
  deployment.
- **`backend/database.db` is created in-tree if `DATABASE_PATH` is unset.**
  Acceptable for dev; risk of accidental commits is mitigated by
  [backend/.gitignore](.gitignore).
- **CORS in production is `origin: false`.** The frontend must be served from
  the same origin (nginx reverse-proxy). Cross-origin browser usage in
  production will fail until the policy is reconfigured.
- **The `loadLocalEnv` reader at [server.js:11-31](server.js) is a tiny
  bespoke parser**, not `dotenv`. It handles `KEY=value` with optional
  surrounding quotes and `#` comments, nothing else.
- **No automatic admin-password rotation.** First successful login with
  `ADMIN_PASSWORD` hashes and stores the credential in `app_settings`;
  thereafter the env variable is ignored until the stored row is removed or
  the user calls `POST /api/auth/change-password`.
- **`sqlite-vec` failure is silent.** Semantic notes search degrades to FTS
  only; check logs for `sqlite-vec extension unavailable` if that surprises
  you.
- **The Telegram webhook endpoint is publicly reachable when the bot
  hostname is exposed** ([deploy/digitalocean/nginx-bot.conf](../deploy/digitalocean/nginx-bot.conf)).
  It is protected only by the `X-Telegram-Bot-Api-Secret-Token` shared secret
  and the allow-list check on `from.id` — make sure `TELEGRAM_WEBHOOK_SECRET`
  is strong.
