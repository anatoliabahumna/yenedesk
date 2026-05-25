# Architecture

YeneDesk is a single-owner workspace. The backend is the source of truth. Web,
iOS, Telegram, and the ops dashboard all communicate with the backend or with
owner-only operational endpoints.

## System Map

```mermaid
graph TD
  WEB["Web app<br/>frontend/"] --> API["Backend API<br/>backend/server.js"]
  IOS["iOS app<br/>ios/YeneDeskNative/"] --> API
  TG["Telegram bot"] --> API
  API --> DB[("SQLite database")]
  API --> AI["AI providers"]
  API --> SCHED["Scheduler"]
  API --> LOGS["JSONL logs"]
  OPS["Ops dashboard<br/>ops-dashboard/"] --> API
  OPS --> REPO["Repository and deploy scripts"]
  DEPLOY["Docker / VPS deploy assets"] --> API
  DEPLOY --> WEB
  SCHED --> DB
```

## Backend

The backend is a Node.js 22 Express service. It initializes SQLite, applies the
schema and migrations, mounts `/api/*` routes, starts the scheduler, and handles
shutdown signals.

Core backend areas:

- `backend/server.js`: process bootstrap, middleware, route table, scheduler.
- `backend/database.js`: SQLite connection, pragmas, schema, migrations,
  optional `sqlite-vec` loading.
- `backend/schema.sql`: fresh-install DDL.
- `backend/routes/`: route families for auth, AI, commands, dashboard, inbox,
  tasks, notes, finance, fitness, meals, settings, backup, export, and
  integrations.
- `backend/lib/ai/`: provider adapters, agent loop, tools, prompts, retries,
  streaming, pricing, and call observer.
- `backend/lib/integrations/`: Telegram, message ingestions, input
  normalization, and workspace query execution.
- `backend/validators/`: Zod schemas for HTTP inputs.
- `backend/tests/`: Node test runner coverage for routes, data, auth, AI, and
  integrations.

The database is SQLite with WAL mode enabled. The schema covers notes, tasks,
finance, fitness, meals, module settings, inbox ingestions, scheduler runs,
backup snapshots, AI calls, AI conversations, and AI messages.

## Web App

The web app is a React 19 SPA built with Vite. It uses TanStack Query for server
state, Tailwind for styling, Radix-style primitives, and same-origin `/api/*`
requests.

Main web areas:

- `frontend/src/App.jsx`: route tree and auth gate.
- `frontend/src/components/Layout.jsx`: application shell.
- `frontend/src/components/Sidebar.jsx`: primary navigation.
- `frontend/src/components/CommandPalette.jsx`: command preview and execution.
- `frontend/src/components/DeskChatDrawer.jsx`: persistent Desk Chat UI.
- `frontend/src/hooks/`: query hooks and Desk Chat orchestration.
- `frontend/src/lib/api.js`: fetch wrapper, CSRF handling, auth error bus.
- `frontend/src/lib/deskChatClient.js`: conversation and streaming API client.
- `frontend/src/pages/`: Today/Home, Inbox, Review, Settings, Login.
- `frontend/src/modules/`: Tasks, Notes, Finance, Fitness, Meals.

The web app does not use browser-side provider keys or third-party service
credentials. Backend access is relative to the serving origin.

## iOS App

The iOS app is a SwiftUI companion with SwiftData-backed offline cache. It is
configured at runtime with a backend URL, stores a device identifier, and uses
the backend API for Today, Desk, Capture, Track, Review, Settings, and Desk Chat.

Main iOS areas:

- `YeneDeskNative/App/`: root state, configuration, tabs, module state, data
  change bus.
- `YeneDeskNative/Networking/APIClient.swift`: JSON requests, streaming Desk
  Chat, request headers, endpoint catalog, offline fallback hooks.
- `YeneDeskNative/Persistence/`: cached GET responses.
- `YeneDeskNative/Features/`: tab and feature view models.
- `YeneDeskNative/Models/Models.swift`: backend DTOs.
- `YeneDeskNativeTests/`: XCTest coverage for models, parsing, cache,
  view-model behavior, and streaming client behavior.

The native client intentionally sends no session cookie or bearer token. Use it
with the local development backend posture or add an auth implementation before
enforcing backend auth for device traffic.

## Desk Chat

Desk Chat is persisted in the backend through `ai_conversations` and
`ai_messages`. Web and iOS both send a stable device identifier. Conversation
operations are scoped by surface and device ownership.

Current capabilities:

- Create, list, rename, delete, and read conversations.
- Send `/api/ai/ask` to a selected conversation.
- Stream assistant responses with server-sent events.
- Preserve thread context for the agent.
- Keep web and iOS conversation behavior aligned through backend tests and
client tests.

## Telegram Capture

Telegram uses `/api/integrations/telegram/webhook`. The backend verifies the
webhook secret and allowed Telegram user id, normalizes text, voice, and photo
messages, runs the AI agent, stores pending draft actions, and supports
confirmation callbacks.

## Ops Dashboard

The ops dashboard is separate from the product API. It has its own owner
credential, session handling, CSRF handling, mutation confirmation gate, state
store, audit log, GitHub Actions integration, service/job runners, and deploy
controls.

It uses `/admin-api/*` and refuses product `/api/*` calls from its SPA fetch
wrapper.

## Deployment

Docker Compose supports local operation with backend, frontend, and ops
dashboard services. The frontend image serves static assets through nginx and
proxies `/api/` to the backend service.

The VPS assets under `deploy/digitalocean/` provide provisioning, release
installation, health verification, rollback, systemd units, nginx configs,
Cloudflare tunnel config, and SQLite backup helpers.
