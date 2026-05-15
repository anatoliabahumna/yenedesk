# YeneDesk — Senior Engineering Review

> Audit of `/Users/mac/Desktop/YeneDesk` as it stands on this branch. Honest, opinionated, no hedging.

---

## 1. What the project does

YeneDesk is a **single-user personal workspace** with three clients (React web app, native iOS app, Telegram bot) sharing one Express + SQLite backend. The backend exposes a small REST API over six domains — notes/journals, tasks/reminders/focus items, finance, fitness, meals, and an "inbox" of AI-parsed captures — plus a dashboard aggregator, a weather/quote context endpoint, and an `/api/dashboard/ask` natural-language Q&A endpoint. Captures arriving via Telegram are parsed by an LLM (Fireworks by default, but the [ai client](backend/lib/ai/client.js) supports OpenAI, Anthropic, Gemini, Together, Groq, OpenRouter, DeepSeek, Ollama, and arbitrary OpenAI-compatible providers via a tiny adapter layer) into structured tool calls, staged as a "preview" with confirm/cancel inline keyboards, and only written to SQLite on confirmation. Deployment is one VPS: nginx in front of a systemd-managed Node process, a watchdog timer, optional Cloudflare Tunnel, and atomic release-bundle deploys via GitHub Actions.

The whole thing is consciously and explicitly **single-user, single-machine, single-process**. That posture drives every architectural choice; it should drive your reading of this review.

---

## 2. Architecture assessment

### What's good

- **Clean three-layer split inside the backend** — routes → lib (domain) → SQLite. [server.js](backend/server.js) is 109 lines; routers mount under `/api/<domain>`, each domain has a thin route file and (where it's worth doing) a corresponding validator and lib module. This is the right shape for an app this size.
- **AI provider abstraction is genuinely well done.** [lib/ai/client.js](backend/lib/ai/client.js) + [lib/ai/config.js](backend/lib/ai/config.js) + three [providers/](backend/lib/ai/providers) files give you OpenAI-compat, Anthropic, and Gemini behind a single `chatComplete({system, messages, tools, toolChoice})` call, with hot-swap via `app_settings` and secrets locked to env. It's the cleanest piece of code in the repo.
- **Telegram ingestion has a real state machine.** [message_ingestions](backend/schema.sql:44) rows progress through `pending → confirmed → applied | cancelled | failed | expired`, with a unique constraint on `(provider, provider_chat_id, provider_message_id)` for idempotency and a transactional [applyIngestionTransaction](backend/lib/integrations/message-ingestions.js:196). This is the kind of thing personal projects routinely get wrong; this one mostly doesn't.
- **Migrations are versioned and idempotent.** [lib/migrations.js](backend/lib/migrations.js) uses `PRAGMA user_version` and guards each migration with column-existence checks. Fresh installs apply `schema.sql` and the runner just stamps the version.
- **Deployment story is mature for a personal project.** Atomic release directory, symlink flip, automatic rollback on verify failure, watchdog timer, hot SQLite backups via `db.backup()`, signed webhook secrets, Cloudflared as an optional perimeter. Better than most production setups I've reviewed.

### What's tangled

- **Three clients, three different ways of doing the same dashboard work.** The backend exposes a perfectly reasonable [/api/dashboard/summary](backend/routes/dashboard.js:250) and [/api/dashboard/open-loops](backend/routes/dashboard.js:339) that compose everything server-side. The iOS app uses them. The web app **ignores them** and instead fires eight parallel requests from [useDashboardData.js](frontend/src/hooks/useDashboardData.js:126) and recomputes weekly aggregates, sparklines, meal heatmaps, and priority sections in JS. Same data, computed in three places, with three different timezone semantics (`getLocalDateString()` exists in the backend `lib/dates.js`, the frontend `lib/dates.js`, and in the dashboard hook). This will drift.
- **The auth story is incoherent across clients.** The backend [authMiddleware](backend/lib/auth.js) requires either an `Authorization: Bearer <API_KEY>` header **or** a signed session cookie. The web app uses cookies. The iOS [APIClient](ios/YeneDeskNative/Networking/APIClient.swift:82) explicitly disables cookies (`httpCookieStorage = nil`, `httpShouldSetCookies = false`) and sends no `Authorization` header — so it works only in non-production (the `development_bypass` branch in `authMiddleware`). The iOS README (`ios/README.md`) even claims "the backend now exposes native-friendly summary endpoints and no longer mounts account/session middleware for this stage" — which is **not true** of the actual code in [server.js:57](backend/server.js:57). Reality and docs have diverged.
- **The "Fireworks" naming leak.** The code has been refactored to be provider-neutral (good), but `parseMessageWithFireworks`, `answerWorkspaceQueryWithFireworks`, and `lib/integrations/fireworks.js` still exist as the public surface. [fireworks.js](backend/lib/integrations/fireworks.js) is misnamed; it's the workspace-tool-calling layer. Rename it to `ai-workspace.js` or `tool-calling.js`. Right now a new contributor reads "fireworks" and assumes it's vendor-specific.
- **Sanitization is duplicated across the language boundary.** Two allowlists ([backend/lib/sanitize.js](backend/lib/sanitize.js:7) and [frontend/src/lib/sanitize.js](frontend/src/lib/sanitize.js)) with the same tags hand-maintained in two places, in two implementations (`sanitize-html` server-side, a hand-rolled DOM walker client-side). Comment in the backend file even says "keep both in sync." That's a smell.

---

## 3. Code quality

### Strengths

- **Validation is consistent.** Every mutating route goes through `validate(zodSchema)` in [validators/middleware.js](backend/validators/middleware.js) and surfaces structured `{error, details: [{field, message}]}` errors via [http-errors.js](backend/lib/http-errors.js). Few exceptions, no ad-hoc `req.body.foo` reads.
- **SQL is parameterized everywhere I checked.** No string-concatenated user input into SQL. Even the variable WHERE clauses in [routes/finance.js:62](backend/routes/finance.js:62) and [routes/fitness.js:36](backend/routes/fitness.js:36) build a static `clauses[]` and push bind params.
- **Backend error handling is centralized.** [errorHandler](backend/lib/http-errors.js:52) handles Zod errors, JSON syntax errors, validation errors, SQLite constraint errors via [sqlite-errors.js](backend/lib/sqlite-errors.js), and exposes a clean `expose` flag.
- **Soft deletes everywhere they make sense** — notes, tasks, meal_recipes — with consistent `deleted_at IS NULL` filtering.

### Weaknesses

- **Mass duplication of "create then select" pattern in routes.** Every POST/PATCH ends with `db.prepare('INSERT/UPDATE …').run(…)` followed by a second `db.prepare('SELECT * FROM x WHERE id = ?').get(…)`. This appears ~30 times across the route files. `INSERT … RETURNING *` and `UPDATE … RETURNING *` have been in SQLite since 3.35 (2021) and `better-sqlite3` supports them. Halves the prepared-statement count and removes a round-trip.
- **`UPDATE … SET x = COALESCE(?, x)` everywhere.** Convenient but it silently drops attempts to clear a field to NULL, because `COALESCE(NULL, x)` returns `x`. See [routes/notes.js:43](backend/routes/notes.js:43), [routes/finance.js:31](backend/routes/finance.js:31), [routes/finance.js:105](backend/routes/finance.js:105). The iOS audit doc actually calls this out as a fix that was applied for tasks and meal plans — but it's still present in notes/finance.
- **Frontend pages are getting too big.** [Settings.jsx](frontend/src/pages/Settings.jsx) is 729 lines doing weather location, AI status, Telegram status, webhook info, security panel, and section switching in one component. [Home.jsx](frontend/src/pages/Home.jsx) is 590 with two dialog implementations inline. [Notes.jsx](frontend/src/modules/Notes.jsx) is 490 with form state, delete confirm, fullscreen editor, search, kind filter, validation, and pin logic all together. Break by responsibility.
- **`useEffect` + manual loading state everywhere.** No data-fetching library. Every page reimplements abort controllers, error state, refresh callbacks, optimistic updates. [useDashboardData.js:115](frontend/src/hooks/useDashboardData.js:115) is the canonical example — 160 lines of state plumbing for one screen.
- **Dead/redundant exports.** `useReviewData.js`, `useInboxData.js`, `useFinanceData.js`, `useMealsData.js`, `useDashboardData.js` follow five slightly different patterns. [hooks/useFormDialogState.js](frontend/src/hooks/useFormDialogState.js) was clearly an attempt to factor common dialog state but it isn't applied everywhere.
- **Decorative styling has leaked into Home.jsx.** The "uppercase tracking-widest font-data" cyberpunk theming is hard-coded into every component instead of being a `<TerminalPanel>` primitive. Each refactor will have to chase strings like `font-data uppercase tracking-widest text-lg`.

### Comments and naming

- **Backend comments are unusually good.** They explain *why* (why TRUST_PROXY parses to a number, why session cookies use `sameSite=strict`, why the watchdog regularly restarts so context is persisted). Keep these.
- **Frontend has no JSDoc and very few comments**, which is fine for component code but means the dashboard data hook reads as a giant uncommented reduction.

---

## 4. Domain logic & core algorithms

### LLM tool routing — solid

[backend/lib/integrations/fireworks.js](backend/lib/integrations/fireworks.js) defines six tools (`capture_items`, `log_workout`, `log_expense`, `log_meal`, `create_task`, `query_data`) with explicit JSON Schema, Zod re-validation of returned payloads, a default-period inferrer based on module, and a [PROMPT_LEAK_PATTERNS](backend/lib/integrations/fireworks.js:448) regex set that blocks raw prompt echoes in answers. The system prompt injects today's date so relative resolution ("tomorrow") is grounded.

Worth flagging:
- **`looksLikePromptLeak` is a denylist regex.** It catches things like `provided JSON context` and `i should`. A motivated user message can drive the model to emit text that matches no pattern but still leaks intent. Defense in depth is fine but don't treat this as a real guard.
- **No token-budget enforcement on context size.** [executeQuery](backend/lib/integrations/query-executor.js) caps `LIMIT 20`, but for tasks with long content fields the JSON payload sent back to the model can grow unbounded with no truncation. A pathological user with 20 very long task notes will blow past `maxTokens: 220` budgets and either truncate the answer or fail.
- **Follow-up detection is heuristic.** [looksLikeFollowUpQuestion](backend/lib/integrations/telegram-service.js:93) special-cases `<=6 words` + opening keywords. It will misclassify "what about steps?" (single workspace topic mentioned: still gets treated as follow-up) and miss "are there any?" with no context word.

### Date handling — fragile

Three implementations:
1. [backend/lib/dates.js](backend/lib/dates.js) — uses `Intl.DateTimeFormat('en-CA', { timeZone })` for the localized date.
2. [backend/lib/integrations/query-executor.js:8](backend/lib/integrations/query-executor.js:8) — uses `new Date()` and local `getFullYear()` etc., **no timezone parameter**. So query "this_week" is anchored on the server's local time even if the user is in another zone.
3. [frontend/src/hooks/useDashboardData.js:4](frontend/src/hooks/useDashboardData.js:4) — local-machine date.

The dashboard `summary` endpoint correctly uses the saved weather-location timezone. The Ask endpoint pipes that data through `executeQuery` which doesn't. The Telegram ingestion also doesn't. A user in `Asia/Tokyo` will see "today" mean different things from `/dashboard/summary` and from `/api/dashboard/ask`.

### Soft-delete semantics — inconsistent

- `notes`, `tasks`, `meal_recipes` have `deleted_at`.
- `finance_transactions`, `finance_categories`, `fitness_workouts`, `meal_plans` do not.
- Deleting a `finance_category` checks for transactions and refuses with a 409. Deleting a `meal_recipe` (soft delete) leaves `meal_plans.recipe_id` pointing at a tombstoned row — only the join in [queryMeals](backend/lib/integrations/query-executor.js:227) filters by `mr.deleted_at IS NULL`. Restoring a recipe re-attaches old plans. Probably fine for a single-user app, but at least *intentional*; right now it reads as "we got bored half-way through adding soft deletes."

### Task reorder — dangerous

[routes/tasks.js:41](backend/routes/tasks.js:41) accepts an array of IDs and runs `UPDATE tasks SET sort_order = index WHERE id = ?` for each, in a transaction, **without checking the IDs belong to a coherent set** (e.g. all open tasks of the same type, or even existing tasks). A client can reorder any task in the DB, including soft-deleted or completed ones. Cheap fix: add `AND deleted_at IS NULL` to the `UPDATE`, and validate the input array matches a known query.

### Query executor LIKE filter on user input — fine but unbounded

[queryNotes](backend/lib/integrations/query-executor.js:113) does `LOWER(title) LIKE ?` with `%filter%`. Parameterized, so safe, but on a large notes table this is a sequential scan. Not a real problem for single-user scale; if you ever index, the leading `%` defeats it anyway. Acceptable.

---

## 5. API / interface design

### Shape

- REST-ish, no formal contract (no OpenAPI/JSON-Schema), no versioning. For a single-user app with one repo containing both server and clients, that's reasonable.
- Resource paths are slightly inconsistent: `/api/meal/recipes` and `/api/meal/plans` (`/meal/` singular), but `/api/notes`, `/api/tasks`, `/api/finance/transactions` (plural). Doesn't matter much, but pick one.
- `PATCH /api/inbox/:id` accepts a full `draft_actions` replacement and only for `pending` ingestions. Fine.
- Error envelope is consistent: `{error: string, details?: [{field, message}]}`. Validation issues come through `details`; everything else is plain `error`. Good.

### Auth

- [authMiddleware](backend/lib/auth.js:14) handles three modes: API key, session cookie, dev bypass. Each clearly distinguished. The dev bypass setting `req.auth.type = 'development_bypass'` is good — every code path knows the auth origin.
- **No CSRF protection.** Cookie-based auth with `SameSite=Strict` mitigates most of it; combined with `Authorization` header for non-browser clients and the fact that there are no cross-origin entry points in production (CORS origin is `false`), this is defensible but should be a *deliberate* design note, not an oversight.
- **Plaintext `ADMIN_PASSWORD` in env, compared with `safeCompare`.** [routes/auth.js:53](backend/routes/auth.js:53). `safeCompare` is timing-safe but the secret is not hashed; if someone reads `/opt/yenedesk/shared/backend.env`, they have the password. For a single-user phone-pocket app this is probably acceptable; for anything more, you want argon2id at rest.
- **Session tokens are signed JWT-likes** with HS256 (`base64url(payload).hmac`). No `kid`, no rotation, no revocation list. Re-issuing `SESSION_SECRET` invalidates everything globally, which is the right behavior for this app.

### Rate limits

- Global 1000 req / 15 min across the app.
- 10 login attempts / 15 min on `/api/auth/login`.
- 60 AI asks / hour.

Reasonable. The login limit is the single most important and it's tight. Note that `express-rate-limit` keys on IP, so behind a misconfigured `TRUST_PROXY` it'll either rate-limit your whole nginx IP or no one. Server warns about `TRUST_PROXY` parsing but not about the absence of it behind a proxy.

### Validation & errors

- Zod schemas live in `validators/`, are imported per route, and consume the entire request envelope `{body, query, params}` — good pattern, and it lets `superRefine` catch cross-field errors (see [common.js](backend/validators/common.js)).
- The `validate(schema)` middleware **mutates `req.body/query/params` with the parsed result.** This is conventionally fine for express but is the source of surprising bugs when downstream middleware expects raw body. Document or wrap.

---

## 6. Frontend / UI

### Stack

- React 19 + react-router-dom 7 + Vite 7. Modern, supported.
- Radix Dialog, lucide-react icons, framer-motion, recharts, Tiptap rich editor, cmdk command palette, Tailwind v3, tailwind-merge. Sensible composition.
- vite-plugin-pwa for offline shell. Workbox configured with `navigateFallbackDenylist: [/^\/api\//]`, so API calls don't fall through to the SPA — good.

### State management

There isn't one. Each page rolls its own `useState + useEffect` loading machinery, plus an `AuthProvider` + `ToastProvider` at the root. No React Query, no SWR, no Zustand/Redux. For five domains with similar list/detail patterns this *will* hurt: dashboard `refresh` after a mutation re-fetches eight endpoints and re-derives all aggregates in JS each time. Tasks list, notes list, and finance list each have their own polling/refresh idiom.

### Type safety

JavaScript, no TypeScript. PropTypes not used. The backend uses Zod for runtime types; the frontend has nothing equivalent on response data. For a single-developer app of this size you can live with it, but the cost shows up in places like [Settings.jsx:159](frontend/src/pages/Settings.jsx:159) where you're hand-merging config blobs — exactly where a `z.infer<typeof IntegrationStatus>` would catch shape drift.

### Build

- Vite proxies `/api` to `localhost:3010` in dev. Good.
- Path alias `@` → `src`. Good.
- PWA manifest looks correct, icons listed.
- No bundle analyzer plugin; would surface that framer-motion + recharts + Tiptap are heavy.

### UX wiring

- The 401 event bus in [lib/api.js:4](frontend/src/lib/api.js:4) is a clean way to drop to login on session expiry without each call site handling it.
- Lazy-loaded routes via `React.lazy`. Good.
- No optimistic UI on toggles/completes — every action triggers a full refresh. Snappy enough for SQLite but you'll notice on the dashboard.

---

## 7. Dependencies

### Backend

| Package | Version | Notes |
|---|---|---|
| express | ^4.18.2 | Express 5 is GA; migration is straightforward and gives you native async error handling (no more `asyncRoute`). |
| better-sqlite3 | ^9.2.2 | **Stale; 12.x is current.** Newer versions include the `RETURNING` support you'd want for the cleanups in §3. |
| sanitize-html | ^2.17.3 | **Critical CVE.** [GHSA-rpr9-rxv7-x643](https://github.com/advisories/GHSA-rpr9-rxv7-x643) — default XSS via `xmp` raw-text passthrough. `npm audit` flags it as critical (CVSS 9.3) with a fix available. Bump to 2.18+. |
| zod | ^4.1.12 | Current. |
| express-rate-limit | ^8.2.1 | Current. |
| compression / cors | recent | Fine. |
| light-my-request | ^6.6.0 | Test injector; good choice over supertest. |

### Frontend

| Package | Version | Notes |
|---|---|---|
| react / react-dom | ^19.1.1 | Current. |
| react-router-dom | ^7.9.4 | Current. (Note: react-router 7 = the merged Remix-router; the data APIs are available, the app doesn't use them yet.) |
| @tiptap/* | ^3.22.2 | Current. |
| framer-motion | ^12.23.24 | Heavy (~80KB gz). Used for trivial AnimatePresence height transitions — could be replaced with CSS transitions in most places. |
| recharts | ^3.4.1 | Heavy. Only used for the dashboard sparkline / heatmap. Worth considering a hand-rolled SVG sparkline if bundle size matters. |
| cmdk | ^1.1.1 | Fine. |
| vite-plugin-pwa | ^1.0.3 | Fine. |
| vitest | ^4.1.2 | Current. |

`npm audit` for the prod tree is one critical (sanitize-html), zero high/medium/low otherwise. That's an excellent baseline if you bump sanitize-html.

---

## 8. Testing, CI, observability

### Backend tests

- 13 test files, ~5000 lines. Reasonable coverage of validators, sqlite-errors, dates, AI adapters, fireworks parsing, telegram-service end-to-end (with mocked dependencies), readiness, and route-level validation via `light-my-request` injection in [tests/helpers/test-app.js](backend/tests/helpers/test-app.js).
- The test helper boots a fresh temp DB per test and clears the `require.cache`. Honest integration tests.
- [telegram-service.test.js](backend/tests/telegram-service.test.js) is 976 lines and exercises the confirm/cancel/expire/duplicate paths thoroughly. That's where the bugs would have been; covering it pays off.
- **Gaps:** no tests for session cookie expiry/rotation, no end-to-end inbox apply with each action kind, no test for the dashboard `summary` endpoint, no integration test that runs against the assembled app (everything mocks `parseMessageWithFireworks`).

### Frontend tests

- 5 test files, ~470 lines. App routing test, command palette, sidebar, settings, and library helpers. Page-level tests for the heavy screens (Home, Inbox, Notes) are absent.
- Vitest + jsdom + @testing-library is the right toolchain.

### iOS tests

- 4 Swift test files for date utils, dashboard composer, rich text, validators. Domain logic only.

### CI

- [ci.yml](.github/workflows/ci.yml) runs backend + frontend tests, builds the frontend, packages a release tarball on pushes to main.
- [deploy-production.yml](.github/workflows/deploy-production.yml) is manual-only with SHA pinning and auto-rollback. Strong.
- **No linting in CI.** ESLint is configured for the frontend but not wired into the workflow. Backend has no linter at all (no eslint config, no prettier).
- **No security scanning.** Dependabot config is not present in `.github/`. Given that sanitize-html has a critical CVE, this matters.

### Observability

- `console.log` and `console.warn` everywhere. No structured logger, no request IDs, no correlation across the Telegram → webhook → ingestion → apply chain. For a single-user app you can grep the journal; for any diagnosis at distance you'll wish for structured logs and an error tracker (Sentry / GlitchTip).
- `/api/ready` is a proper readiness probe checking DB + session + AI + Telegram + release files. Good.
- No metrics endpoint, no `/api/metrics`. Watchdog is the only liveness signal beyond manual curl.

---

## 9. Top 5 concrete issues — ranked by impact

| # | Issue | Location | Suggested fix |
|---|---|---|---|
| 1 | **Critical XSS CVE in `sanitize-html` 2.17.3.** Affects the canonical sanitizer for note content arriving via Telegram (`message-ingestions.js → sanitizeNoteHtml`) and any UI that re-injects that HTML. | [backend/package.json:14](backend/package.json:14), [backend/lib/sanitize.js:42](backend/lib/sanitize.js:42) | Bump to `sanitize-html@^2.18.0` (or whatever the patched line is at time of fix). Re-run `npm audit`. |
| 2 | **iOS app cannot authenticate against a production backend.** It explicitly disables cookies and never sends `Authorization: Bearer …`, so it would 401 against any backend with `ADMIN_PASSWORD` or `API_KEY` set. Works only in `NODE_ENV !== 'production'` development-bypass mode. | [ios/YeneDeskNative/Networking/APIClient.swift:82-90](ios/YeneDeskNative/Networking/APIClient.swift:82) | Decide whether iOS uses the API key path (store in iOS Keychain, send `Authorization: Bearer`) or the cookie path (re-enable cookie storage; add a login flow). Either way, fix the docs in [ios/README.md](ios/README.md) that claim auth middleware isn't mounted. |
| 3 | **`UPDATE … SET x = COALESCE(?, x)` cannot null out fields.** Means you can't clear a note title / category name / transaction note via PATCH. Confusing user-facing behavior masquerading as "partial update." | [backend/routes/notes.js:43](backend/routes/notes.js:43), [backend/routes/finance.js:31](backend/routes/finance.js:31), [backend/routes/finance.js:105](backend/routes/finance.js:105) | Build the `UPDATE` clause dynamically the way [routes/fitness.js:80](backend/routes/fitness.js:80) already does. Then `null` means "set to NULL" and `undefined` means "leave alone." |
| 4 | **Web dashboard does ~8 round-trips and re-derives data already aggregated server-side.** [/api/dashboard/summary](backend/routes/dashboard.js:250) and `/open-loops` exist and the iOS app uses them; the web app duplicates the work in JS. Three sources of truth for "this week's spend," "weekly workouts," etc. | [frontend/src/hooks/useDashboardData.js:126](frontend/src/hooks/useDashboardData.js:126) | Replace the parallel fetches with `apiJson('/api/dashboard/summary')` + `apiJson('/api/dashboard/open-loops')`. Pull the sparkline math server-side or extend the summary to include `dailySpend`/`mealsByDay`. |
| 5 | **Task reorder accepts arbitrary IDs.** [PATCH /api/tasks/reorder](backend/routes/tasks.js:41) updates `sort_order` on any task ID passed in, including soft-deleted or completed ones, without verifying the IDs form a coherent set. | [backend/routes/tasks.js:41](backend/routes/tasks.js:41) | Add `AND deleted_at IS NULL` to the `UPDATE`, validate that all IDs returned by `SELECT id FROM tasks WHERE id IN (…)` equal the input set, otherwise 400. Optionally accept a `type` filter to disambiguate. |

Honourable mentions worth fixing on the next pass:
- **`fireworks.js` should be renamed.** It is provider-agnostic; the name fights the abstraction every time you read it.
- **Sanitization allowlist duplicated** between server and client — extract to a shared constant in `docs/` and lint that both files match, or ship a tiny shared package.
- **No ESLint/Prettier in CI**, no Dependabot.

---

# Tech stack evaluation

## Current stack — per-piece honest read

| Layer | Choice | Reasonable? | Real cost |
|---|---|---|---|
| **Backend language** | Node.js 22, CommonJS | Yes. Single-binary deploy, mature ecosystem, fits SQLite well via `better-sqlite3`. | CommonJS in 2026 is a small irritation. ESM is the new default and you have to mentally translate every import. |
| **Backend framework** | Express 4 | Reasonable; ubiquitous, easy to hire for, easy to read. | Express 4 is in maintenance mode; Express 5 is GA. You're hand-rolling `asyncRoute` because v4 doesn't await handlers — v5 does. Validation/types not first-class. |
| **API style** | Hand-written REST, Zod validators | Yes for an app this small. | No generated contract → iOS/web clients can drift from backend silently. Three implementations of `getLocalDateString` is exactly that drift. |
| **Database** | SQLite via `better-sqlite3`, single file, WAL mode | **Yes, exactly right.** Single user, single host, durable, fast, zero ops. | None at this scale. Backup is a `db.backup()` call. Wasted on multi-user, but that's not the project. |
| **AI client** | Custom 5-function adapter, OpenAI tool-call format as canonical | Yes. Cleanly written and lets you swap providers via env. | Maintaining three adapters yourself versus using the official Anthropic / Google SDKs. The win (no SDK churn, no extra deps, identical request shape) is bigger than the cost here. |
| **Telegram** | Direct REST via `fetch` to `api.telegram.org`, manual webhook | Yes. Telegram's bot API is trivial; an SDK would add weight for no benefit. | Edge cases (media types, edited messages) you have to handle yourself — you don't, today (you reply "text only"). |
| **Frontend framework** | React 19 + react-router 7 + Vite | Yes, mainstream choice. | Bundle weight (framer-motion + recharts + Tiptap), no type safety, no data layer. |
| **State / data** | Hand-rolled `useEffect` per page | Works but is the largest source of frontend complexity. | Re-implementing aborts, errors, refresh, optimistic updates in every page. |
| **Styling** | Tailwind v3, custom CSS variables, hand-built primitives | Yes. Tailwind is the obvious choice; the custom "command-center" aesthetic is well executed. | Heavy class strings; abstractions like `<TerminalPanel>` are missing, so every component re-states `font-data uppercase tracking-widest`. |
| **Build / tooling** | Vite 7, Vitest, vite-plugin-pwa | Yes. | None to speak of. |
| **iOS** | SwiftUI, async/await, hand-built APIClient with offline cache | Yes, idiomatic. | You're re-implementing the same domain model and date logic a third time. |
| **Deployment** | Single Ubuntu VPS, nginx, systemd, GitHub Actions releases, watchdog | Yes. Matches the single-user posture exactly. | None — this is where the project is at its most thoughtful. |

**Verdict on the current stack:** Right-sized for what this is. The wrong pieces (a critical CVE, an unauthenticated iOS client, three implementations of "today") are *bugs*, not architectural mistakes.

---

## Option A — Minimal refactor (keep the bones, swap the weak pieces)

Goal: same shape, fewer foot-guns, less duplication. ~2 weeks of careful work.

| Component | Choice | Why for *this* project | Trade-off vs. current | Risk |
|---|---|---|---|---|
| **Node** | Node 22 + native ESM (`"type": "module"`) | Aligns with the rest of the JS world; lets you drop `require.cache` hacks in tests. | Touches every file; not invisible. | Low. Codemods exist. |
| **Express → Hono** | Hono 4 on Node adapter | Native async, built-in Zod validator middleware (`@hono/zod-validator`), TypeScript-first, ~ same conceptual model as Express. Drops `asyncRoute`, drops the manual JSON-syntax-error path, drops `validate(schema)` middleware indirection. | New framework; smaller community than Express. | Medium. Mitigated by Hono's tiny API surface. |
| **JavaScript → TypeScript on the backend** | TS 5.x, `tsx`/`tsup` for build | Backend is 5000 lines and growing; the Zod schemas + adapters are tailor-made for `z.infer<…>`. Catches the COALESCE-null and reorder-ID classes of bug at compile time. | Compile step, plus author cost to type-annotate ~3000 lines. | Low; this is well-trodden ground. |
| **better-sqlite3 → better-sqlite3 12.x** | Upgrade in place; adopt `INSERT … RETURNING *` | Halves prepared-statement count in routes, removes 30 lines of "create then re-select" boilerplate. | Just a version bump. | Negligible. |
| **sanitize-html → sanitize-html ≥ 2.18** or **DOMPurify (server-side via JSDOM)** | Fix the critical CVE; consider DOMPurify if you want one allowlist shared with the browser. | Eliminates the immediate vulnerability and (optionally) the dual-implementation drift in §3. | DOMPurify needs JSDOM on the server. | Low. |
| **Add `@tanstack/react-query` v5 on the frontend** | The one missing abstraction. Replaces 90% of the `useEffect + useState` loading machinery, gets you caching, refetch-on-focus, mutations with optimistic updates, and SSR-ready primitives. | Adds a dep and a mental model. | Low; React Query is mainstream and well documented. |
| **Add ESLint + Prettier in CI, Dependabot** | Catches the next sanitize-html-style CVE earlier. | Some noise to triage initially. | Negligible. |
| **Shared `/packages/shared/`** with date helpers and the sanitize allowlist | One source of truth for `getLocalDateString(timezone)` and `ALLOWED_TAGS`. | Restructures `package.json` into a Yarn/npm workspace with three members. | Already a workspace; this is just adding a third. Low. |

**Migration complexity:**
- Backend: rewrite each route file (10 files) to Hono + Zod validator; update `server.js`; add a `tsconfig.json` and migrate by route file. Tests stay almost the same — `light-my-request` works with Hono's Node adapter.
- Frontend: introduce React Query at the root, refactor `useDashboardData`, `useFinanceData`, `useMealsData`, `useReviewData`, `useInboxData` to `useQuery` + `useMutation`. Pages stay; their state-management section shrinks dramatically.
- Deploy: identical — still a Node binary behind nginx.
- iOS: untouched.

**Risks:** Hono's ecosystem is smaller than Express. If you ever want a niche middleware (e.g. a specific OAuth flow) you may have to write it. For this app's needs, irrelevant.

---

## Option B — Clean redesign

Goal: what I'd build if I were starting today and knew everything in §1–§8. Optimize for *fewest moving parts*, given a single user.

| Component | Choice | Why for *this* project specifically | Trade-off vs. current |
|---|---|---|---|
| **Runtime** | Bun 1.x (or Node 22 + tsx if you want maximum mainstream) | One binary, native TypeScript, native SQLite via `bun:sqlite` (no native build step), native test runner, native bundler. Removes ~half the moving parts of the current backend (no `better-sqlite3` native binding, no separate bundler, no `tsx`/`tsup`, native `node:test`-shape testing). | Smaller community than Node. Choose Node if defensibility matters more than ergonomics. |
| **API framework** | Hono 4 (works identically on Bun and Node) | Same justification as Option A — explicit TypeScript inference, Zod-first, RPC client generation if you want it. | New framework. Mitigation: Hono has been stable since 2023 and is widely used in the edge-runtime world. |
| **Validation** | Zod 4 | Already in use; only need to keep going. | None. |
| **Database** | SQLite (`bun:sqlite` or `better-sqlite3` 12.x) | Single user, single host, durable. Same answer as today, because it is correct. | None. |
| **Migrations** | Drizzle ORM + `drizzle-kit` (schema-driven, generates SQL migrations) | Replaces hand-written migrations + schema.sql with one source of truth, gives you typed queries, removes the COALESCE-null and reorder-IDs classes of bug. | An ORM is a bigger surface than `db.prepare(...)`; Drizzle is closer to a query builder than a traditional ORM, which is the right balance here. |
| **AI client** | Keep the existing 3-adapter abstraction, port to TS | It's already the best part of the codebase. | None. |
| **Frontend framework** | React 19 + Vite 7 + TypeScript | The existing UI is well-built; rewriting it loses more than it gains. The infrastructure underneath is what changes. | Keeps the bundle weight; see frontend rec. |
| **Frontend data** | `@tanstack/react-query` v5 + generated typed client (from Hono RPC or OpenAPI emitted by `hono/zod-openapi`) | One end-to-end type chain: Zod schema → TS types → React Query hooks. The dashboard hook collapses from 270 lines to ~20. | Adds the codegen step. |
| **Styling** | Tailwind v4 + Radix Themes (or keep current shadcn-like primitives) | v4 is significantly faster, has the new Oxide engine, dropped the need for postcss/autoprefixer. | Tailwind v4 migration is mechanical but real. |
| **Realtime / push** | Server-Sent Events for inbox + task updates | Single-user, single-host: SSE is the right tool. Replaces the dashboard's "poll every focus" pattern. Bun's HTTP server handles SSE natively. | Adds a small protocol; trivial complexity. |
| **iOS** | Keep SwiftUI; generate the API client from the OpenAPI spec emitted by Hono | Removes the third hand-typed copy of the data model. Auth: pick the API-key path with iOS Keychain. | Codegen on every API change. |
| **Logging / observability** | Pino (`pino-pretty` in dev, JSON in prod) + Sentry/GlitchTip on both backend and frontend | Structured logs + error grouping; minimal cost; finally lets you diagnose the Telegram → ingestion → apply chain. | A new external dep on Sentry; GlitchTip if self-hosted. |
| **Deployment** | Keep the current single-VPS + nginx + systemd story | It's right. Don't move to k8s or Vercel/Fly/Render for a single-user app — you'll pay more, observe less, and lose data locality. | None. |
| **CI** | GitHub Actions (already there) + Dependabot + ESLint + `tsc --noEmit` + Vitest + Drizzle migration check | The minimum viable diff from current CI. | None. |

**Why not a different DB?** PostgreSQL gains nothing here and costs operational complexity. Turso/LibSQL are only interesting if you want multi-device sync, which doesn't fit a single-user product. SQLite WAL on one VPS is the boring correct answer.

**Why not Next.js?** This is a SPA over a stateful API on a long-running Node/Bun process behind nginx. Next.js would invert the deploy model (Vercel-shaped) for no product gain. The PWA you already have is closer to what you need than Next.js's RSC story for an app of this scope.

**Why not Rust/Go/Elixir backend?** Express + SQLite handles single-user load with the latency of an L1 cache. Switching runtime for performance is unjustified. Switching for type safety is solved by TypeScript at much lower migration cost.

**Migration complexity (Option B):**
- Full backend rewrite, route by route, against the existing test suite. ~3–4 weeks for someone who knows TS + Hono + Drizzle.
- Frontend kept structurally; React Query + typed client integration is the substantive change. ~1 week.
- iOS keeps its UI; swap APIClient for generated code. ~3 days.
- Deploy story unchanged.

**Risks:**
- Drizzle migrations are not as battle-tested as raw SQL + `user_version` — but you keep the same idempotency model.
- Bun has been stable for production for ~2 years now; the conservative call is Node 22 + tsx, which is identical from an authoring perspective.
- An ORM is harder to reason about under SQLite-specific tuning (PRAGMA, virtual tables). The current `db.pragma(...)` calls would move to a Drizzle init hook; not free, but small.

---

## Summary

The codebase is **better than typical "personal project" code by a clear margin** — clean migration runner, real Telegram state machine, thoughtful deploy pipeline, well-considered AI provider abstraction, consistent error envelope. The flaws are the kind that accrete in a one-person project: a third client (iOS) that drifts from the backend's auth model, a dashboard implemented twice, COALESCE-null update patterns repeated across routes, a critical CVE that lints would have caught.

If you have a week, do the §9 fixes plus the React Query / RETURNING / dynamic UPDATE refactor. If you have a month and want this to be the foundation for the next few years, do Option A. Option B is justified only if you specifically want one TypeScript chain from Zod through the iOS network layer; otherwise the marginal value is small and the risk is real.

Don't rewrite for the sake of rewriting. The boring parts of this stack — single VPS, SQLite, systemd, nginx, GitHub Actions — are exactly right and would be the same in any version.
