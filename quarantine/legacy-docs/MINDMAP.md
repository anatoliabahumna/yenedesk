# YeneDesk — Mind Map

Repo-wide map of what runs where, how the pieces connect, and what's intentionally
absent. Every claim here is traceable to a file path on the `yenedesk-latest`
branch (commit `21cd794`).

YeneDesk is a single-user personal workspace (tasks, notes/journal, finance,
fitness, meals) with three clients (web, iOS, Telegram) talking to one Node.js
+ SQLite backend, plus a separate ops-dashboard server that manages
deploys/config.

## Top-level system

```mermaid
graph TD
  subgraph Clients
    WEB[Web app<br/>Vite + React<br/>frontend/]
    IOS[iOS app<br/>SwiftUI + SwiftData<br/>ios/YeneDeskNative/]
    TG[Telegram bot]
  end

  subgraph "Backend (Node 22 + Express on :3010)"
    API[server.js<br/>backend/]
    SQLITE[(SQLite<br/>better-sqlite3 + WAL<br/>+ sqlite-vec + FTS5)]
    SCHED[scheduler<br/>lib/scheduler.js<br/>1-min tick]
    AGENT[AI agent<br/>lib/ai/agent.js]
    BACKUP[backup<br/>lib/backup.js]
  end

  subgraph "Ops dashboard (Node 22 + Express on :3020)"
    ADMIN[ops-dashboard/server/]
    ADMINUI[ops-dashboard/src/<br/>Vite + React SPA]
    STATE[(admin-state.json<br/>JSON file store)]
    GH[GitHub Actions API]
  end

  subgraph "AI providers"
    AI[OpenAI / Fireworks /<br/>Anthropic / Gemini /<br/>Groq / OpenRouter / etc.]
  end

  WEB -- "cookie session + CSRF<br/>/api/* (proxied to :3010)" --> API
  IOS -- "no auth headers<br/>/api/* (dev bypass)" --> API
  TG -- "POST /api/integrations/telegram/webhook<br/>X-Telegram-Bot-Api-Secret-Token" --> API

  API --> SQLITE
  API --> SCHED
  SCHED --> SQLITE
  API --> AGENT
  AGENT -- "HTTPS" --> AI
  AGENT --> SQLITE
  API --> BACKUP

  ADMINUI -- "/admin-api/*<br/>session cookie + CSRF" --> ADMIN
  ADMIN --> STATE
  ADMIN -- "HTTP probes<br/>/api/health, /api/ready" --> API
  ADMIN -- "systemctl / spawn npm" --> API
  ADMIN -- "REST API" --> GH

  GH -- "workflow_dispatch<br/>deploy-production.yml" --> API
```

Wire-level details:

- Web frontend's Vite dev server proxies `/api` to `http://localhost:3010`
  ([frontend/vite.config.js:42-49](frontend/vite.config.js)). In production, nginx
  serves the built `dist/` and proxies `/api/` to the backend
  ([deploy/digitalocean/nginx-desk-local.conf:20-27](deploy/digitalocean/nginx-desk-local.conf)).
- iOS app's base URL is read from `UserDefaults`, default
  `http://localhost:3010`. No auth headers are sent
  ([ios/YeneDeskNative/App/AppConfiguration.swift:21-25](ios/YeneDeskNative/App/AppConfiguration.swift),
  [ios/YeneDeskNative/Networking/APIClient.swift:103-114](ios/YeneDeskNative/Networking/APIClient.swift)).
- Telegram bot is routed via a separate hostname (`bot.example.com`) that only
  exposes `/api/integrations/telegram/webhook` and `/api/health`
  ([deploy/digitalocean/nginx-bot.conf](deploy/digitalocean/nginx-bot.conf)).
- Ops dashboard reaches the backend over HTTP (configured via
  `YENEDESK_BACKEND_URL`) and the host filesystem via `systemctl` and a sudoers
  allowlist ([deploy/digitalocean/yenedesk-deploy.sudoers](deploy/digitalocean/yenedesk-deploy.sudoers)).

## Component sub-trees

### backend/ — Express API + SQLite

Entry: [backend/server.js](backend/server.js) — registers `/api/auth/*` first,
then `authMiddleware`, then per-domain routers; opens SQLite and starts the
scheduler in `require.main === module` mode.

```
backend/
├── server.js           # Express bootstrap, CORS, rate limit, security headers, route table
├── database.js         # better-sqlite3 init, pragmas (WAL/foreign_keys), schema.sql, sqlite-vec load
├── schema.sql          # CREATE TABLE IF NOT EXISTS for the whole product
├── routes/             # one router per /api/* prefix (14 routers)
│   ├── auth.js         # POST /login, /change-password, /logout; GET /session
│   ├── commands.js     # POST /preview, /execute — slash-command palette
│   ├── ai.js           # POST /ask (SSE-capable); GET /calls — AI observability
│   ├── integrations.js # GET /status; GET+POST /telegram/webhook
│   ├── inbox.js        # GET, PATCH, POST /confirm, /cancel for AI captures
│   ├── tasks, notes, journal, finance, fitness, meals, dashboard,
│   │ export, backup, settings.js
├── lib/
│   ├── auth.js         # authMiddleware (API key OR session OR dev bypass)
│   ├── session.js      # PBKDF2-SHA512 cookie sessions + CSRF token cookie
│   ├── scheduler.js    # 60-second tick: materialize recurring tasks/transactions, backups
│   ├── backup.js       # sqlite snapshot + (optional) gpg-encrypted archive
│   ├── readiness.js    # /api/ready aggregator (db, sessionAuth, ai, telegram, release)
│   ├── logger.js       # pino + AsyncLocalStorage request_id; rotating JSONL files
│   ├── migrations.js   # 15 idempotent migrations keyed off PRAGMA user_version
│   ├── recurrence.js   # parseRule + nextOccurrence (RRULE-like)
│   ├── datetime.js, dates.js, html-to-text.js, sanitize.js, notes-search.js
│   ├── http-client.js, http-errors.js, sqlite-errors.js, settings-store.js
│   ├── commands/       # parser.js (regex→intent draft) + executor.js (SQL writes)
│   ├── integrations/   # Telegram bot service, message-ingestions store,
│   │                   #   ai-workspace + query-executor + input-normalizer +
│   │                   #   telegram-api + telegram-preview + telegram-service
│   └── ai/             # see below
├── validators/         # zod schemas, one file per domain, wired via validators/middleware.js
├── scripts/            # CLI: telegram:{set,delete,poll,test} webhooks, ai:smoke-test,
│                       #   ai:eval, notes:rebuild-fts
└── tests/              # node --test (33 .test.js files + fixtures/)
```

AI sub-tree ([backend/lib/ai/](backend/lib/ai)):

```
ai/
├── agent.js        # parse→answer loop (max 4 steps), drives tool calls
├── client.js       # chatComplete() with provider-agnostic retry/observer
├── config.js       # SUPPORTED_PROVIDERS, env/setting precedence, embedding config
├── providers/      # openai-compatible.js, anthropic.js, gemini.js — 5-fn shape each
├── prompts/        # answer.js + parse.js system prompts
├── tools/          # registry.js + capture, query, answer, edits, plus
│                   #   finance/fitness/meals/notes/tasks tool definitions
├── conversations.js   # ai_conversations + ai_messages thread storage
├── observer.js     # writes one row per call to ai_calls (tokens, cost, latency)
├── pricing.js      # per-model price table for cost_usd
├── embed.js        # OpenAI-compatible embeddings for notes_vec
└── retry.js        # 4xx-aware exponential backoff
```

End-to-end flow (web command palette):

1. User types in `CommandPalette` ([frontend/src/components/CommandPalette.jsx:152-184](frontend/src/components/CommandPalette.jsx)); debounced 180 ms → `POST /api/commands/preview` with `{ text }`.
2. Backend `routes/commands.js` calls `parseCommand()` in [backend/lib/commands/parser.js](backend/lib/commands/parser.js) (regex intent extraction) and returns `{intent, confidence, badges, draft, needsConfirmation, route}`.
3. User hits Enter → `POST /api/commands/execute` (with `confirmed:true` if required) → `executeParsedCommand()` in [backend/lib/commands/executor.js](backend/lib/commands/executor.js) does direct SQL inserts into `tasks`, `notes`, `finance_transactions`, `fitness_workouts`, `meal_plans`.
4. Response includes the navigation route; frontend `navigate(route)` and clears the palette.

End-to-end flow (Telegram capture):

1. Telegram POST → `/api/integrations/telegram/webhook` (route is in `SKIP_PATHS` and is gated by the `X-Telegram-Bot-Api-Secret-Token` header instead).
2. `handleTelegramUpdate` ([backend/lib/integrations/telegram-service.js:270-301](backend/lib/integrations/telegram-service.js)) verifies the sender against `TELEGRAM_ALLOWED_USER_ID`, normalizes the input, and calls `runAgent` ([backend/lib/ai/agent.js:211-342](backend/lib/ai/agent.js)).
3. Agent loops up to 4 steps, picking from tools in [backend/lib/ai/tools/registry.js](backend/lib/ai/tools/registry.js). Tool calls become a `draft_actions` array.
4. Drafts are persisted as a row in `message_ingestions` (status `pending`) and the bot sends an inline-keyboard preview (Confirm/Cancel).
5. On Confirm callback, `applyIngestion()` executes each draft against the workspace tables.

The web "ask" surface (`POST /api/ai/ask` in [backend/routes/ai.js:201-222](backend/routes/ai.js)) reuses `runAgent` with `surface='web'`; if the client sends `Accept: text/event-stream`, responses are streamed via SSE.

### frontend/ — Vite + React PWA

Entry: [frontend/src/main.jsx](frontend/src/main.jsx) → [frontend/src/App.jsx](frontend/src/App.jsx).
React 19, React Router v7, TanStack Query v5, Tailwind v3, cmdk, TipTap rich editor, framer-motion, recharts.

```
frontend/
├── index.html, vite.config.js (VitePWA), tailwind.config.js, postcss.config.js, eslint.config.js
├── public/             # PWA manifest, icons, mobile-browser-harness.html
└── src/
    ├── main.jsx        # Mounts <App/> inside <ThemeProvider/>, registers SW
    ├── App.jsx         # Router + QueryProvider + ToastProvider + AuthProvider + lazy routes
    ├── index.css       # Tailwind base + paper-graphite theme tokens
    ├── components/
    │   ├── AuthProvider.jsx       # /api/auth/session + login/logout + 401 bus
    │   ├── Layout.jsx             # Sidebar + topbar + 'g+key' shortcut router
    │   ├── Sidebar.jsx
    │   ├── CommandPalette.jsx     # cmdk-based palette, hits /api/commands/preview+execute
    │   ├── theme-provider.jsx, use-theme.js  # paper/graphite + density
    │   ├── app/        # Masthead, PageHeader, StatStrip, SectionCard, SegmentedControl, EmptyState, dialogs
    │   ├── brand/      # BrandMark
    │   ├── command/    # CommandPreview chip row
    │   ├── data/       # MetricTile, Meter, Sparkline, WeekRibbon
    │   ├── help/       # ShortcutsDialog
    │   └── ui/         # ~20 primitives (button, card, dialog, drawer, table, rich-editor, toast, ...)
    ├── hooks/          # useDashboardData, useFinanceData, useFitnessData,
    │                   #   useInboxData, useMealsData, useReviewData, useFormDialogState,
    │                   #   useDebouncedValue — all TanStack Query wrappers
    ├── lib/
    │   ├── api.js      # apiFetch (auto-CSRF), apiJson, ApiError, 401 listener bus
    │   ├── query.js    # QueryProvider with default options
    │   ├── routes.js   # appRoutes table (path, title, shortcut, icon, module)
    │   ├── dates.js, formatters.js, sanitize.js, utils.js
    ├── modules/        # Notes.jsx, Tasks.jsx, Finance.jsx, Fitness.jsx, Meals.jsx +
    │                   #   modules/components/* (dialogs, lists, charts)
    ├── pages/          # Home.jsx, Inbox.jsx, Login.jsx, Review.jsx, Settings.jsx
    │   ├── home/       # QuickActions, TodayBand
    │   └── settings/   # AiPanel, BackupPanel, CorePanel, SecurityPanel,
    │                   #   TelegramPanel, WeatherPanel, WorkspacePanel
    └── test/           # vitest setup + cross-page tests (Home, Inbox, Notes, sanitize, http)
```

Auth on the web flows through HTTP-only cookies set by the backend
(`yenedesk_session` HMAC-signed payload + `yenedesk_csrf` readable token).
`apiFetch` in [frontend/src/lib/api.js:39-64](frontend/src/lib/api.js) reads the
CSRF cookie and adds `X-CSRF-Token` on non-safe methods. A 401 anywhere fires
the unauthorized bus and the AuthProvider redirects to `/login`.

### ops-dashboard/ — Owner control plane

Entry: [ops-dashboard/server/index.js](ops-dashboard/server/index.js) → [ops-dashboard/server/app.js](ops-dashboard/server/app.js).
Express on :3020 serving `/admin-api/*` and a Vite-built SPA at `/`. Separate
auth, separate DB-less state ( JSON file under `dataDir`).

```
ops-dashboard/
├── package.json, vite.config.js, components.json, tailwind.config.js, postcss.config.js
├── scripts/
│   └── hash-password.js          # CLI: hash an owner password with PBKDF2-SHA512
├── server/
│   ├── index.js                  # process bootstrap + signal handling
│   ├── app.js                    # all /admin-api/* routes + static SPA serving
│   ├── env.js                    # loads .env into process.env at boot
│   ├── config.js                 # getConfig() + getAuthStatus()
│   ├── auth.js                   # PBKDF2 password, in-memory session map, login limiter
│   ├── security.js               # CSRF, same-origin, mutation gate, security headers
│   ├── state-store.js            # admin-state.json (jobs, deployments, backups, enrollments)
│   ├── audit.js, audit-log.js    # tamper-evident hashed audit log
│   ├── actions.js                # service/job definitions (spawn npm, systemctl)
│   ├── workspace.js              # snapshot of git/health/integration state
│   ├── deployment-manager.js     # compose detection + preflight + deploy + rollback
│   ├── cicd-manager.js           # talks to GitHub Actions
│   ├── github.js                 # GitHub REST wrapper
│   ├── integration-manager.js    # Telegram webhook test, AI provider test
│   ├── env-config.js             # read/preview/update /opt/yenedesk/shared/backend.env
│   └── owner-console.js          # overview/diagnostic/markdown/AI fixer pipeline
├── src/
│   ├── main.jsx, App.jsx, index.css
│   ├── lib/api.js                # /admin-api fetch wrapper, refuses /api/* paths
│   ├── lib/runbooks.js, lib/utils.js
│   └── components/ui/            # alert, badge, button, card, field, input, label,
│                                 #   progress, separator, skeleton, switch, table,
│                                 #   tabs, toggle-group, tooltip
└── tests/                        # node --test (auth, config, env-config, regressions, server)
```

Mutation routes are gated by `requireMutationConfirmation` which checks the
runtime confirmation phrase (default `YENEDESK`) and the
`YENEDESK_ADMIN_ENABLE_MUTATIONS` flag — see
[ops-dashboard/server/app.js:50-59](ops-dashboard/server/app.js) for the explicit
read-only/auth-only allowlist.

### ios/YeneDeskNative — SwiftUI companion

Entry: [ios/YeneDeskNative/YeneDeskNativeApp.swift](ios/YeneDeskNative/YeneDeskNativeApp.swift)
→ `RootView` → `WorkspaceStore` (boot, readiness check) → `MainTabView`.
SwiftUI + SwiftData. No external dependencies (no SPM, no CocoaPods, no
Carthage).

```
ios/
├── YeneDeskNative.xcodeproj/         # Xcode project (Swift 6.0, iOS 17.0 target, Universal)
└── YeneDeskNative/
    ├── YeneDeskNativeApp.swift       # @main, modelContainer(for: CachedResponse.self)
    ├── Info.plist                    # NSAllowsLocalNetworking=true
    ├── App/                          # AppConfiguration, RootView, MainTabView,
    │                                 #   WorkspaceStore, DataChangeBus
    ├── Features/
    │   ├── Today/                    # TodayView + ViewModel + AskDeskSheet + CaptureSheet
    │   ├── Desk/                     # InboxView, NotesView (+ ViewModels)
    │   ├── Review/                   # ReviewView + ViewModel
    │   ├── Track/                    # LogsView + LogsViewModels (finance/fitness/meals)
    │   ├── Settings/                 # SettingsView
    │   └── Setup/                    # ConnectionSetupView (base URL + allow LAN HTTP)
    ├── Networking/                   # APIClient (URLSession), APIError, APIEndpoints
    ├── Persistence/                  # CachedResponse (@Model), OfflineCache, OfflineCaptureStore
    ├── Models/                       # Models.swift — Decodable DTOs for every endpoint
    ├── Utilities/                    # DashboardComposer, DateUtilities, Formatters,
    │                                 #   RichTextCodec, Validators
    ├── SharedUI/                     # Components.swift — shared SwiftUI views
    ├── Security/                     # LocalDevelopmentNotes.swift — intentionally empty stub
    └── Resources/Assets.xcassets/    # AppIcon set (1024 + every size), brand colors
└── YeneDeskNativeTests/              # XCTest: DashboardComposer, DateUtilities, RichTextCodec, Validators
```

API client never sends auth headers; cookies are disabled at the URLSession
level ([ios/YeneDeskNative/Networking/APIClient.swift:103-114](ios/YeneDeskNative/Networking/APIClient.swift)).
The app therefore depends on the backend being in dev-bypass mode or running
without auth configured. See the cross-cutting "Auth state" section below.

### deploy/ — DigitalOcean / Docker production assets

```
deploy/
├── digitalocean/                     # Single-VPS systemd + nginx + cloudflared stack
│   ├── bootstrap-server.sh           # One-time: create users, dirs, copy unit/conf templates
│   ├── deploy.sh                     # Atomic release switch (releases/<sha> + current symlink)
│   ├── rollback.sh                   # Flip current → previous (only "previous" is supported)
│   ├── verify.sh                     # curl /api/health, /api/ready, desk, optional bot host
│   ├── sqlite-backup.js              # better-sqlite3 .backup() into a target path
│   ├── yenedesk-backend.service      # systemd unit for the Node API (user `yenedesk`)
│   ├── yenedesk-watchdog.service     # Oneshot health probe + restart
│   ├── yenedesk-watchdog.timer       # Every 1 min, persistent
│   ├── yenedesk-watchdog.sh          # The actual probes for backend / nginx / cloudflared / bot
│   ├── yenedesk-deploy.sudoers       # NOPASSWD: systemctl {restart,status} yenedesk-backend + journalctl
│   ├── nginx-desk.conf               # External (Cloudflare-tunnel) reverse proxy on :8080
│   ├── nginx-desk-local.conf         # Same, deployed alongside current symlink
│   ├── nginx-bot.conf                # Telegram bot hostname: only /api/integrations/telegram/webhook + /api/health
│   ├── cloudflared-config.yml        # Tunnel `desk.example.com` → http://localhost:8080
│   └── backend.env.example           # /opt/yenedesk/shared/backend.env template
└── docker/
    └── frontend-nginx.conf           # nginx config inside Dockerfile.frontend image
```

CI/CD ([.github/workflows/](.github/workflows)):

- `ci.yml` — lint, backend tests, frontend tests, build, then on `push` to `main`
  upload `release-bundle.tar.gz` as an artifact.
- `deploy-production.yml` — manual `workflow_dispatch`, confirms the SHA is on
  `main`, locates the matching successful CI run, downloads the bundle, SCPs to
  the VPS, then SSHs to run `deploy/digitalocean/deploy.sh`.

Docker path is parallel and self-contained: `Dockerfile.{backend,frontend,ops-dashboard}`
+ root [docker-compose.yml](docker-compose.yml) with `app`, `local`, and `ops`
profiles and a persistent named volume `yenedesk-data`.

## Cross-cutting concerns

### Auth state (read carefully)

- **Backend `/api/*` auth ([backend/lib/auth.js](backend/lib/auth.js)):**
  - `SKIP_PATHS = ['/health', '/ready', '/integrations/telegram/webhook']` always
    bypass.
  - If `API_KEY` env is set and `Authorization: Bearer <API_KEY>` matches →
    `req.auth = { type: 'api_key' }`.
  - Else if the request carries a valid signed `yenedesk_session` cookie (and a
    matching `X-CSRF-Token` for non-GET) → `req.auth = { type: 'session' }`.
  - Else if `NODE_ENV !== 'production'` **and** neither `API_KEY` nor session
    auth is configured → `req.auth = { type: 'development_bypass' }` and the
    request is allowed through. This is the path the iOS app currently relies on.
  - Else in production → 503 if nothing is configured, otherwise 401.
- **Session auth requires both** `SESSION_SECRET` and an admin password
  (`ADMIN_PASSWORD` env bootstraps a PBKDF2-SHA512 hash into `app_settings`;
  thereafter the user can change it via `POST /api/auth/change-password`).
- **Ops dashboard `/admin-api/*` auth** is fully independent of the product API
  — it has its own owner account (PBKDF2-SHA512), its own in-memory session
  map, and its own CSRF token. It refuses to proxy product API paths from the
  browser ([ops-dashboard/src/lib/api.js:21-25](ops-dashboard/src/lib/api.js)).
- **Telegram webhook** is gated by a shared secret in
  `X-Telegram-Bot-Api-Secret-Token` (compared with `safeCompare`), not by auth
  middleware ([backend/routes/integrations.js:40-50](backend/routes/integrations.js)).
- **iOS app sends no auth headers and disables cookies at the URLSession level**
  ([ios/YeneDeskNative/Networking/APIClient.swift:103-114](ios/YeneDeskNative/Networking/APIClient.swift)).
  In its current form it can only talk to a backend running in development
  bypass mode. Re-enabling auth (production deploy) will break iOS until the
  client learns to send `Authorization: Bearer <API_KEY>` or session cookies.

### Data store

- Single SQLite database file. Path resolves to `process.env.DATABASE_PATH` or
  `backend/database.db` (dev default). Production points at
  `/var/lib/yenedesk/database.db` ([deploy/digitalocean/backend.env.example:18](deploy/digitalocean/backend.env.example)).
- Pragmas at boot: `foreign_keys=ON`, `journal_mode=WAL`, `synchronous=NORMAL`
  ([backend/database.js:28-30](backend/database.js)).
- Optional extensions:
  - **sqlite-vec** for semantic notes search; loaded best-effort. If it fails,
    `notes_vec` virtual table is skipped and `isSemanticEnabled()` reports false.
  - **FTS5** for keyword notes search — required, migration 9 throws if FTS5 is
    unavailable. Triggers `notes_ai/ad/au` keep `notes_fts` in sync with
    `notes`.
- 15 versioned migrations in [backend/lib/migrations.js](backend/lib/migrations.js),
  keyed off `PRAGMA user_version`. Fresh installs jump straight to the latest
  version via `schema.sql`.
- Schema covers: `notes` + `note_tags` + `note_revisions` + `notes_fts` +
  `notes_vec` + `notes_vec_meta`; `tasks` (with recurrence_group_id);
  `finance_categories` + `finance_transactions` + `finance_budgets` +
  `finance_recurring` + `finance_import_batches`; `fitness_workouts`;
  `meal_recipes` + `meal_plans`; `app_settings` (KV store, includes
  `admin_credentials`); `ai_calls`, `ai_conversations`, `ai_messages`;
  `message_ingestions` (Telegram + web preview drafts); `scheduler_runs`;
  `backup_snapshots`.

### AI tooling ([backend/lib/ai/](backend/lib/ai))

- Provider-neutral. Supported providers in
  [backend/lib/ai/config.js:15](backend/lib/ai/config.js): `openai`, `fireworks`
  (default), `together`, `groq`, `openrouter`, `deepseek`, `ollama`, `anthropic`,
  `gemini`, `custom`. Three adapters: `openai-compatible`, `anthropic`,
  `gemini`.
- Secrets are env-only (e.g. `FIREWORKS_API_KEY`, `ANTHROPIC_API_KEY`). The
  active provider, model, and base URL can be hot-swapped via `app_settings`
  without restart.
- `chatComplete()` ([backend/lib/ai/client.js:223-337](backend/lib/ai/client.js))
  handles vision drop-when-unsupported, streaming, retries with backoff, and
  emits one row to `ai_calls` per call (tokens, cost from
  [backend/lib/ai/pricing.js](backend/lib/ai/pricing.js), duration, status,
  finish reason).
- `runAgent()` ([backend/lib/ai/agent.js:211](backend/lib/ai/agent.js)) is a
  max-4-step loop. Tools split into `parse` (capture/edits/log/search) and
  `answer` (final reply). Tool definitions live in
  [backend/lib/ai/tools/registry.js](backend/lib/ai/tools/registry.js).
- Embeddings (`text-embedding-3-small` by default) require an OpenAI-compatible
  provider; assertion enforces this in
  [backend/lib/ai/config.js:146-167](backend/lib/ai/config.js).

### Telegram integration

- Bot token, allowed user id, and webhook shared secret are env-only.
- iOS-facing `GET /api/integrations/status` exposes a `{configured, *Set}`
  shape only; it never returns secrets.
- Webhook lifecycle is managed from the host (not the API) via the CLI scripts
  in [backend/scripts/telegram-{set,delete,poll,test-message}-webhook.js](backend/scripts/)
  or the ops-dashboard's `POST /admin-api/integrations/telegram/set-webhook`.
- Preview/confirm UX is built around `message_ingestions` rows; the same store
  powers the web Inbox page ([backend/routes/inbox.js](backend/routes/inbox.js)).

### Logging

- pino + a custom rotating file stream
  ([backend/lib/logger.js:60-92](backend/lib/logger.js)) writes one JSONL file
  per day under `process.env.LOG_DIR` (default `backend/logs/` in dev). Files
  older than `LOG_RETENTION_DAYS` (default 30) are pruned at rotation.
- Each request gets a UUID `request_id` in headers and AsyncLocalStorage; all
  log lines in that request inherit it.
- Pino is loaded behind a `try/require` — if it isn't installed, a JSON-line
  fallback writer is used so tests can run without it.

### Deploy targets

- **Docker (cross-platform, dev or homelab):** `docker compose --profile local up`
  brings up backend, frontend, ops-dashboard. The `app` profile is
  backend+frontend only; `ops` runs the ops-dashboard alone bind-mounting the
  repo at `/workspace`.
- **DigitalOcean droplet + Cloudflare tunnel (production):** assets in
  [deploy/digitalocean/](deploy/digitalocean). Backend runs as the `yenedesk`
  systemd user from `/opt/yenedesk/current/backend` reading
  `/opt/yenedesk/shared/backend.env`. SQLite lives at `/var/lib/yenedesk/`. A
  watchdog timer fires every minute. Releases are SHA-named directories with a
  `current` symlink atomically swapped during `deploy.sh`.

## What's NOT here

Things that were looked for but are intentionally absent on this branch — if
you expect one of these, treat it as a deliberate design choice or a follow-up
task to flag, not a missing file.

- **No shared types package.** The Express API, the React app, and Swift
  `Models.swift` each define their own DTO shapes. There is no
  `@yenedesk/shared`, no codegen step, and no OpenAPI spec.
- **No end-to-end test runner.** Backend uses `node --test`; frontend uses
  Vitest + Testing Library on JSDOM; ops-dashboard uses `node --test`; iOS uses
  XCTest. There is no Playwright/Cypress/Detox and no cross-runtime CI job.
- **No frontend env file.** No `frontend/.env*` and zero `import.meta.env.*`
  references in `frontend/src/`. The web app talks to `/api/*` on its own
  origin; the dev proxy is hard-coded in
  [frontend/vite.config.js:42-49](frontend/vite.config.js).
- **No OAuth / SSO / multi-user model.** Auth is a single-owner password (web
  + ops-dashboard, each with their own credential) plus an optional bearer
  API key. There are no user rows in the schema.
- **No analytics / telemetry pipeline.** Logs are local JSONL files; the only
  outbound network calls from the backend are to the AI provider and the
  Telegram API.
- **No CocoaPods, no SwiftPM, no Carthage** in the iOS project — only system
  frameworks (Foundation, SwiftUI, SwiftData, Combine).
- **No docs/, plans/, reviews/, or generated `dist/` checked in.** The commit
  message of the tip explicitly says "Strip docs, plans, reviews, and build
  artifacts for clean source branch". Treat the absence of any legacy README
  as intentional — work from the current source, not from history.
- **No `backend/.env`** — only `.env.example`. The local `loadLocalEnv()` in
  [backend/server.js:11-31](backend/server.js) reads it if present.
- **No frontend service-worker tests** — the PWA registration in `main.jsx` is
  wrapped in a try/catch and not exercised by any test file.
- **No iOS UI tests** — only the four logic-layer XCTest files under
  `ios/YeneDeskNativeTests/`.

## Inconsistencies and dev-mode caveats to flag

- **iOS deployment target is 17.0**, not "iOS 26+" — see
  [ios/YeneDeskNative.xcodeproj/project.pbxproj:294,353,424,444](ios/YeneDeskNative.xcodeproj/project.pbxproj).
  Swift 6.0, Universal (iPhone + iPad).
- **`NSAllowsLocalNetworking=true`** is set in
  [ios/YeneDeskNative/Info.plist:46-50](ios/YeneDeskNative/Info.plist). Fine for
  local dev; a production iOS release would either need ATS exceptions removed
  or a real HTTPS backend.
- **`Security/LocalDevelopmentNotes.swift` is literally empty** (one comment).
  It exists to make the absence of credential storage explicit.
- **`compose.yml` ops-dashboard service bind-mounts `.:/workspace`** — i.e.
  the whole repo. That's how the deployment-manager can run `git`/`npm`
  against the source tree, but it does mean the container has full read/write
  on the host repo.
