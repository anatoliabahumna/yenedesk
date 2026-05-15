# YeneDesk Technical Review

## Audit Scope

I read the repository as a monorepo, not as a single app:

- Root manifests and workspace layout: `package.json:6-24`, `backend/package.json:20-35`, `frontend/package.json:13-49`, `ops-dashboard/package.json:16-47`, `ios/Packages/YeneDeskKit/Package.swift:4-24`.
- Main entry points: `backend/server.js:1-124`, `frontend/src/main.jsx:1-22`, `frontend/src/App.jsx:1-60`, `ops-dashboard/server/index.js:1-14`, `ops-dashboard/server/app.js:73-720`, `ios/YeneDeskNative/YeneDeskNativeApp.swift:4-17`.
- Core backend modules: notes, tasks, dashboard, integrations, inbox, finance, meals, fitness, backup, scheduler, AI adapters, query executor, validators, auth/session, migrations, schema.
- Frontend modules: home dashboard, tasks, notes, finance, inbox, review, settings, API/query helpers, rich editor, data hooks.
- Ops dashboard server/UI, tests, audit chain, config editor, deployment manager, mutation guards.
- iOS native app, Swift package, Codable models, API client, workspace store, Today view model, iOS tests/docs.
- CI/deploy/Docker/docs: `.github/workflows/ci.yml`, `.github/workflows/deploy-production.yml`, Dockerfiles, `docker-compose.yml`, root README, ops README, DigitalOcean deployment assets.

Validation run:

- `npm test` ran backend and frontend successfully: backend reported 169 passing tests; frontend reported 21 passing tests.
- The root `npm test` then failed inside the sandbox because ops tests bind `127.0.0.1`; rerunning `npm -w @yenedesk/ops-dashboard test` with localhost permission passed all 13 ops tests.
- I did not run iOS/Xcode tests. The repo itself says full iOS validation requires Xcode (`ios/README.md:30-38`).
- I did not verify live dependency advisories. `npm audit --workspaces --omit=dev` could not run in the sandbox, and the escalated network run was rejected because it would send the private dependency graph to npm.

## 1. What The Project Does

YeneDesk is a private, single-user personal command center. The backend is an Express API over SQLite that stores notes, journals, tasks, finance data, workouts, meals, settings, backups, and Telegram AI capture state. The web app is a Vite/React dashboard for daily use. The iOS app is a local-development SwiftUI companion that talks to the same backend and caches GET snapshots. Telegram messages enter through a webhook, are parsed by a provider-neutral AI layer, become pending ingestions, and are confirmed into the domain tables. A separate ops dashboard controls deployment, integration setup, config editing, jobs, audit, and recovery. That matches the README intent at `README.md:3-17`, `README.md:46-60`, and `ios/README.md:3-16`.

## 2. Architecture Assessment

### Major Components

| Component | What it is | Assessment |
|---|---|---|
| `backend/` | Express 4 API, SQLite, scheduler, AI/Telegram integration | This is the real product core. Most business rules live here. Route modules are recognizable, but data contracts and summary logic are duplicated elsewhere. |
| `frontend/` | Vite + React 19 SPA | Good tooling choice, but state/data loading is inconsistent. The dashboard still hand-assembles data that the backend now provides in `/api/dashboard/summary`. |
| `ops-dashboard/` | Separate Express/Vite admin control plane | Separation is conceptually right for a dangerous control surface. Implementation undercuts that by making mutation protection route-by-route and inconsistent. |
| `ios/YeneDeskNative/` | SwiftUI local command center | Product direction is clear. It is not production-ready because it has no auth path and hand-maintains every API/model contract. |
| `shared/schemas/` | Claimed shared Zod package | Dead architecture. It is declared as a dependency but not imported by backend or frontend code. |
| `deploy/` + workflows | DigitalOcean VPS, nginx, systemd, release bundle deploy | Deployment design is pragmatic for a single VPS. Dockerfiles are currently wrong for npm workspaces. |

### Data Flow

The main runtime flow is clean on paper:

```text
Browser / iOS
  -> REST API in backend/server.js
  -> SQLite tables from backend/schema.sql and migrations

Telegram webhook
  -> backend/routes/integrations.js
  -> Telegram service + AI parser
  -> message_ingestions pending preview
  -> inbox confirm/cancel
  -> domain tables

Ops dashboard
  -> /admin-api/*
  -> env/config/deploy/audit managers
  -> filesystem, git, GitHub Actions, Telegram/API providers
```

The coupling problems are not theoretical; they are visible in the code:

- API contracts are hand-written in at least four places: backend validators, frontend fetch code, iOS Codable models, and the unused shared package. `@yenedesk/schemas` is declared by backend and frontend (`backend/package.json:20-29`, `frontend/package.json:13-35`), but `rg "@yenedesk/schemas"` finds only manifests/docs, not source imports. The shared schema itself stops at notes/tasks/finance/budget capture actions (`shared/schemas/index.js:51-70`) and does not represent the workout/meal AI actions that the backend supports.
- The iOS app duplicates endpoints in `ios/YeneDeskNative/Networking/APIClient.swift:14-80` while the separate Swift package also defines endpoints in `ios/Packages/YeneDeskKit/Sources/YeneDeskAPI/Endpoints.swift:14-77`. The app does not import `YeneDeskKit`; the only imports are tests and package internals. That package is a parallel prototype, not a shared foundation.
- The web dashboard ignores the backend summary endpoint and performs eight separate calls (`frontend/src/hooks/useDashboardData.js:126-157`), then recomputes dashboard signals locally (`frontend/src/hooks/useDashboardData.js:193-249`). The iOS Today view uses the backend summary endpoint directly (`ios/YeneDeskNative/Features/Today/TodayViewModel.swift:43-59`). Two clients are therefore exercising different product APIs for the same screen.
- The ops dashboard safety model is not centralized. Some routes use `requireMutationConfirmation` (`ops-dashboard/server/app.js:532-548`, `ops-dashboard/server/app.js:592-603`), while other mutating routes do not (`ops-dashboard/server/app.js:271-298`, `ops-dashboard/server/app.js:325-334`, `ops-dashboard/server/app.js:488-500`). That contradicts the README promise that production mutations require `YENEDESK_ADMIN_ENABLE_MUTATIONS=true` and a confirmation phrase (`README.md:46-47`, `ops-dashboard/README.md:42-50`).
- Settings and scheduler are coupled by UI copy, not by code. The Settings screen says "The scheduler reads this preference for future automatic backups" (`frontend/src/pages/Settings.jsx:655-667`), but `backup.schedule` appears only in settings/frontend code and not in `backend/lib/scheduler.js`, whose tick only materializes tasks and recurring transactions (`backend/lib/scheduler.js:221-225`).

What is clean:

- Backend routing is split by domain (`backend/server.js:63-74`), and validation middleware consistently replaces `req.body/query/params` after Zod parsing (`backend/validators/middleware.js:3-30`).
- SQLite is a defensible choice for a private single-user workspace. The schema is broad but understandable, and migrations add FTS triggers and unique constraints rather than leaving everything to route code.
- The ops dashboard correctly has its own process, auth, state directory, audit chain, and `/admin-api/*` namespace (`ops-dashboard/README.md:1-3`).
- Tests are materially better than a typical side project. The backend covers auth, dates, recurrence, migrations, query executor, Telegram ingestion, validation, readiness, and logger behavior.

What is tangled:

- The domain model has no single source of truth.
- "Summary" data exists in backend, web client, iOS client, and AI query paths with different filters.
- The ops dashboard is simultaneously a safe control plane and an authenticated remote file editor. That can work, but only with default-deny mutation policy. The current route-by-route policy is not defensible.
- The app supports soft deletes for some domains, hard deletes for others, and no uniform rule for what downstream queries must exclude.

## 3. Code Quality

### Strengths

- Prepared statements are used for the main SQL paths; dynamic SQL is mostly built from allowlisted fields, for example task patching at `backend/routes/tasks.js:294-331`.
- Input validation is not an afterthought. Backend route validators exist for all major domains, and frontend/iOS have their own client-side validation.
- The recurrence engine has real tests for DST, month-end clamping, leap days, and timezone boundaries. That is serious work.
- Logging has request IDs and retention tests. `backend/server.js:43-46` installs request ID middleware before route handling.
- The ops dashboard uses PBKDF2 password hashing (`ops-dashboard/server/auth.js`) and a hash-chained audit store with regression tests (`ops-dashboard/tests/regressions.test.js:82-101`).

### Problems

Dead architecture:

```text
shared/schemas/
```

`shared/schemas` is presented as shared contract glue, but it is unused by both backend and frontend. The docs claim "One source of truth; no drift possible" (`CORE_MODULES_PLAN.md:213`), while the code proves drift is already happening.

Oversized files:

- `ops-dashboard/server/app.js` is a large route registry with auth, owner flows, config editing, deployment, CI, integrations, support bundle, and error handling in one module.
- `backend/lib/integrations/fireworks.js` mixes tool schemas, prompt text, parser compatibility, tool normalization, prompt-leak detection, and workspace answer behavior.
- `frontend/src/pages/Settings.jsx`, `frontend/src/pages/Home.jsx`, and `frontend/src/modules/Finance.jsx` are page-scale components with data loading, mutation logic, UI state, and rendering in one place.

Null handling is sloppy:

- Settings allow nullable values (`backend/routes/settings.js:20-26`) but convert `null` to `''` before saving (`backend/routes/settings.js:57-68`). A setting that is conceptually unset becomes an empty string and comes back as a string, not null.
- Meal patch routes use `COALESCE`, so explicit `null` cannot clear optional values (`backend/routes/meals.js:37-57`, `backend/routes/meals.js:116-120`). The iOS docs claim task and meal-plan editing can clear optional relationships by sending explicit null (`ios/README.md:15-16`); the meal backend does not honor that.

Deletion semantics are inconsistent:

- Notes, tasks, finance transactions, and recipes soft-delete.
- Meal plans hard-delete (`backend/routes/meals.js:129-137`).
- Fitness workouts hard-delete (`backend/routes/fitness.js:106-115`).

That inconsistency is already causing read-path bugs in dashboard/AI finance queries.

Error handling is mixed:

- The backend has a central error handler (`backend/server.js:87`), but route files still manually handle many cases.
- External fetches have no timeout or abort signal in both weather/quote calls (`backend/routes/dashboard.js:102-111`) and AI provider calls (`backend/lib/ai/client.js:65-69`). A stuck provider can hang a request until the platform/network layer gives up.
- The AI parser reads only the first tool call (`backend/lib/integrations/fireworks.js:497-507`). If the model returns multiple structured actions outside the `capture_items` wrapper, extra actions are silently discarded.

Client code quality:

- The frontend API helper is decent (`frontend/src/lib/api.js:30-85`), but pages often bypass higher-level data hooks and reimplement fetch flows.
- The Notes page fetches all notes and searches client-side (`frontend/src/modules/Notes.jsx:66-110`) despite the backend having an FTS search endpoint.
- The Finance page uses `window.prompt` for budget editing. That is a prototype interaction in an otherwise production-shaped UI.

## 4. Domain Logic / Core Algorithms

### Notes

The notes subsystem is one of the better parts. It has soft delete filtering in `selectNote` (`backend/routes/notes.js:56-64`), revision snapshots (`backend/routes/notes.js:78-93`), journal idempotency/restoration (`backend/routes/notes.js:155-171`), and FTS5 trigger tests. The weak spot is that the web UI does not use backend FTS for normal search (`frontend/src/modules/Notes.jsx:96-110`), so scalability stops at "small personal notebook".

### Tasks And Recurrence

The recurrence engine is more mature than the surrounding task API. Rule parsing and next occurrence handling are tested deeply. The route-level inference is heuristic (`backend/routes/tasks.js:49-79`) but acceptable for a personal capture product.

Concrete task bugs:

- `todayString()` uses UTC (`backend/routes/tasks.js:19-20`) while date parsing uses `process.env.TZ` (`backend/routes/tasks.js:23-30`). A user in `Europe/Warsaw` can see "today/upcoming" shift around local midnight.
- `parent_task_id` can be patched directly without checking for self-parenting or cycles (`backend/routes/tasks.js:290-331`). The database has a foreign key, but foreign keys do not prevent cycles.
- Reorder validation only protects the `today` view (`backend/routes/tasks.js:248-260`). The back-compat `/reorder` endpoint updates any submitted IDs with no view scoping (`backend/routes/tasks.js:267-274`).
- Scheduler transaction metadata uses a global `generated` counter when writing each recurring row's `last_generated_at` (`backend/lib/scheduler.js:170-197`). After one row generates, later rows can be marked as generated even if they only advanced/skipped.

### Finance

The finance routes have the biggest correctness gaps.

Soft delete is handled correctly in the canonical transaction list (`backend/routes/finance.js:151-176`) and monthly summary (`backend/routes/finance.js:186-221`). It is not handled in dashboard weekly spend (`backend/routes/dashboard.js:287-295`) or AI query finance aggregation (`backend/lib/integrations/query-executor.js:188-200`). Deleted transactions will still influence user-facing dashboard/Telegram answers.

CSV import has two real bugs:

- `normalizeAmount()` strips parentheses before checking for parentheses, so `(45.00)` returns positive `45`, not negative `-45` (`backend/routes/finance.js:132-137`).
- Import commit joins `req.body.file_id` into a path (`backend/routes/finance.js:409-414`), but the validator accepts any non-empty string (`backend/validators/finance.js:126-138`). Because `.csv` is appended, this is an arbitrary `.csv` file read/delete primitive if an attacker can guess or place a path.

### AI / Telegram Capture

The structured capture idea is sound: tool schemas define possible actions, Telegram messages create pending ingestions, and user confirmation applies actions. The tests cover message flows well.

The implementation is still brittle:

- Provider defaults and model names are hard-coded in config; they will age.
- Tool parsing is centralized but not generated from backend route schemas.
- Multiple tool calls are ignored unless the model wraps everything in `capture_items` (`backend/lib/integrations/fireworks.js:497-507`).
- Query execution can see deleted finance transactions (`backend/lib/integrations/query-executor.js:188-200`).
- Prompt-leak detection is regex-based. That is useful as a guardrail, not a correctness boundary.

### Backups

The backup design is stronger than the average local app: it excludes internal SQLite/FTS tables, uses PBKDF2 and AES-GCM, and snapshots before restore. The gap is not encryption; it is product integration. The UI exposes backup scheduling (`frontend/src/pages/Settings.jsx:655-667`), but no scheduler consumes it.

### Meals / Fitness

These modules are CRUD-level and less mature. Meals cannot clear optional fields because of `COALESCE` patching (`backend/routes/meals.js:37-57`, `backend/routes/meals.js:116-120`). Meal plans and workouts hard-delete, unlike most other modules. There is no meaningful domain logic beyond storing rows and summarizing counts.

## 5. API / Interface Design

The backend API is simple REST and generally shaped well for this product. It is stateless enough for API-key use and browser sessions. The route namespace is clean (`backend/server.js:63-74`).

The weak points:

- Auth modes do not line up across clients. Backend supports bearer API key, signed cookie sessions, and non-production bypass (`backend/lib/auth.js:18-41`). The iOS client explicitly sends neither cookies nor API-key headers (`ios/YeneDeskNative/Networking/APIClient.swift:195-203`), and the iOS README says there is no app auth flow (`ios/README.md:3-6`). That is fine for localhost only; it blocks safe production use.
- Browser session auth stores a plaintext admin password in `ADMIN_PASSWORD` and compares against it (`backend/lib/session.js:34-45`, `backend/routes/auth.js:52-57`). The ops dashboard hashes passwords; the product backend should use the same posture.
- REST responses are not versioned. With a web app, iOS app, Telegram logic, and ops dashboard all consuming backend shape, versionless hand-maintained JSON is already producing drift.
- Validation exists server-side, but client contracts are manually duplicated. There is no OpenAPI spec, generated client, or shared TypeScript/Swift model generation.
- Some endpoints return broad arrays without pagination. Notes list can return the entire note set (`backend/routes/notes.js:189-218`), and the web Notes page depends on that (`frontend/src/modules/Notes.jsx:66-110`).
- External public-ish endpoints deserve method precision. The Telegram webhook path is skipped by auth (`backend/lib/auth.js:7-16`) and then protected only by Telegram's secret header in the integration route. That can be okay, but the skip should be method-scoped and exhaustively tested.

## 6. Frontend / UI

The frontend has the right baseline stack: React, Vite, TanStack Query, Radix primitives, Tiptap, and targeted tests. It is functional, not architecturally clean.

Problems:

- The web dashboard is not using the backend dashboard summary. It makes eight calls and recomputes signals (`frontend/src/hooks/useDashboardData.js:126-157`, `frontend/src/hooks/useDashboardData.js:193-249`). The iOS app uses the intended summary endpoint (`ios/YeneDeskNative/Features/Today/TodayViewModel.swift:43-59`). Pick one API contract.
- Search UX for notes is client-side over a full list (`frontend/src/modules/Notes.jsx:96-110`). That wastes the FTS work in backend and will degrade as notes grow.
- State management is split between TanStack Query in some modules and local `useState/useEffect` orchestration in others. That makes cache invalidation and error handling inconsistent.
- Settings exposes product features that do not exist, especially backup scheduling (`frontend/src/pages/Settings.jsx:655-667`).
- The PWA service worker is enabled (`frontend/vite.config.js:15-35`). That is fine, but any private local workspace with session/cached data needs intentional cache QA. The app currently relies on Workbox defaults with an API denylist (`frontend/vite.config.js:18-21`).
- The iOS UI is better aligned with the current backend summary contract than the web UI, but it cannot authenticate and it duplicates models/endpoints.

## 7. Dependencies

### Current Dependency Surface

| Area | Current choices | Assessment |
|---|---|---|
| Runtime | Node `>=22` (`package.json:23-24`) | Reasonable. Modern `fetch`, test runner, and ESM/CJS coexistence are enough for this codebase. |
| Backend | Express 4, better-sqlite3, Zod, pino, sanitize-html, express-rate-limit | Reasonable, boring, maintainable. Express 4 is stable but not the issue; contract drift and route design are. |
| Frontend | React 19, Vite 7, TanStack Query 5, Radix, Tiptap, Recharts, Framer Motion | Mostly reasonable. Tiptap is heavy but justified by rich notes. Framer Motion is optional weight. |
| Ops dashboard | Express 4 + React/Vite + Radix-ish UI | Reasonable, but it should share security primitives with backend or have a stricter default-deny wrapper. |
| iOS | SwiftUI + SwiftData cache, iOS 17+ | Reasonable for a native companion. The unused package modularization is the problem. |
| CSV | Hand-rolled parser in `backend/routes/finance.js` | Bad choice. CSV has enough edge cases that a small library is better. |
| Shared schema | Local `@yenedesk/schemas` package | Bad as implemented. It adds dependency/build complexity without enforcing anything. |

Security/outdated status:

- I did not get a live advisory result. Treat the current dependency risk as unknown until `npm audit --workspaces --omit=dev` is run in a permitted environment.
- Docker images are pinned only by tags (`node:22-alpine`, `nginx:1.27-alpine`) at `Dockerfile.backend:1` and `Dockerfile.frontend:10`. That is acceptable for development, not for a production supply-chain story.
- Express 4 is not inherently a problem here. Migrating to Express 5 is lower priority than fixing auth, contract generation, Docker, and finance bugs.

## 8. Testing, CI, Observability

### Testing

What exists:

- Backend node:test suite is broad: auth, date/time, recurrence, migrations, FTS, query executor, Telegram ingestion, readiness, settings-store, errors.
- Frontend Vitest suite covers routing, layout, command palette, settings safety, finance data hook, tasks optimistic behavior, date/formatter helpers.
- Ops dashboard tests cover auth hashing, config parsing, mutation confirmation for at least one route, audit tamper detection, path escape prevention, and API server basics.
- iOS has tests for dashboard composition, date utilities, rich text codec, validators, plus package tests.

Minimum missing tests:

- Docker build test for `Dockerfile.backend` and `Dockerfile.frontend`. These Dockerfiles are likely broken today because workspace file dependencies are not copied.
- Contract tests that compare backend responses to frontend/iOS models.
- Tests proving deleted finance transactions are excluded from dashboard summary and AI query paths.
- Tests for finance CSV import path confinement and parenthesized amount parsing.
- Ops dashboard tests for every mutating route requiring `enableMutations` and confirmation, not just `/admin-api/ci/deploy`.
- iOS CI build/test. Current GitHub Actions runs backend/frontend/ops only (`.github/workflows/ci.yml:16-64`).

CI:

- CI runs backend tests, frontend tests, ops tests, frontend build, and ops build (`.github/workflows/ci.yml:31-64`).
- Deployment is manual, resolves a SHA, requires it to be reachable from main, downloads a matching successful CI artifact, and deploys over SSH (`.github/workflows/deploy-production.yml:41-85`, `.github/workflows/deploy-production.yml:118-144`). That is a solid small-team deployment pattern.
- CI does not build Docker images despite documenting Docker Compose usage (`README.md:62-76`).
- CI does not exercise the iOS project.

Observability:

- Backend request IDs and log retention are good.
- Ops hash-chained audit is good.
- There is no metrics endpoint, tracing, job dashboard for backend scheduler runs beyond DB rows, or alerting path.
- External dependency failures are handled as fallbacks in some dashboard contexts, but without timeouts and without provider-level health counters.

## 9. Top 5 Concrete Issues

### 1. Ops Dashboard Mutation Safety Is Inconsistent And Leaks The Confirmation Phrase

Impact: high. This is the most dangerous surface in the repo.

Evidence:

- Public unauthenticated auth status returns `publicConfig(config)` (`ops-dashboard/server/app.js:105-107`).
- `publicConfig` includes `actionConfirmation` (`ops-dashboard/server/app.js:48-55`).
- The README promises production mutations are disabled unless `YENEDESK_ADMIN_ENABLE_MUTATIONS=true` and confirmation matches (`README.md:46-47`, `ops-dashboard/README.md:42-50`).
- Some mutation routes are guarded (`ops-dashboard/server/app.js:532-548`, `ops-dashboard/server/app.js:592-603`), but config editing, owner AI fixer apply, and owner Telegram webhook mutation are not guarded by `requireMutationConfirmation` (`ops-dashboard/server/app.js:271-298`, `ops-dashboard/server/app.js:325-334`, `ops-dashboard/server/app.js:488-500`).

Suggested fix:

- Never return `actionConfirmation` from any API. The UI does not need to learn the phrase from the server.
- Make mutation protection default-deny. Wrap mutating route registration so route authors must explicitly choose `readOnly`, `csrfOnly`, or `dangerousMutation`.
- Apply `requireMutations(config)` to every filesystem/config/deploy/webhook/code-change route that changes state.
- Add an ops test that enumerates all `POST/PUT/PATCH/DELETE /admin-api/*` routes and proves dangerous routes fail when mutations are disabled.

### 2. Backend And Frontend Dockerfiles Are Broken For npm Workspaces

Impact: high for deployment/dev reliability.

Evidence:

- Backend depends on `@yenedesk/schemas` via `file:../shared/schemas` (`backend/package.json:20-22`).
- Frontend depends on the same package (`frontend/package.json:13-15`).
- `Dockerfile.backend` copies only `backend/package*.json` before `npm ci` (`Dockerfile.backend:3-5`) and never copies `shared/schemas`.
- `Dockerfile.frontend` does the same for frontend (`Dockerfile.frontend:3-8`).

Suggested fix:

- Build from the repo root in Docker.
- Copy `package.json`, `package-lock.json`, workspace package manifests, and `shared/schemas` before `npm ci`.
- Use workspace install commands, for example `npm ci --workspace @yenedesk/backend --include-workspace-root=false` where appropriate, or remove `@yenedesk/schemas` until it is actually used.
- Add CI `docker build -f Dockerfile.backend .` and `docker build -f Dockerfile.frontend .`.

### 3. Deleted Finance Transactions Leak Into Dashboard And AI Query Results

Impact: high for user trust. Deleted money data showing up in summaries is a correctness failure.

Evidence:

- Canonical transaction list filters `t.deleted_at IS NULL` (`backend/routes/finance.js:151-176`).
- Monthly finance summary filters deleted transactions (`backend/routes/finance.js:186-221`).
- Dashboard weekly spend does not filter deleted transactions (`backend/routes/dashboard.js:287-295`).
- AI/Telegram finance query aggregation does not filter deleted transactions (`backend/lib/integrations/query-executor.js:188-200`).

Suggested fix:

- Add `t.deleted_at IS NULL` to every finance query unless explicitly requesting trash.
- Centralize finance read queries in one module instead of rewriting aggregation SQL in dashboard, finance routes, and query executor.
- Add tests for deleted income/expense not appearing in `/api/dashboard/summary` and `queryFinance()`.

### 4. Finance CSV Import Has A Path Traversal Read/Delete Bug And Incorrect Debit Parsing

Impact: high for a private app because finance import touches local files and money records.

Evidence:

- `file_id` validation accepts any non-empty string (`backend/validators/finance.js:126-138`).
- Import commit builds a path from that string and reads it (`backend/routes/finance.js:409-414`), then deletes it (`backend/routes/finance.js:458-459`).
- `normalizeAmount()` strips parentheses before checking for parentheses, so `(45.00)` is parsed as positive (`backend/routes/finance.js:132-137`).

Suggested fix:

- Validate `file_id` as a UUID: `z.string().uuid()`.
- Resolve the file path and assert it starts with `path.resolve(UPLOAD_DIR) + path.sep`.
- Parse parenthesized values before stripping parentheses.
- Replace the hand-rolled parser with `csv-parse` or a comparable maintained CSV parser.
- Add tests for `../../some.csv`, `(45.00)`, quoted commas, CRLF, empty rows, and large input rejection.

### 5. API Contracts Are Duplicated While The "Shared" Schema Is Unused

Impact: medium-high now, high as soon as iOS/web evolve independently.

Evidence:

- Backend/frontend declare `@yenedesk/schemas` (`backend/package.json:20-22`, `frontend/package.json:13-15`).
- Source search finds no code imports of `@yenedesk/schemas`; only manifests/docs reference it.
- The shared schema omits workout/meal capture actions that backend AI supports (`shared/schemas/index.js:51-70` versus backend Fireworks tests/actions).
- iOS duplicates endpoint and model definitions in app code (`ios/YeneDeskNative/Networking/APIClient.swift:14-80`, `ios/YeneDeskNative/Models/Models.swift:60-214`) while a Swift package defines another endpoint layer (`ios/Packages/YeneDeskKit/Sources/YeneDeskAPI/Endpoints.swift:14-77`).

Suggested fix:

- Pick one contract strategy:
  - Generate OpenAPI from backend route schemas and generate TypeScript/Swift clients.
  - Or make `@yenedesk/schemas` the real source of truth and import it from backend/frontend tests/runtime.
- Delete unused schema/package code if it is not used in the next refactor. Phantom architecture is worse than no architecture.
- Add a CI job that fails when generated clients are out of date.

## 10. Tech Stack Evaluation

### Current Stack

| Major piece | Current stack | Is it reasonable? | Cost |
|---|---|---|---|
| Language/runtime | Node.js 22 for backend/ops, JavaScript frontend, Swift/iOS | Node 22 is a good fit for a small private API with built-in fetch/test runner. SwiftUI is the right native choice. Plain JS is costing type safety across API contracts. | Low runtime complexity, medium maintenance cost from untyped JSON drift. |
| Backend framework | Express 4 | Reasonable. Express is not the bottleneck. The app needs stricter route organization and contract generation, not a fashionable framework swap. | Minimal ecosystem risk; route sprawl grows quickly without conventions. |
| API layer | REST + hand-written Zod validators + hand-written clients | Reasonable for v1, bad for web+iOS+Telegram+ops long term. Contract duplication is already producing bugs. | Medium-high maintenance cost. Every endpoint change is a manual multi-client migration. |
| Database/storage | SQLite via `better-sqlite3` | Correct for a single-user personal workspace and single VPS. WAL SQLite is simpler than Postgres here. | Low ops cost; requires discipline around migrations, backups, and query reuse. |
| Scheduler | In-process `setInterval` | Acceptable for low-stakes recurrence materialization. Not acceptable as the only mechanism for backups or important jobs. | Simple, but missed ticks and deploy restarts need reconciliation logic. |
| AI provider layer | Provider-neutral adapters around OpenAI-style tools | Directionally good. It isolates provider differences and tests request shapes. Tool contracts are still disconnected from domain schemas. | Medium complexity; model/provider drift and prompt fragility need fixtures/evals. |
| Frontend framework | React 19 + Vite 7 + TanStack Query 5 | Reasonable. Vite SPA is exactly enough; Next.js would add little. TanStack Query is underused/inconsistently used. | Low build complexity; medium app complexity from state duplication. |
| UI libraries | Radix, Tiptap, Recharts, Framer Motion, lucide | Mostly reasonable. Tiptap is justified for rich notes. Framer Motion is optional weight. | Bundle/maintenance weight, but not a core architectural issue. |
| Ops dashboard | Separate Express/Vite app | Reasonable concept. Execution must become default-deny because it can edit env, apply code diffs, dispatch deploys, and mutate webhooks. | Additional process and auth surface; justified by deployment risk. |
| Deployment target | Single Ubuntu DigitalOcean VPS, nginx, systemd, GitHub artifact deploy | Correct for this product. The workflow is practical and auditable. | Low infrastructure complexity; needs Docker/build verification and restore drills. |
| iOS | SwiftUI + SwiftData cache, iOS 17 | Reasonable for a local companion. Missing auth and generated contracts make it a dev-only app. | Medium duplication cost; native UX cost is justified only if used heavily. |

Verdict: keep the broad stack. The project does not need a rewrite because Express or SQLite are "old". It needs contract discipline, centralized domain reads, consistent mutation safety, Docker/workspace cleanup, and a few concrete correctness fixes.

### Option A: Minimal Refactor

Keep the current architecture and swap only the weakest pieces.

| Component | Choice | Why it fits this project | Trade-offs vs current | Risks | Migration complexity |
|---|---|---|---|---|---|
| Runtime | Node.js 22 LTS | Already required and installed. | No change. | None. | None. |
| Backend | Express 4.22 or Express 5.1, Zod 4.4, `better-sqlite3` 9.x/11.x | Express is adequate; focus on boundaries. Move to Express 5 only if doing router cleanup. | Keeps existing handlers/tests. | Express 5 may surface async/error differences. | Low to medium. |
| API contract | OpenAPI 3.1 generated from Zod using `@asteasolutions/zod-to-openapi` 7.x + `openapi-typescript` 7.x | Fixes web contract drift without replacing REST. Gives iOS a source spec for generated models/client. | Adds a generated artifact and CI check. | Initial spec hygiene work. | Medium. |
| Frontend | React 19.2, Vite 7.3, TanStack Query 5.100, TypeScript 5.x for API/client layer first | Keep UI stack; introduce type safety where it matters. | No UI rewrite. | Partial TS can become another half-state if not enforced around APIs. | Medium. |
| CSV import | `csv-parse` 5.x/6.x | Removes a fragile parser from finance import. | Tiny dependency increase. | Need tests around current accepted formats. | Low. |
| Shared schema | Delete `@yenedesk/schemas` or make it imported by backend/frontend | Removes fake safety. | If deleted, Docker gets simpler immediately. | If kept, it needs ownership. | Low if deleted; medium if made real. |
| Ops dashboard safety | Central `dangerousMutation()` route wrapper | Matches the README promise and eliminates route-by-route misses. | Requires route registration cleanup. | Can temporarily block legitimate actions until classified. | Medium. |
| Docker | Root-context workspace Dockerfiles | Makes documented Docker Compose work. | Slightly larger build context. | Need cache layering care. | Low. |
| iOS | Keep SwiftUI; add API token storage in Keychain and generated OpenAPI client | Turns iOS from localhost-only into a safe production companion. | More setup UI. | Token handling and migration from current config. | Medium. |
| Scheduler | Keep in-process scheduler; add boot-time tick and backup schedule handling | Enough for one VPS. | Still not distributed. | Long-running backup jobs need locking. | Low-medium. |

Why this is the best practical path: it preserves the working product, keeps SQLite, keeps deployment, and fixes the actual failure modes. This is not a technology vanity refactor.

### Option B: Clean Redesign

If starting today, I would still build a small single-user app, not a platform.

| Component | Choice | Why it fits this project | Trade-offs vs current | Risks | Migration complexity |
|---|---|---|---|---|---|
| Language/runtime | TypeScript 5.x on Node.js 22 LTS | The app has multiple clients and many JSON contracts. TypeScript pays for itself here. | More build strictness than plain JS. | Migration friction across existing CJS modules. | High. |
| Backend framework | Fastify 5.x + Zod 4.x + `fastify-type-provider-zod` | Gives route schemas, validation, serialization, and OpenAPI in one place. Better fit than free-form Express routes for this API surface. | Less familiar than Express but mainstream. | Plugin/version churn. | High. |
| API contract | REST + OpenAPI 3.1, generated TS and Swift clients | iOS rules out tRPC as the primary contract. REST/OpenAPI is defensible across web, native, ops, and docs. | Requires generated-code workflow. | Spec drift if generation is optional. | High. |
| Database | SQLite WAL + Drizzle ORM 0.4x or Kysely 0.27 + explicit SQL migrations | SQLite remains right. A typed query builder reduces repeated ad hoc SQL and soft-delete misses. | Raw SQL is simpler for FTS/special queries; query builder needs escape hatches. | ORM abstractions can hide SQLite behavior. | High. |
| Search | SQLite FTS5 | Already good, local, and enough. | No change. | Query ranking remains SQLite-specific. | Low. |
| Scheduler/jobs | SQLite-backed durable jobs table + boot reconciliation | Personal app does not need Redis. Durable jobs make recurrence/backups observable and restart-safe. | More code than `setInterval`. | Locking and idempotency must be designed. | Medium-high. |
| Frontend | React 19 + Vite 7 + TypeScript + TanStack Query + generated API client | SPA is still right. SSR is unnecessary for a private command center. | Requires TS migration. | Type work can slow UI iteration initially. | High. |
| UI | Radix + Tailwind + Tiptap; drop Framer Motion unless used for real workflow value | Keeps accessible primitives and rich notes. Reduces motion dependency if cosmetic. | Less animation polish. | None meaningful. | Low-medium. |
| Ops dashboard | Same backend repo, separate admin app/process, shared auth/security package | Keep isolation, but share hardened primitives and route classifications. | More internal package structure. | Admin/package boundaries need ownership. | Medium-high. |
| Auth | Hashed password sessions for web, API tokens for native/automation, CSRF for browser mutations | Aligns backend with ops dashboard posture and supports iOS safely. | More setup UX. | Token lifecycle must be handled. | Medium. |
| Deployment | Single Ubuntu VPS, nginx, systemd, GitHub release artifact; optional Docker image builds | Still the right target. Do not introduce Kubernetes or serverless. | Similar ops model. | VPS remains a single point of failure. | Medium. |
| Backups | Encrypted SQLite snapshots + restore tests + optional restic/Litestream target | Single-user data needs reliable restore more than scalable infra. | More operational checks. | Restore path must be rehearsed. | Medium. |
| iOS | SwiftUI + generated OpenAPI client + Keychain token + SwiftData cache | Keeps native UX but eliminates manual contract drift. | Generated models can feel less idiomatic. | Generator edge cases with snake_case/nulls. | High. |

Why this fits this project: YeneDesk is not a SaaS platform. It is a private command center with sensitive local data, multiple clients, AI capture, and small-scale deployment. The clean redesign should optimize for correctness, contract safety, easy restore, and boring operations. It should not introduce Postgres, Kubernetes, Next.js SSR, Redis queues, or GraphQL unless the product requirements change.

## Final Opinion

This codebase is useful and closer to a real product than a toy, but it has prototype scars in exactly the places that matter: API contracts, ops mutation safety, Docker packaging, finance correctness, and client duplication. The current stack is mostly defensible. The weakest "technology" is not Express, SQLite, or React; it is the absence of a single source of truth for contracts and domain reads.

Fix the top five issues before adding features. After that, make the web app consume the same summary contract as iOS, add generated API clients, and delete unused architecture. That will improve the system more than a framework rewrite.
