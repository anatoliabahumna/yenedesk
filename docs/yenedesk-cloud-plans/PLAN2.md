# YeneDesk — Multi-Tenant Cloud Migration Plan

## Context

YeneDesk today is a **single-owner personal workspace** running locally only.
The owner wants to:

1. Deploy it to the cloud so it is reachable from anywhere on web and iOS.
2. **Convert it from single-owner to a public multi-tenant app** — anyone can
   sign up, each user gets isolated data, web and iOS share the same identity.
3. Add a real authentication system with email/password **and** Google sign-in
   that works across both clients.
4. Replace the local-only SQLite file with an online-accessible database that
   stays cheap (free preferred) and simple.

The codebase already has a deploy scaffold (`deploy/digitalocean/*`,
`cloudflared-config.yml`, `nginx-desk.conf`, systemd units, watchdog timer,
`sqlite-backup.js`) that targets a DigitalOcean droplet behind Cloudflare
Tunnel. Auth today is single-owner PBKDF2 sessions + CSRF (well-built but
fundamentally single-user). The iOS client sends no auth header. None of the
~20 SQLite tables have a `user_id` column. Telegram capture is gated on a
single `TELEGRAM_ALLOWED_USER_ID`. Web is React 19 + Vite SPA; iOS is SwiftUI
+ SwiftData; backend is Node 22 + Express + `better-sqlite3` with FTS5 and
`sqlite-vec` embeddings.

This plan implements the multi-tenant pivot **without** abandoning the
backend architecture or rewriting onto Firestore/Supabase. Instead it: keeps
the existing Node backend and SQLite (which is still the right choice for a
read-heavy multi-tenant app at this scale), adopts **Clerk** as the managed
auth provider (10k MAU free, drop-in web + iOS SDKs, JWT-based), scopes every
data row and query by `user_id`, adds per-user Telegram bindings, and ships
the existing `deploy/digitalocean/*` scaffold to the DigitalOcean droplet
already provisioned.

## Confirmed decisions

| Decision | Choice |
|---|---|
| VPS | DigitalOcean droplet (already owns) |
| Public HTTPS | Cloudflare Tunnel (free) |
| Web hosting | Cloudflare Pages (free, unlimited bandwidth) |
| Database | Keep SQLite + WAL + FTS5 + `sqlite-vec`; add `user_id` everywhere |
| DB backup | Litestream → Cloudflare R2 (10 GB free; same vendor as Tunnel/Pages) |
| Auth provider | **Clerk** (managed, 10k MAU free, JWT) |
| iOS auth | Clerk Swift SDK → JWT in `Authorization: Bearer` header |
| Telegram | Keep, with per-user bindings (`user_telegram_bindings` table) |
| Ops dashboard | Dev-only — excluded from production deploy |
| Domain | User-owned, will move DNS to Cloudflare |

## Architecture after migration

```
Cloudflare Pages (app.<domain>)        — React SPA, uses @clerk/clerk-react
        |
        | HTTPS, sends Clerk JWT in Authorization header
        v
Cloudflare Tunnel (api.<domain>)       — outbound-only on droplet
        |
        v
nginx (127.0.0.1) -> Node backend (127.0.0.1:3010)
        |
        |--> Clerk JWKS verification middleware (replaces lib/auth.js)
        |--> Routes scoped by req.userId
        |--> better-sqlite3 → /var/lib/yenedesk/database.db
                    ^
                    | continuous WAL replication
                    v
            Litestream → Cloudflare R2 bucket

iOS app (App Store / TestFlight)       — Clerk Swift SDK → same /api/* hostname
Telegram bot                            — webhook to api.<domain>; per-user binding
```

## Phased implementation

Each phase is independently testable on the local backend before any cloud
deploy. Phases 1–5 are local code work; phases 6–9 are cloud work.

### Phase 1 — Schema migration to multi-tenant

**Why first:** every later phase depends on rows being scoped by user.

- Add a new versioned migration in [backend/lib/migrations.js](backend/lib/migrations.js)
  using the existing migration pattern (idempotent `ALTER TABLE ADD COLUMN`,
  bump `PRAGMA user_version`).
- Create `users` table keyed on Clerk's user id:
  ```sql
  CREATE TABLE users (
    id TEXT PRIMARY KEY,            -- Clerk user_xxx id
    email TEXT NOT NULL,
    display_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at TEXT
  );
  ```
- Add `user_id TEXT NOT NULL REFERENCES users(id)` to every per-user table
  listed in the change-surface inventory: `notes`, `note_tags`, `note_revisions`,
  `notes_vec_meta`, `tasks`, `ai_conversations`, `ai_messages`, `ai_calls`,
  `message_ingestions`, `finance_categories`, `finance_transactions`,
  `finance_budgets`, `finance_recurring`, `finance_import_batches`,
  `fitness_workouts`, `meal_recipes`, `meal_plans`.
- Leave `scheduler_runs`, `backup_snapshots`, `app_settings` global. Split
  per-user settings into a new `user_settings(user_id, key, value)` later if
  needed (defer).
- Add a `user_telegram_bindings(user_id TEXT, chat_id TEXT, created_at)` table
  (UNIQUE on chat_id).
- One-off backfill: import the existing single-owner data under a synthetic
  `user_id = 'legacy_owner'` so existing tests keep passing. The first real
  Clerk user can claim that data via an admin re-key script later if needed
  (separate task, out of scope).
- Add the corresponding `user_id` index on every per-user table (e.g.
  `idx_notes_user_updated_at (user_id, updated_at)`); drop or rewrite
  indexes that are no longer selective without the user prefix.
- Update [backend/schema.sql](backend/schema.sql) to match (this file is
  authoritative for fresh installs).

### Phase 2 — Backend Clerk integration

- Install `@clerk/backend` in the `@yenedesk/backend` workspace. This package
  exposes `verifyToken()` for JWKS-based JWT verification.
- New file `backend/lib/clerk-auth.js` exporting a middleware that:
  - Reads `Authorization: Bearer <token>` (no cookie path needed — Clerk SDKs
    on web and iOS both send the JWT).
  - Calls `verifyToken(token, { secretKey, issuer })` against Clerk's JWKS.
  - Sets `req.userId = claims.sub` and `req.userEmail = claims.email`.
  - Lazily inserts the user into the `users` table on first sight
    (`INSERT OR IGNORE`).
- Rewrite [backend/lib/auth.js](backend/lib/auth.js) to delegate to
  `clerk-auth.js`. Keep the loopback dev-bypass behind
  `assertSafeDevAuthListen` exactly as it is today.
- Deprecate [backend/lib/session.js](backend/lib/session.js) and the
  cookie/CSRF code in [backend/routes/auth.js](backend/routes/auth.js).
  Replace those endpoints with a single `GET /api/auth/me` that returns
  `{ id, email, display_name }` from `req.userId`. CSRF goes away — Bearer
  tokens carry their own protection.
- Add a `POST /api/webhooks/clerk` route in a new
  `backend/routes/webhooks/clerk.js`, signed-payload verified via
  `svix-libraries` or the helper in `@clerk/backend`. Handle `user.created`,
  `user.updated`, `user.deleted` to keep the local `users` table in sync.
- Environment additions in [backend.env.example](deploy/digitalocean/backend.env.example):
  `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SECRET`,
  `CLERK_JWT_ISSUER`. Remove `ADMIN_PASSWORD`, `SESSION_SECRET`,
  `YENEDESK_DEV_AUTH_BYPASS` (or keep the bypass strictly local).

### Phase 3 — Query layer scoping

**This is the largest mechanical change. ~80 query sites.**

For every backend route file under [backend/routes/](backend/routes), inject
`req.userId` into every SQL statement that touches a per-user table:

- `notes.js`, `journal.js` — every SELECT/INSERT/UPDATE/DELETE adds
  `user_id = ?` to the WHERE clause and to the INSERT column list.
- `tasks.js` — same pattern.
- `finance.js` — covers transactions, categories, budgets, recurring,
  import_batches; the FK from `finance_transactions.category_id` must still
  match the user's own categories (add a join-time predicate).
- `fitness.js`, `meals.js`, `commands.js`, `dashboard.js`, `inbox.js`,
  `export.js`, `backup.js`, `settings.js` — apply the same pattern.
- `ai.js` — `getOrCreateConversation()` (see
  [backend/lib/ai/](backend/lib/ai)) must scope by `(user_id, surface,
  external_key)`; messages cascade.
- The AI agent's tools that read or write workspace data (notes search,
  finance lookup, task create) must receive `userId` from the request scope.
  This propagates through [backend/lib/ai/agent.js](backend/lib/ai/agent.js)
  and tool definitions under `backend/lib/ai/tools/`.
- `notes-search.js` (FTS5) — the MATCH query gets an additional
  `AND notes.user_id = ?` predicate.
- The `sqlite-vec` k-NN query must filter results post-hoc by `user_id`
  (since `vec_search` is unscoped); this means joining
  `notes_vec_meta` → `notes.user_id`.

Pattern to standardize: add a small helper in `backend/lib/db-helpers.js`
that wraps `db.prepare(...).get/all/run` and asserts `userId` is provided.
Mechanical, but the assertion catches missed sites at test time.

Update every Zod validator under [backend/validators/](backend/validators)
that was implicitly single-tenant.

### Phase 4 — Frontend Clerk integration

- Install `@clerk/clerk-react` in the `@yenedesk/frontend` workspace.
- Wrap the app in `<ClerkProvider publishableKey={...}>` in
  [frontend/src/App.jsx](frontend/src/App.jsx) and gate routes with
  `<SignedIn>` / `<SignedOut>` from Clerk.
- Replace [frontend/src/pages/Login.jsx](frontend/src/pages/Login.jsx) with
  Clerk's hosted `<SignIn />` / `<SignUp />` components (or use Clerk's
  pre-built `<UserButton />` for account management). Enable email/password,
  Google, and Sign in with Apple in the Clerk dashboard.
- Update [frontend/src/lib/api.js](frontend/src/lib/api.js):
  - Use `useAuth().getToken()` (or `Clerk.session.getToken()` for non-hook
    callers) and attach `Authorization: Bearer <token>` to every fetch.
  - Remove the CSRF token plumbing — no longer needed with Bearer auth.
- Replace the bespoke `useAuth` hook with Clerk's `useUser()` / `useAuth()`.
- Configure `VITE_CLERK_PUBLISHABLE_KEY` in
  [frontend/.env.example](frontend/.env.example) (new file) and in
  Cloudflare Pages env vars.
- Set `VITE_API_BASE_URL` so the SPA points at `https://api.<domain>` (no
  more same-origin assumption). Update the fetch wrapper accordingly.

### Phase 5 — iOS Clerk integration

- Add the official Clerk Swift SDK via Swift Package Manager to
  `ios/YeneDeskNative.xcodeproj`. (Confirm SDK name on install — Clerk
  ships an official `clerk-ios` SDK; if it's not yet GA on the install date,
  fall back to using Clerk's frontend API directly through
  `ASWebAuthenticationSession`, which is documented in Clerk's iOS guide.)
- Initialize Clerk in
  [ios/YeneDeskNative/YeneDeskNativeApp.swift](ios/YeneDeskNative/YeneDeskNativeApp.swift)
  with the publishable key (compile-time constant; the key is public).
- Add a `Security/KeychainStore.swift` and persist the user session via the
  Clerk SDK (do not roll your own keychain storage for the JWT — let the
  SDK manage refresh).
- Update [ios/YeneDeskNative/Networking/APIClient.swift](ios/YeneDeskNative/Networking/APIClient.swift)
  to await `Clerk.shared.session?.getToken()` and inject
  `Authorization: Bearer <token>` on every request. The existing
  `X-YeneDesk-Client` header stays. Cookie storage stays disabled.
- Update [AppConfiguration.swift](ios/YeneDeskNative/App/AppConfiguration.swift)
  to default to `https://api.<domain>` once the production hostname exists.
  Remove the Tailscale IP default.
- Add Clerk's `<SignIn>` UI as the gating screen in
  [RootView.swift](ios/YeneDeskNative/App/RootView.swift), with
  `<SignedIn>` showing the existing `MainTabView`.
- Enable Sign in with Apple in the Clerk dashboard (Apple's App Store
  guidelines require an Apple-equivalent login when offering Google).
- Update [Info.plist](ios/YeneDeskNative/Info.plist) to remove the broad
  dev ATS exceptions for the production target; keep them only for a debug
  build configuration.

### Phase 6 — Per-user Telegram bindings

- Schema (already in phase 1): `user_telegram_bindings(user_id, chat_id, created_at)`.
- New backend route: `POST /api/integrations/telegram/bind` that:
  - Generates a short-lived signed binding code returned to the web UI.
  - The user sends `/bind <code>` to the bot.
  - Webhook handler in
    [backend/lib/integrations/telegram-service.js](backend/lib/integrations/telegram-service.js)
    matches the code, inserts `(user_id, chat_id)`, replies with confirmation.
- `isAuthorizedUser()` in `telegram-service.js` becomes a lookup:
  `SELECT user_id FROM user_telegram_bindings WHERE chat_id = ?`. If not
  bound, reply with binding instructions instead of silently dropping.
- Every downstream Telegram action (message ingestion, AI agent invocation)
  receives the resolved `user_id` and scopes its writes.
- Add a "Connect Telegram" panel in the frontend Settings page (lists
  bindings, lets user revoke).
- Deprecate the single `TELEGRAM_ALLOWED_USER_ID` env var; keep
  `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET`.

### Phase 7 — Cloud deploy on the existing droplet

- On the DigitalOcean droplet, run
  [deploy/digitalocean/bootstrap-server.sh](deploy/digitalocean/bootstrap-server.sh)
  if not already done. Verify nginx, systemd, and unprivileged user are in
  place.
- Drop the new production `backend.env` (root-owned, `chmod 600`) with the
  Clerk keys + DB path + AI keys.
- Install `cloudflared` and configure
  [deploy/digitalocean/cloudflared-config.yml](deploy/digitalocean/cloudflared-config.yml)
  to route `api.<domain>` → `127.0.0.1:3010`. Register the tunnel as a
  systemd service (`cloudflared service install`).
- Install Litestream:
  ```yaml
  # /etc/litestream.yml
  dbs:
    - path: /var/lib/yenedesk/database.db
      replicas:
        - type: s3
          endpoint: https://<account>.r2.cloudflarestorage.com
          bucket: yenedesk-backups
          access-key-id: <r2 access key>
          secret-access-key: <r2 secret>
          encryption-key: <age key>   # at-rest encryption
  ```
  Enable `litestream.service`. Smoke test: `litestream restore -o /tmp/test.db
  /var/lib/yenedesk/database.db` and `sqlite3 /tmp/test.db ".tables"`.
- Update `docker-compose.yml` so the `ops-dashboard` service is **not** in
  any profile used on the droplet (it stays a dev-only `local`/`ops`
  profile). Production deploy uses only the `backend` service (or, simpler,
  the existing systemd `yenedesk-backend.service` without Docker).
- Deploy the React SPA to Cloudflare Pages:
  ```
  Project: yenedesk-web
  Build command: npm -w @yenedesk/frontend run build
  Output dir: frontend/dist
  Env vars: VITE_CLERK_PUBLISHABLE_KEY, VITE_API_BASE_URL
  ```
  Add the custom domain `app.<domain>`.
- In the Clerk dashboard:
  - Allow origins `https://app.<domain>` and the iOS bundle id.
  - Enable Email/Password, Google OAuth, Sign in with Apple.
  - Configure the JWT template (default `__session` template is fine for
    `@clerk/backend.verifyToken`).
  - Add the webhook endpoint `https://api.<domain>/api/webhooks/clerk` with
    signing secret matching `CLERK_WEBHOOK_SECRET`.
- Point the Telegram webhook at `https://api.<domain>/api/integrations/telegram/webhook`
  using `npm -w @yenedesk/backend run telegram:set-webhook`.

### Phase 8 — Documentation refresh

Update every doc that currently says "single-owner" / "personal" /
"owner-only" / "single user". Confirmed list to refresh:

- [README.md](README.md) — overall description, env var list, quick start.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — system map, auth section,
  Desk Chat section (Desk Chat is now per-user, not per-device).
- [backend/README.md](backend/README.md) — auth assumptions and env vars.
- [frontend/README.md](frontend/README.md) — Clerk integration notes.
- [ios/README.md](ios/README.md) — Clerk Swift SDK setup, no more Tailscale
  IP default.
- [deploy/README.md](deploy/README.md) — Cloudflare Pages step, Litestream,
  no ops-dashboard in production.
- [docs/LOCAL-RUNBOOK.md](docs/LOCAL-RUNBOOK.md), [docs/VERIFICATION.md](docs/VERIFICATION.md)
  — local Clerk dev keys, how to test multi-user locally.

### Phase 9 — Security hardening and launch verification

- `NODE_ENV=production`, dev-bypass refused (existing
  `assertSafeDevAuthListen` already enforces this).
- Add `Content-Security-Policy` header alongside the existing
  `X-Content-Type-Options` / `X-Frame-Options` / `Referrer-Policy` in
  [backend/server.js](backend/server.js). `connect-src` must include the
  Clerk frontend API host.
- Tighten the per-route rate limiter on
  `POST /api/webhooks/clerk` (Svix already does retry — be lenient) and on
  `POST /api/integrations/telegram/webhook` (rely on the existing
  `TELEGRAM_WEBHOOK_SECRET`).
- Run [deploy/digitalocean/verify.sh](deploy/digitalocean/verify.sh) after
  cutover.
- Litestream backup-then-restore drill end-to-end.
- Two manual end-to-end tests: (a) sign up a fresh user on web, create a
  note, sign in on iOS with the same account, confirm the note appears;
  (b) bind Telegram on the new account and confirm a message ingests under
  that user only.

## Key files and patterns

| Area | File(s) | Change |
|---|---|---|
| Schema | [backend/schema.sql](backend/schema.sql), [backend/lib/migrations.js](backend/lib/migrations.js) | Add `users` + `user_telegram_bindings` + `user_id` on ~16 tables |
| Auth | new [backend/lib/clerk-auth.js](backend/lib/clerk-auth.js), [backend/lib/auth.js](backend/lib/auth.js), [backend/routes/auth.js](backend/routes/auth.js); deprecate [backend/lib/session.js](backend/lib/session.js) | Replace cookie/CSRF with Clerk JWT verification |
| Webhook | new [backend/routes/webhooks/clerk.js](backend/routes/webhooks/clerk.js) | Sync Clerk users → local `users` table |
| Query scoping | every file in [backend/routes/](backend/routes), every tool in [backend/lib/ai/](backend/lib/ai) | Add `WHERE user_id = ?` and `userId` parameter threading |
| FTS5 + vec scoping | [backend/lib/notes-search.js](backend/lib/notes-search.js) | Filter MATCH and vec results by `user_id` |
| Frontend auth | [frontend/src/App.jsx](frontend/src/App.jsx), [frontend/src/pages/Login.jsx](frontend/src/pages/Login.jsx), [frontend/src/lib/api.js](frontend/src/lib/api.js), all hooks under [frontend/src/hooks/](frontend/src/hooks) | `ClerkProvider`, `<SignIn>`, Bearer token via `getToken()` |
| iOS auth | [ios/YeneDeskNative/YeneDeskNativeApp.swift](ios/YeneDeskNative/YeneDeskNativeApp.swift), [ios/YeneDeskNative/Networking/APIClient.swift](ios/YeneDeskNative/Networking/APIClient.swift), [ios/YeneDeskNative/App/AppConfiguration.swift](ios/YeneDeskNative/App/AppConfiguration.swift), [ios/YeneDeskNative/App/RootView.swift](ios/YeneDeskNative/App/RootView.swift) | Add Clerk Swift SDK, gate UI with `<SignedIn>`, inject Bearer |
| Telegram per-user | [backend/lib/integrations/telegram-service.js](backend/lib/integrations/telegram-service.js), new bind endpoint in [backend/routes/integrations.js](backend/routes/integrations.js) | Replace `TELEGRAM_ALLOWED_USER_ID` with `user_telegram_bindings` lookup |
| Deploy assets | [deploy/digitalocean/backend.env.example](deploy/digitalocean/backend.env.example), [deploy/digitalocean/cloudflared-config.yml](deploy/digitalocean/cloudflared-config.yml), new `litestream.yml` and `litestream.service`, [docker-compose.yml](docker-compose.yml) | Add Clerk env, ensure ops-dashboard excluded from prod, add Litestream sidecar |
| Docs | files in [docs/](docs), per-workspace READMEs, root [README.md](README.md) | Remove single-owner language; document multi-user signup + Clerk |

## Reused existing utilities

- The existing migration runner pattern in
  [backend/lib/migrations.js](backend/lib/migrations.js) (idempotent ALTERs
  + `PRAGMA user_version`) is the right place to add the multi-tenant
  migration steps — do not invent a new mechanism.
- The existing `errorHandler` + `requestIdMiddleware` + Pino logger plumbing
  in [backend/server.js](backend/server.js) stays unchanged.
- The existing Zod validators under [backend/validators/](backend/validators)
  pattern is reused for the new bind endpoint and webhook payload schemas.
- [deploy/digitalocean/yenedesk-backend.service](deploy/digitalocean/yenedesk-backend.service)
  and the watchdog timer are reused as-is; only the env file content
  changes.
- [deploy/digitalocean/sqlite-backup.js](deploy/digitalocean/sqlite-backup.js)
  is kept as a weekly belt-and-suspenders dump on top of Litestream;
  re-point its target to the same R2 bucket.

## Verification

End-to-end checks, in order:

1. **Local backend after Phase 1–3:** `npm -w @yenedesk/backend test` — all
   existing tests must keep passing under the legacy_owner backfill row.
   Add new tests covering: (a) cross-user data isolation — userA cannot
   read userB's notes/tasks/finance; (b) FTS5 + `sqlite-vec` queries are
   user-scoped; (c) Clerk JWT verification rejects bad signatures and
   expired tokens; (d) the webhook handler is idempotent.
2. **Local frontend after Phase 4:** `npm -w @yenedesk/frontend test` and
   `npm -w @yenedesk/frontend run dev`. Sign up two users in Clerk's dev
   mode, confirm UI swaps to signed-in state, confirm requests include the
   Bearer token (DevTools → Network), confirm data isolation visually.
3. **Local iOS after Phase 5:** run the `YeneDeskNative` scheme against the
   local backend; sign in with both test users; confirm separate data and
   that the Bearer token is sent (use `Charles` or `mitmproxy` if needed).
4. **Telegram after Phase 6:** bind two test users to two different
   Telegram chat ids; send a message from each; confirm ingestion lands
   under the correct user only.
5. **After Phase 7 cutover:**
   - `curl https://api.<domain>/api/health` → 200
   - `curl -H "Authorization: Bearer <bad>" https://api.<domain>/api/notes`
     → 401
   - Litestream drill: stop backend, `litestream restore -o /tmp/r.db
     s3://yenedesk-backups/database.db`, diff size and table counts.
   - Web app at `https://app.<domain>` can sign up a new user and create a
     note.
   - iOS production build pointed at `https://api.<domain>` works.
   - Run [deploy/digitalocean/verify.sh](deploy/digitalocean/verify.sh).

## Open risks and unknowns

- **Clerk Swift SDK maturity:** confirm at install time that the official
  Clerk iOS SDK supports the flows needed (email/password, Google, Apple,
  session refresh). Fallback path: use
  `ASWebAuthenticationSession` with Clerk's hosted sign-in URL and parse the
  callback — Clerk documents this fallback.
- **`sqlite-vec` user scoping cost:** the extension's k-NN call returns
  global neighbors; post-filtering by `user_id` may need over-fetching to
  guarantee `k` per-user results. Acceptable while data is small;
  re-evaluate if any user accumulates many thousands of notes.
- **Legacy data backfill:** the `legacy_owner` row makes existing tests
  pass but is not the same as a "first real user inherits the data" flow.
  If the owner wants their own data carried into their Clerk account,
  write a one-off `scripts/claim-legacy.js` that takes a target user id
  and updates `user_id` across all tables in a transaction.
- **Postgres temptation:** SQLite is the right call at this scale, but if
  the app crosses ~50 concurrent active writers or needs horizontal scale,
  the migration target (Neon + `pgvector` + `tsvector`) is a known but
  large project. Defer until metrics justify it.
- **Ops-dashboard authentication:** since it's dev-only, keep it behind
  `127.0.0.1` + Tailscale; it must not be exposed through the public
  tunnel. Confirm `docker-compose.yml` profiles enforce this.
- **Clerk pricing changes:** Clerk has changed pricing before. Mitigation:
  the JWT-based integration is portable — switching to Better Auth or
  Auth0 later means rewriting the auth middleware and frontend wrappers,
  not the data model.

## Cost summary

| Item | Cost |
|---|---|
| DigitalOcean droplet (existing) | already paying |
| Cloudflare Tunnel | free |
| Cloudflare Pages | free |
| Cloudflare R2 (10 GB / 1M ops/mo free) | $0 expected |
| Litestream | free, open source |
| Clerk (≤10k MAU) | free |
| Domain (existing) | already paying |
| Resend / email | not needed — Clerk handles auth emails on its free tier |

Expected new spend over today: **$0** while under Clerk's 10k-MAU cap and
R2's 10 GB free tier.

## Recommended order of execution

1. Phases 1–3 locally on a feature branch — pure backend, no UI changes
   visible yet. Land as one PR or a tight series.
2. Phase 4 locally — frontend behind a feature flag if needed.
3. Phase 5 — iOS on TestFlight only.
4. Phase 6 — Telegram bindings.
5. Phase 7 — production deploy.
6. Phases 8–9 — docs and hardening alongside or after cutover.
