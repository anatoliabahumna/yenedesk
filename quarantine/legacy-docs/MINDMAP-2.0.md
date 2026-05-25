# YeneDesk - Mind Map 2.0

Repo-wide map of the current source tree. This is the v2 successor to
[MINDMAP.md](MINDMAP.md), refreshed against branch `yenedesk-latest` at commit
`7e8d3d5`.

YeneDesk is still a single-owner personal workspace with web, iOS, and Telegram
entry points backed by one Node.js + SQLite API. The current codebase adds a
more explicit iOS companion model, module visibility flags for secondary
domains, restored component READMEs, and a documented local Docker/Tailscale
deployment posture.

## Top-level system

```mermaid
graph TD
  subgraph "Clients"
    WEB["Web app<br/>Vite + React 19 PWA<br/>frontend/"]
    IOS["iOS/iPadOS app<br/>SwiftUI + SwiftData<br/>ios/YeneDeskNative/"]
    TG["Telegram bot"]
  end

  subgraph "Backend API (:3010)"
    API["backend/server.js<br/>Node 22 + Express"]
    DB[("SQLite<br/>better-sqlite3 + WAL<br/>FTS5 + optional sqlite-vec")]
    SCHED["scheduler<br/>lib/scheduler.js<br/>60-second tick"]
    AGENT["AI agent<br/>lib/ai/agent.js"]
    BACKUP["backup<br/>lib/backup.js"]
    SETTINGS["app_settings<br/>module flags + owner settings"]
  end

  subgraph "Ops dashboard (:3020)"
    OPSAPI["ops-dashboard/server/"]
    OPSUI["ops-dashboard/src/<br/>Vite + React SPA"]
    OPSSTATE[("admin-state.json<br/>owner state store")]
    GHA["GitHub Actions API"]
  end

  subgraph "Deployment surfaces"
    DOCKER["docker-compose local/app/ops profiles"]
    DO["DigitalOcean systemd + nginx + cloudflared"]
    TAILSCALE["Local Tailscale handoff<br/>HANDOFF.md"]
  end

  subgraph "AI providers"
    AI["OpenAI-compatible / Anthropic / Gemini"]
  end

  WEB -->|"same-origin /api/*<br/>cookie session + CSRF or dev bypass"| API
  IOS -->|"runtime base URL<br/>no auth headers, cookies disabled<br/>X-YeneDesk-Client marker"| API
  TG -->|"POST /api/integrations/telegram/webhook<br/>secret header + allowed user id"| API

  API --> DB
  API --> SETTINGS
  API --> SCHED
  SCHED --> DB
  API --> AGENT
  AGENT --> AI
  AGENT --> DB
  API --> BACKUP

  OPSUI -->|"/admin-api/*<br/>owner session + CSRF"| OPSAPI
  OPSAPI --> OPSSTATE
  OPSAPI -->|"health/readiness probes"| API
  OPSAPI -->|"spawn npm, git, deploy scripts"| DOCKER
  OPSAPI -->|"workflow_dispatch / status"| GHA

  GHA --> DO
  DOCKER --> API
  DOCKER --> WEB
  DOCKER --> OPSAPI
  TAILSCALE --> IOS
  TAILSCALE --> TG
```

Current high-signal facts:

- Root workspace is Node `>=22` with npm workspaces for `frontend`, `backend`,
  and `ops-dashboard` ([package.json](package.json)).
- Backend listens on `HOST`/`PORT`, default `127.0.0.1:3010`
  ([backend/server.js](backend/server.js)).
- Web dev server proxies `/api` to `http://localhost:3010`
  ([frontend/vite.config.js](frontend/vite.config.js)).
- iOS default backend URL in code is `http://100.121.127.46:3010`, not
  localhost ([ios/YeneDeskNative/App/AppConfiguration.swift](ios/YeneDeskNative/App/AppConfiguration.swift)).
- Docker local profile exposes backend `3010`, frontend `8080`, and
  ops-dashboard `3020`, with SQLite persisted in the `yenedesk-data` volume
  ([docker-compose.yml](docker-compose.yml)).
- Local handoff documents a Tailscale web URL, iPhone backend URL, Telegram bot,
  and auth-bypass caveats ([HANDOFF.md](HANDOFF.md)).

## Current source inventory

```text
repo root
|-- backend/            Express API, SQLite schema/migrations, AI agent, Telegram
|-- frontend/           Web SPA/PWA, React routes, TanStack Query data hooks
|-- ios/                SwiftUI + SwiftData native companion app
|-- ops-dashboard/      Separate owner control plane
|-- deploy/             DigitalOcean, nginx, cloudflared, systemd, rollback assets
|-- .github/workflows/  Node CI and manual production deploy workflow
|-- Dockerfile.*        Backend, frontend, ops-dashboard images
|-- docker-compose.yml  Local/app/ops profiles
|-- HANDOFF.md          Verified local Docker/Tailscale deployment notes
|-- MINDMAP.md          v1 baseline
|-- MINDMAP-2.0.md      this file
|-- v1-v2-changelog.md  documented delta from v1 to v2
```

Test files currently present:

- Backend: 31 `node --test` files under `backend/tests/`.
- Frontend: 29 Vitest/JSDOM test files under `frontend/src/`.
- Ops dashboard: 5 `node --test` files under `ops-dashboard/tests/`.
- iOS: 10 XCTest logic files under `ios/YeneDeskNativeTests/`.

## backend/ - product API

Entry: [backend/server.js](backend/server.js). It loads `backend/.env` if
present, initializes SQLite through [backend/database.js](backend/database.js),
registers `/api/auth/*` before auth middleware, then mounts 14 domain routers
plus health/readiness endpoints.

```text
backend/
|-- server.js              Express bootstrap, middleware, route table, scheduler boot
|-- database.js            better-sqlite3 init, pragmas, schema.sql, sqlite-vec load
|-- schema.sql             complete DDL for current fresh installs
|-- routes/                ai, auth, backup, commands, dashboard, export,
|                          finance, fitness, inbox, integrations, journal,
|                          meals, notes, settings, tasks
|-- lib/
|   |-- ai/                provider-neutral agent/client/tools/prompts/observer
|   |-- commands/          regex parser + SQL executor for command palette
|   |-- integrations/      Telegram service, ingestions, query executor
|   |-- module-settings.js module setting key helper for finance/fitness/meal
|   |-- scheduler.js       recurring tasks, recurring finance, backup schedule
|   |-- backup.js          SQLite snapshots and optional encrypted archives
|   |-- migrations.js      16 idempotent PRAGMA user_version migrations
|   |-- auth/session       API key, signed session cookies, CSRF, dev bypass
|   |-- logger/readiness   request ids, JSONL logs, /api/ready aggregation
|-- validators/            zod schemas for every router family
|-- scripts/               Telegram lifecycle, AI smoke/eval, notes FTS rebuild
|-- tests/                 Node test runner, fixtures, light-my-request helpers
```

### Backend route map

- `/api/auth`: `GET /session`, `POST /login`, `POST /change-password`,
  `POST /logout`.
- `/api/tasks`: list, create, update, reorder, snooze, complete, toggle,
  delete, including parent/subtask and recurrence fields.
- `/api/notes`: search, tags, journal-today, export, revisions, CRUD.
- `/api/journal`: `POST /today` legacy helper.
- `/api/finance`: budgets, summary, quick-add, recurring, import preview/commit,
  import undo, export, categories, transactions.
- `/api/fitness`: today and workout CRUD.
- `/api/meal`: recipe CRUD and meal-plan CRUD.
- `/api/dashboard`: context, weather location/search/update, summary,
  open-loops, and a redirecting `/ask` compatibility route to `/api/ai/ask`.
- `/api/commands`: preview and execute command-palette intents.
- `/api/ai`: `POST /ask` with SSE support and `GET /calls` observability.
- `/api/integrations`: config status and Telegram webhook receive/status.
- `/api/inbox`: pending/recent AI captures plus edit/confirm/cancel.
- `/api/backup`, `/api/export`, `/api/settings`: snapshots, CSV/JSON exports,
  and persisted workspace settings.
- `/api/health`, `/api/ready`: unauthenticated health and readiness.

### Backend data model

SQLite is the only product data store. Boot pragmas are `foreign_keys=ON`,
`journal_mode=WAL`, and `synchronous=NORMAL`
([backend/database.js](backend/database.js)).

Current schema groups:

- Notes: `notes`, `note_tags`, `note_revisions`, `notes_fts`,
  `notes_vec`, `notes_vec_meta`.
- Tasks: `tasks` with due dates, recurrence, sort order, parent task id,
  soft delete, and timestamps.
- Inbox/capture: `message_ingestions`.
- Finance: `finance_categories`, `finance_transactions`, `finance_budgets`,
  `finance_recurring`, `finance_import_batches`.
- Fitness: `fitness_workouts`.
- Meals: `meal_recipes`, `meal_plans`.
- Settings and operations: `app_settings`, `scheduler_runs`,
  `backup_snapshots`.
- AI: `ai_calls`, `ai_conversations`, `ai_messages`.

Migrations are now 16 versions. The v2-specific migration is
`module_enabled_settings`, which seeds:

- `modules.finance.enabled`
- `modules.fitness.enabled`
- `modules.meal.enabled`

Fresh schema inserts all three as `false`; migration 16 enables a module for
existing databases that already contain matching data.

### Backend AI and capture flow

The AI subsystem remains provider-neutral:

```text
backend/lib/ai/
|-- agent.js          max-4-step parse/answer loop
|-- client.js         provider wrapper, streaming, retries, ai_calls observer
|-- config.js         provider/model/base-url setting resolution
|-- providers/        openai-compatible, anthropic, gemini adapters
|-- prompts/          parse and answer system prompts
|-- tools/            answer, capture, edits, finance, fitness, meals,
|                     notes, query, registry, tasks
|-- tool-payloads.js  normalizes provider tool-calls into draft actions
|-- observer.js       per-call latency/tokens/cost rows
```

Capture payloads now explicitly cover note, journal, reminder, finance,
fitness, and meal intents ([backend/lib/ai/tools/capture.js](backend/lib/ai/tools/capture.js)).
`tool-payloads.js` normalizes finance as income or expense, maps workouts and
meals into workspace draft actions, and supplies fallback note titles.

Telegram and web Inbox confirmations go through
[backend/lib/integrations/message-ingestions.js](backend/lib/integrations/message-ingestions.js).
When confirmed draft actions create finance, fitness, or meal data, the matching
module flag is enabled in `app_settings` and returned to clients as
`enabledModule`/`enabledModules`.

### Backend module flags

Secondary modules are now data-backed settings:

- Backend validator accepts boolean-like values for module flags
  ([backend/routes/settings.js](backend/routes/settings.js)).
- Dashboard summary reads those flags before running finance, fitness, or meal
  aggregation queries ([backend/routes/dashboard.js](backend/routes/dashboard.js)).
- Disabled modules are omitted from parts of the dashboard summary payload
  rather than queried with zero totals.
- Confirmed AI/Telegram captures can auto-enable the matching secondary module.

Important asymmetry: the web app still exposes `/finance`, `/fitness`, and
`/meals` in its route table. The iOS app hides those modules when disabled.

## frontend/ - web app and PWA

Entry: [frontend/src/main.jsx](frontend/src/main.jsx) ->
[frontend/src/App.jsx](frontend/src/App.jsx). React 19, React Router 7,
TanStack Query 5, Tailwind 3, cmdk, TipTap, framer-motion, recharts, and
vite-plugin-pwa.

```text
frontend/
|-- vite.config.js         React, PWA, /api proxy, Vitest config
|-- public/                manifest, icons, favicon, mobile harness
|-- src/
|   |-- App.jsx            BrowserRouter, RequireAuth, lazy routes
|   |-- main.jsx           ThemeProvider + PWA registration
|   |-- components/        AuthProvider, Layout, Sidebar, CommandPalette,
|   |                      app/ brand/ command/ data/ help/ ui/
|   |-- hooks/             dashboard, finance, fitness, inbox, meals, review
|   |-- lib/               api fetch/CSRF, query keys/provider, routes, dates
|   |-- modules/           Notes, Tasks, Finance, Fitness, Meals
|   |-- pages/             Home, Inbox, Login, Review, Settings
|   |-- test/              setup, helpers, cross-page tests
```

Web routes are:

- `/` Today
- `/tasks`
- `/inbox`
- `/notes`
- `/finance`
- `/fitness`
- `/meals`
- `/review`
- `/settings`
- `/login`

Web auth uses backend session cookies and CSRF when configured. In dev bypass,
`/api/auth/session` authenticates immediately and the login page is skipped.
`apiFetch` reads the `yenedesk_csrf` cookie for non-safe methods and broadcasts
401 events to `AuthProvider`.

The dashboard data hook normalizes `/api/dashboard/summary` plus
`/api/dashboard/open-loops`, and tolerates missing finance/fitness/meal module
payloads when module flags are disabled
([frontend/src/hooks/useDashboardData.js](frontend/src/hooks/useDashboardData.js)).

There are no `import.meta.env.*` references under `frontend/src`; the app talks
to relative `/api/*` only.

## ios/YeneDeskNative - native companion

Entry: [ios/YeneDeskNative/YeneDeskNativeApp.swift](ios/YeneDeskNative/YeneDeskNativeApp.swift)
-> `RootView` -> `WorkspaceStore` -> `MainTabView`. Current build settings are
Swift 6.0, iOS deployment target 17.0, Universal iPhone/iPad, marketing version
3.0, project version 3
([ios/YeneDeskNative.xcodeproj/project.pbxproj](ios/YeneDeskNative.xcodeproj/project.pbxproj)).

```text
ios/YeneDeskNative/
|-- YeneDeskNativeApp.swift       @main, WorkspaceStore, DataChangeBus, ModulesState
|-- Info.plist                    local network usage, ATS dev exceptions, orientations
|-- App/
|   |-- AppConfiguration.swift    base URL, local HTTP policy, Tailscale handling
|   |-- WorkspaceStore.swift      boot/readiness state machine, cache attachment
|   |-- RootView.swift            loading/setup/ready switch, scene refresh
|   |-- MainTabView.swift         Today, Notes, Capture, Review, More
|   |-- ModulesState.swift        finance/fitness/meal flags from /api/settings
|   |-- DataChangeBus.swift       scoped refresh invalidation
|-- Features/
|   |-- Today/                    dashboard, ask desk, quick capture, tasks
|   |-- Desk/                     Inbox and Notes screens/view models
|   |-- Review/                   weekly review, module-aware summaries
|   |-- Track/                    MoneyLogView, FitnessLogView, MealsLogView
|   |-- More/                     Settings and optional secondary modules
|   |-- Settings/                 connection, modules, integrations, local data
|   |-- Setup/                    first-run connection setup
|-- Networking/                   APIClient, APIError, static APIEndpoints
|-- Persistence/                  SwiftData CachedResponse, OfflineCache
|-- Models/                       hand-maintained DTOs and settings/module types
|-- Utilities/                    DashboardComposer, ReviewComposer, dates, rich text
|-- SharedUI/                     design primitives and reusable SwiftUI components
|-- Security/                     LocalDevelopmentNotes.swift, intentionally empty
|-- Resources/Assets.xcassets/    app icon and brand colors
```

Current iOS behavior:

- Default backend URL is `http://100.121.127.46:3010`.
- Connection config is persisted in `UserDefaults` under `baseURL` and
  `allowLocalNetworkHTTP`.
- Local HTTP is allowed for loopback, private LAN, Tailscale IPv4, `.local`,
  and `anatolis-macbook-pro.tailb8b5c1.ts.net`.
- `APIClient` disables cookies, sends no auth header, and adds only
  `Accept: application/json`, `Content-Type` when needed, and
  `X-YeneDesk-Client: YeneDesk-Native-Local`.
- GET responses are cached in SwiftData by absolute request URL; failed GETs
  can fall back to cached snapshots and label them stale.
- Offline captures are queued in `UserDefaults` under `offlineCaptureDrafts.v3`
  and replayed after the next successful capture/refresh path.
- Finance, Movement, and Meals are hidden behind `ModulesState` until enabled
  in Settings or auto-enabled by a capture that creates matching data.
- `DataChangeBus` scopes refreshes so disabled secondary modules do not force
  dashboard/review reloads.

The native app still requires backend dev bypass or a trusted unauthenticated
local backend. Enabling product API auth without changing `APIClient` will make
the app receive 401s.

## ops-dashboard/ - owner control plane

Entry: [ops-dashboard/server/index.js](ops-dashboard/server/index.js) ->
[ops-dashboard/server/app.js](ops-dashboard/server/app.js). It is separate
from the product API, has its own owner auth, and serves `/admin-api/*` plus a
Vite-built SPA.

```text
ops-dashboard/
|-- server/
|   |-- app.js                  full /admin-api route table
|   |-- auth.js                 PBKDF2 owner password, in-memory sessions
|   |-- security.js             CSRF, same-origin, mutation confirmation gate
|   |-- state-store.js          admin-state.json state persistence
|   |-- audit.js/audit-log.js   hash-chained audit log
|   |-- actions.js              service/job definitions, npm/systemctl spawn
|   |-- workspace.js            git/backend/integration snapshot
|   |-- deployment-manager.js   preflight, deploy, rollback
|   |-- cicd-manager.js         GitHub Actions workflow dispatch
|   |-- integration-manager.js  Telegram webhook and AI provider tests
|   |-- env-config.js           backend.env read/preview/update/restore
|   |-- owner-console.js        diagnostic bundle and AI fixer apply path
|-- src/
|   |-- App.jsx, main.jsx       dashboard SPA
|   |-- lib/api.js              /admin-api wrapper, refuses /api/* paths
|   |-- components/ui/          Radix-ish owner UI primitives
|-- tests/                      auth, config, env-config, server, regressions
```

Mutations are protected twice: session/CSRF/same-origin checks first, then
`requireMutationConfirmation`. The default confirmation phrase is `YENEDESK`,
and `YENEDESK_ADMIN_ENABLE_MUTATIONS` defaults to `false`.

In Docker local mode, the ops-dashboard bind-mounts the whole repo at
`/workspace` and stores dashboard state under `./ops-dashboard/.data`.

## Deploy and CI

Current deploy paths:

- Docker local/app/ops profiles in [docker-compose.yml](docker-compose.yml).
- Backend image uses `node:22-bookworm-slim` so sqlite-vec can load glibc-linked
  native extensions ([Dockerfile.backend](Dockerfile.backend)).
- Ops-dashboard image also uses Debian bookworm slim and builds the SPA in a
  separate stage ([Dockerfile.ops-dashboard](Dockerfile.ops-dashboard)).
- Frontend image builds with Node 22 Alpine, then serves via nginx 1.27 Alpine
  ([Dockerfile.frontend](Dockerfile.frontend)).
- DigitalOcean assets live under [deploy/digitalocean/](deploy/digitalocean):
  bootstrap, deploy, rollback, verify, nginx, cloudflared, systemd, watchdog,
  sudoers, and SQLite backup helper.
- CI uses Node 22 to lint backend/frontend/ops, run backend tests, run
  frontend and ops tests, build frontend, build ops, then produce
  `release-bundle.tar.gz` on pushes to `main`
  ([.github/workflows/ci.yml](.github/workflows/ci.yml)).
- Manual production deploy resolves a ref on `main`, finds a matching
  successful CI run, downloads the release bundle, uploads it to the VPS, and
  invokes `deploy/digitalocean/deploy.sh`
  ([.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml)).

## Cross-cutting auth state

- Product API supports API key auth, signed session-cookie auth with CSRF, or
  dev bypass when auth is unconfigured outside production.
- Web can use session auth or dev bypass.
- iOS cannot currently use either bearer auth or session-cookie auth because it
  sends no auth header and disables cookies.
- Telegram webhook is not protected by product API auth; it is gated by
  `X-Telegram-Bot-Api-Secret-Token` and allowed Telegram user id.
- Ops-dashboard auth is completely independent from product API auth.

## Current caveats and inconsistencies

- `MINDMAP.md` is now a historical v1 baseline, not the current source map.
- `ios/README.md` contains stale lines: it still says the iOS default URL is
  `http://localhost:3010` and describes `NSAllowsLocalNetworking=true`; current
  code defaults to `http://100.121.127.46:3010` and `Info.plist` uses
  `NSAllowsArbitraryLoads=true` plus a Tailscale host exception.
- Web has no runtime backend URL setting; iOS does.
- Web routes still list Finance, Fitness, and Meals even when backend module
  flags are false. iOS hides them.
- There is no shared DTO/schema package, no OpenAPI spec, and no generated Swift
  client. Backend, web, and iOS shapes are hand-maintained separately.
- There is no browser end-to-end runner and no iOS UI test target. CI does not
  build the iOS project.
- There is no OAuth, SSO, or multi-user model. Product auth is single-owner
  password and/or optional bearer API key.
- There is no external telemetry pipeline. Logs and AI call records are local.
- There is no checked-in generated `dist/`.
- Ops-dashboard production systemd packaging is not present as a checked-in
  unit; the current Docker path is the explicit local ops path.
