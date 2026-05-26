# YeneDesk Public Cloud Launch Plan

## Summary
Use **PLAN1 as the base**, but revise it for the launch decisions and repo facts:

- Use **Supabase Auth + Supabase Postgres** for the public multi-user product.
- Launch with **email/password only**; Google is deferred.
- Use **Supabase Free beta**, **Resend SMTP**, and **Cloudflare Turnstile**.
- Host the web app and API on the existing droplet/domain, publicly reachable, not Tailscale-only.
- Do **not** migrate the existing `database.db`; launch starts with a fresh Postgres schema.
- AI and per-user Telegram binding ship in v1.
- Exclude file uploads, finance import, backup/export product UI, public App Store release, offline writes, and production ops dashboard.

Baseline verified: frontend tests passed `39 files / 178 tests`, frontend production build passed, backend suite is clean except sandbox-only localhost bind; the isolated `tests/http-client.test.js` passed outside the sandbox.

## Review Outcome
- PLAN1 is the selected direction, but remove its legacy SQLite migration/R2 backup work for v1 because existing data migration and backup/export are out of scope.
- PLAN2 is lower regression risk because it keeps SQLite, but it conflicts with the chosen Supabase/Postgres direction and its Cloudflare Pages suggestion conflicts with “hosted on existing droplet.”
- Current repo impact is high: backend is synchronous `better-sqlite3`, product routes assume one owner, web auth is session/CSRF, iOS sends no bearer token, and Telegram is gated by one `TELEGRAM_ALLOWED_USER_ID`.

## Public Interfaces
- All product API routes require `Authorization: Bearer <Supabase access_token>`.
- Keep `/api/health` and `/api/ready` public and low-detail.
- Replace product cookie/session auth with `GET /api/auth/me`.
- Add Telegram user routes:
  - `POST /api/integrations/telegram/bind/start`
  - `GET /api/integrations/telegram/bindings`
  - `DELETE /api/integrations/telegram/bindings/:id`
  - `POST /api/integrations/telegram/webhook` remains public but requires Telegram secret header.
- Disable or hide v1-out-of-scope product routes/UI for backup/export and finance import.

## Implementation Changes
- Supabase setup:
  - Create project on Free beta, enable email/password, require email confirmation.
  - Configure Resend SMTP for auth emails and Turnstile for signup/reset abuse protection.
  - Do not enable Google in v1; if Google is later added to iOS, add Apple-equivalent login to satisfy Apple login-service review rules.
- Postgres data model:
  - Create fresh migrations for all current product tables with `owner_id uuid not null references auth.users(id)`.
  - Add `profiles`, `user_settings`, `telegram_bindings`, and short-lived hashed `telegram_bind_codes`.
  - Keep backend-global config separate from per-user settings; remove admin password/session storage from product auth.
  - Replace SQLite FTS with Postgres full-text indexes; defer `pgvector` unless semantic search is explicitly needed for launch.
- Backend:
  - Add async Postgres data layer using `pg`, convert route handlers and AI/integration helpers from sync SQLite to async SQL.
  - Verify Supabase JWTs via JWKS, set `req.user = { id, email }`, and require explicit owner scoping in every product query.
  - Use a least-privilege DB role; never expose service-role keys to frontend/iOS.
  - Thread `owner_id` through AI conversations, messages, calls, query tools, staged ingestions, and scheduler-created user data.
- Web:
  - Add `@supabase/supabase-js`.
  - Replace custom `AuthProvider` login/session/CSRF flow with Supabase session state.
  - Build signup, email verification, login, reset password, logout, and “check your email” states.
  - Attach bearer tokens in `frontend/src/lib/api.js` using `VITE_API_BASE_URL`.
  - Add Turnstile token to signup/reset flows.
- iOS:
  - Add Supabase Swift package.
  - Add email/password signup/login/reset gating before `MainTabView`.
  - Store sessions securely, handle auth callback URLs, and attach bearer tokens in `APIClient` including SSE chat.
  - Default production API URL to `https://api.<domain>`; keep local HTTP only for debug/dev.
  - Preserve existing SwiftData offline GET cache; no offline writes.
- Telegram:
  - Replace `TELEGRAM_ALLOWED_USER_ID` with per-user binding.
  - User starts binding in Settings, receives a short code, sends `/bind <code>` to the bot.
  - Webhook resolves Telegram chat to `owner_id`; unbound users receive binding instructions.
  - Confirmation callbacks must verify the ingestion belongs to the bound user.
- Deployment:
  - Use droplet nginx/systemd path from `deploy/digitalocean`.
  - Serve web at `https://app.<domain>` and API at `https://api.<domain>`.
  - Update Cloudflare DNS/Tunnel or reverse proxy for both hosts.
  - Keep `ops-dashboard` dev-only and not reachable from public domains.

## Test Plan
- Backend:
  - Add Postgres integration test harness with isolated schemas.
  - Test Supabase JWT success/failure, expired tokens, wrong audience, and unauthenticated rejection.
  - Add cross-user isolation tests for notes, tasks, finance, fitness, meals, inbox, settings, AI conversations, and search.
  - Test Telegram binding, revoke, unbound webhook behavior, and callback owner checks.
  - Test AI tools only read/write the authenticated owner’s data.
  - Test disabled v1 routes for backup/export and finance import.
- Frontend:
  - Update auth tests for signup/login/logout/reset, verification states, Turnstile token handling, and bearer-token API calls.
  - Verify no Google button appears in v1.
  - Run `npm -w @yenedesk/frontend test` and `npm -w @yenedesk/frontend run build`.
- iOS:
  - Add tests that `APIClient` attaches bearer tokens, 401 signs out, SSE includes auth, HTTPS production URL is enforced, and cached GET fallback still works.
  - Run `YeneDeskNativeTests` through Xcode/TestFlight validation.
- Launch smoke:
  - Public signup receives Resend email.
  - Login works on web and iOS with the same account.
  - User A cannot access User B data by guessed IDs.
  - AI ask works on web/iOS.
  - Telegram bind, capture, preview, confirm, and revoke work per user.
  - `/api/health` works publicly; protected API without token returns 401.

## Assumptions And Sources
- Supabase Free beta is accepted with known limits; upgrade to Pro before a broader production launch if reliability/backups/log retention become non-negotiable.
- Resend is the auth-email provider; Turnstile is the CAPTCHA provider.
- Existing `database.db` is left untouched and not imported.
- Sources checked: [Supabase pricing](https://supabase.com/pricing), [Supabase password auth](https://supabase.com/docs/guides/auth/passwords), [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Supabase CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha), [Supabase Swift auth](https://supabase.com/docs/reference/swift/auth-api), [Resend pricing](https://resend.com/docs/knowledge-base/what-is-resend-pricing), and [Apple login services guideline](https://developer.apple.com/app-store/review/guidelines/).
