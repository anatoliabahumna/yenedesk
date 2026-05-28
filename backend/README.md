# Backend

The backend is the product API for YeneDesk. It is a Node.js 22 Express service
backed by SQLite and used by the web app, iOS app, Telegram integration, and
ops-dashboard health probes.

## Run

```bash
npm install
npm -w @yenedesk/backend run dev
```

The server listens on `HOST`/`PORT`, defaulting to `127.0.0.1:3010`.
`DATABASE_PATH` defaults to `backend/database.db`.

## Scripts

```bash
npm -w @yenedesk/backend test
npm -w @yenedesk/backend run lint
npm -w @yenedesk/backend run ai:smoke-test
npm -w @yenedesk/backend run ai:eval
npm -w @yenedesk/backend run notes:rebuild-fts
npm -w @yenedesk/backend run telegram:set-webhook
npm -w @yenedesk/backend run telegram:delete-webhook
npm -w @yenedesk/backend run telegram:poll
npm -w @yenedesk/backend run telegram:test-message
```

## Structure

```text
backend/
  server.js       Express process bootstrap
  database.js     SQLite connection, schema, migrations, sqlite-vec loading
  schema.sql      Fresh-install schema
  routes/         HTTP route families under /api/*
  validators/     Zod request validation
  lib/ai/         Provider adapters, agent, tools, prompts, observer
  lib/integrations/
                  Telegram, input normalization, workspace query execution
  tests/          Node test runner coverage
```

## API Areas

- `/api/auth`: session, login, logout, password change.
- `/api/tasks`: task CRUD, ordering, recurrence, completion, hierarchy.
- `/api/notes`: rich notes, tags, revisions, FTS/semantic search.
- `/api/journal`: journal capture helper.
- `/api/finance`: transactions, categories, budgets, recurring entries,
  import/export.
- `/api/fitness`: workout tracking.
- `/api/meal`: recipes and meal plans.
- `/api/dashboard`: dashboard summary, context, weather settings.
- `/api/commands`: command preview and execution.
- `/api/ai`: Desk Chat, conversation history, call observability.
- `/api/inbox`: pending AI capture drafts and confirmation flow.
- `/api/integrations`: Telegram status and webhook.
- `/api/settings`: workspace and module settings.
- `/api/backup`, `/api/export`: snapshots and data exports.
- `/api/health`, `/api/ready`: health and readiness.

## Configuration

Common environment values:

- `HOST`, `PORT`, `TRUST_PROXY`, `TZ`
- `DATABASE_PATH`
- `LOG_DIR`, `LOG_LEVEL`, `LOG_RETENTION_DAYS`
- `SESSION_SECRET`, `ADMIN_PASSWORD`, `SESSION_TTL_HOURS`
- `API_KEY`
- `AI_PROVIDER`, `AI_MODEL`, `AI_BASE_URL`, `AI_API_KEY`
- provider-specific keys such as `OPENAI_API_KEY`, `GEMINI_API_KEY`,
  `ANTHROPIC_API_KEY`, `FIREWORKS_API_KEY`
- `AI_EMBED_PROVIDER`, `AI_EMBED_MODEL`, `AI_EMBED_API_KEY`
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALLOWED_USER_ID`,
  `TELEGRAM_WEBHOOK_SECRET`, `APP_BASE_URL`
- `USER_SECRETS_ENCRYPTION_KEY`, `USER_SECRETS_ENCRYPTION_KEY_ID`, and
  rotation-only `USER_SECRETS_ENCRYPTION_KEYS` for encrypted per-user BYOK
  secrets
- `BACKUP_DIR`, `ALLOW_UNENCRYPTED_BACKUPS`
- `UPLOAD_DIR`, `MAX_UPLOAD_BYTES`

When no API key, session secret, or admin password is configured outside
production, the backend allows development access. Configure auth before
exposing the API beyond a trusted local network.

## Data Store

SQLite is opened with foreign keys enabled, WAL mode, and normal synchronous
mode. The schema includes tasks, notes, note search tables, finance, fitness,
meals, message ingestions, settings, scheduler runs, backup snapshots, AI calls,
AI conversations, and AI messages.

`sqlite-vec` is loaded when available. Notes search continues with FTS when the
extension is unavailable.

## Tests

```bash
npm -w @yenedesk/backend test
```

The suite covers routes, auth, sessions, migrations, database behavior, AI
adapters, AI agent flow, conversations, prompt fixtures, Telegram, command
execution, note search, scheduler utilities, validation, and shared helpers.
