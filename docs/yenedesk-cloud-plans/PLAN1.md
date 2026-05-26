# YeneDesk Cloud, Auth, Sync, And Multi-User Migration Plan

## Summary

Build YeneDesk as a public multi-user app using the existing DigitalOcean Droplet for the always-on Express backend, Supabase for unified Auth + Postgres, Cloudflare for DNS/Tunnel, and Cloudflare R2 for encrypted backups.

Core decisions locked:
- Backend hosting: existing DigitalOcean Droplet.
- Auth: Supabase Auth with email/password + Google OAuth for web and iOS.
- iOS auth model: Supabase user session/JWT, not shared `API_KEY` and not custom per-device API tokens.
- Database: migrate from local SQLite to Supabase Postgres.
- Sync model: server-authoritative data sync through the existing API; iOS keeps offline read cache, not local-first write sync in v1.
- Exposure: public product app and API, open signup enabled.
- Ops dashboard: exclude from public deployment; keep dev-only.
- Backups: Cloudflare R2 Standard private bucket, encrypted backup objects, free-tier friendly.
- Legacy SQLite data: one-time migration into a designated owner account, plus keep encrypted SQLite/R2 backup as rollback archive.

## Key Changes

### Public Architecture

- Serve the web app at `https://app.<domain>`.
- Serve the API at `https://api.<domain>`.
- Route traffic through Cloudflare DNS/Tunnel or HTTPS reverse proxy on the Droplet.
- Run only the production backend on the Droplet; do not deploy `ops-dashboard`.
- Keep `/api/health` and `/api/ready` public but low-detail; all product routes require Supabase JWT.

### Authentication

- Add Supabase Auth as the only product auth system.
- Enable email/password signup/login and Google OAuth in Supabase.
- Web stores Supabase session client-side and sends `Authorization: Bearer <access_token>` to the Express API.
- iOS uses `supabase-swift`, stores session securely in Keychain, and sends the same bearer token to the API.
- Deprecate current admin password/session auth for product routes.
- Keep `API_KEY` only for internal server-to-server jobs if needed, never for iOS users.
- Add a `profiles` table keyed by `auth.users.id`.
- Add optional `user_devices` table for device metadata and future revoke/audit, but not for primary auth.

### Database

- Create Supabase Postgres schema equivalent to the current SQLite schema.
- Add `owner_id uuid not null references auth.users(id)` to all user-owned tables.
- Convert SQLite-specific features:
  - `INTEGER PRIMARY KEY AUTOINCREMENT` to identity/bigint.
  - `datetime('now')` to `now()`.
  - SQLite FTS to Postgres full-text search.
  - `sqlite-vec` to deferred `pgvector` support only if semantic search is actively used.
- Enforce row ownership in the backend on every query and mutation.
- Enable RLS on all user-owned tables with policies scoped to `auth.uid()`, even if the backend normally accesses via service role.

### Backend

- Replace `better-sqlite3` runtime access with async Postgres access through `pg`.
- Add Supabase JWT verification middleware using Supabase JWKS.
- Set `req.user = { id, email, authProvider }` after JWT verification.
- Update all route families to filter by `owner_id`.
- Keep AI, Telegram, scheduler, import/export, and backup logic inside the Express backend.
- Make Telegram captures assign to a configured owner account initially; multi-user Telegram linking can be a later feature.

### Frontend

- Replace current `/api/auth/login` password screen with Supabase email/password + Google login.
- Keep route gating, but base auth state on Supabase session.
- Change API fetch wrapper to attach bearer token and remove CSRF dependency for bearer-token API calls.
- Update docs/UI copy from “single-owner workspace” to “multi-user private workspace”.

### iOS

- Add Supabase Swift package.
- Add login screen supporting email/password and Google.
- Store Supabase session in Keychain.
- Attach `Authorization: Bearer <access_token>` in `APIClient`.
- Keep SwiftData `OfflineCache` for cached GET responses.
- Change default backend URL from local Tailscale HTTP to `https://api.<domain>`.
- Keep local HTTP override only for development builds.

### Backups And Migration

- Before migration, create an encrypted SQLite backup using the current backup flow.
- Upload encrypted legacy backup to private Cloudflare R2 Standard bucket.
- Create a migration script that:
  - Reads current SQLite DB.
  - Creates or uses a designated owner Supabase user.
  - Inserts all existing rows with that user’s `owner_id`.
  - Preserves IDs where practical.
  - Verifies row counts per table.
- Add scheduled encrypted Postgres backups from the Droplet to R2 using `pg_dump` plus compression/encryption.
- Configure R2 lifecycle retention, for example daily backups retained 14 days and weekly backups retained 8 weeks.

## Phase Plan

### Phase 1: Cloud Architecture Decision

- Document final stack in project docs:
  - DigitalOcean Droplet for backend.
  - Supabase Auth/Postgres.
  - Cloudflare DNS/Tunnel.
  - R2 backups.
  - Public product app/API.
  - Ops dashboard excluded.
- Define production domains:
  - `app.<domain>` for React app.
  - `api.<domain>` for Express API.
  - Optional `auth.<domain>` if using Supabase custom auth domain later.
- Define launch mode as public multi-user signup.

### Phase 2: Supabase Project And Auth Setup

- Create Supabase project.
- Enable email/password auth.
- Configure Google OAuth provider.
- Add web redirect URLs:
  - `https://app.<domain>/auth/callback`
  - local dev callback.
- Add iOS redirect URL scheme.
- Create `profiles` and optional `user_devices` schema.
- Add backend JWT verification middleware.
- Update docs for public user signup and account model.

### Phase 3: Online Database Setup

- Create Postgres migrations for all existing SQLite tables.
- Add `owner_id` to user-owned tables.
- Add indexes for common owner-scoped queries:
  - `(owner_id, updated_at)`
  - `(owner_id, due_date)`
  - `(owner_id, date)`
  - `(owner_id, created_at)`
- Add RLS policies for owner-only access.
- Add Postgres full-text search for notes.
- Keep semantic search disabled until `pgvector` is explicitly needed.

### Phase 4: Backend Data Access Refactor

- Introduce a Postgres DB module using `pg`.
- Refactor route modules from sync SQLite calls to async Postgres queries.
- Apply `owner_id = req.user.id` to all product data reads/writes.
- Preserve API response shapes so frontend and iOS changes stay small.
- Keep current route URLs stable under `/api/*`.
- Retire product session/CSRF auth after bearer-token auth is working.
- Keep dev bypass only for local development and clearly document it as unsafe for production.

### Phase 5: Data Migration And Backup

- Generate encrypted SQLite backup before migration.
- Upload backup to R2 private bucket.
- Run SQLite-to-Postgres migration into the designated owner account.
- Verify row counts and spot-check:
  - notes and tags
  - tasks and recurrence
  - finance categories/transactions/budgets/recurring
  - fitness workouts
  - meals
  - AI conversations/messages
  - settings
- Keep migration script idempotent for dry-run/retry.
- Freeze old SQLite DB as fallback archive after successful cutover.

### Phase 6: Web Deployment

- Build frontend as static Vite app.
- Deploy static files using either the existing nginx-on-Droplet path or Cloudflare Pages.
- Recommended for simplicity with existing Droplet: serve frontend from nginx on the Droplet first.
- Configure Cloudflare DNS/Tunnel or HTTPS reverse proxy for `app.<domain>` and `api.<domain>`.
- Set backend environment variables on the Droplet, not in repo files.
- Run production smoke checks:
  - signup
  - login
  - Google login
  - create/read/update/delete note
  - create/read/update/delete task
  - logout
  - denied unauthenticated API request

### Phase 7: iOS Integration

- Add Supabase Swift package.
- Add email/password and Google sign-in flow.
- Store Supabase session in Keychain.
- Attach bearer token on all API requests and SSE chat requests.
- Keep offline cache behavior unchanged for GET fallback.
- Update setup/settings UI to default to production API URL.
- Keep local backend configuration behind development-only affordance.

### Phase 8: Security Hardening

- Enforce HTTPS only for production web and iOS.
- Add strict CORS for `https://app.<domain>` and local dev origins only.
- Add stronger public rate limits for:
  - auth-related backend routes
  - AI routes
  - import routes
  - Telegram webhook
- Keep Telegram webhook secret validation.
- Ensure no service-role key is available to frontend or iOS.
- Add R2 bucket private access only; no public bucket.
- Add backup encryption before upload.
- Add security docs explaining:
  - public signup model
  - per-user data isolation
  - secret handling
  - backup retention
  - local dev bypass restrictions

### Phase 9: Testing And Launch

- Backend tests:
  - unauthenticated product requests are rejected
  - valid Supabase JWT succeeds
  - user A cannot access user B data
  - all major route families enforce `owner_id`
  - migration count checks pass
- Frontend tests:
  - unauthenticated users see login
  - email/password auth flow
  - Google auth callback handling
  - bearer token sent on API calls
- iOS tests:
  - APIClient attaches bearer token
  - 401 forces signed-out state
  - cached GET fallback still works
  - production HTTPS validation works
- Launch checklist:
  - Supabase Auth configured
  - Google consent screen configured
  - Droplet env vars set
  - R2 backup upload verified
  - DB migration verified
  - public signup tested
  - old SQLite archived

## Public Interfaces And Env Vars

### Backend env

```text
NODE_ENV=production
HOST=127.0.0.1
PORT=3010
TRUST_PROXY=1
DATABASE_URL=
SUPABASE_URL=
SUPABASE_JWKS_URL=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_JWT_AUDIENCE=authenticated
FRONTEND_URL=https://app.<domain>
APP_BASE_URL=https://api.<domain>
R2_ENDPOINT=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BACKUP_BUCKET=
BACKUP_ENCRYPTION_PASSPHRASE=
AI_PROVIDER=
AI_MODEL=
AI_API_KEY=
TELEGRAM_BOT_TOKEN=
TELEGRAM_ALLOWED_USER_ID=
TELEGRAM_WEBHOOK_SECRET=
```

### Frontend env

```text
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_API_BASE_URL=https://api.<domain>
```

### iOS config

```text
SUPABASE_URL
SUPABASE_ANON_KEY
API_BASE_URL=https://api.<domain>
GOOGLE_IOS_CLIENT_ID
GOOGLE_WEB_CLIENT_ID
```

## Test Cases And Acceptance Criteria

- A new user can sign up on web with email/password and create private data.
- The same user can sign in on iOS and see the same data.
- A user can sign in with Google on web and iOS.
- User A cannot access User B’s notes/tasks/finance data by guessing IDs.
- Existing SQLite data appears only under the designated migrated owner account.
- API rejects missing, expired, or invalid bearer tokens.
- iOS no longer requires a shared `API_KEY`.
- R2 receives encrypted backup objects and restore procedure is documented.
- Ops dashboard is not reachable from the public domain.
- Documentation no longer describes YeneDesk as single-owner-only.

## Assumptions

- Supabase Free is acceptable for initial Auth/Postgres limits; upgrade to Supabase Pro only when DB size, backups, or usage requires it.
- Cloudflare R2 Standard is the backup target because its free tier includes 10 GB-month storage, 1M Class A operations, 10M Class B operations, and free egress.
- The existing DigitalOcean Droplet has enough CPU/RAM for the Node backend after moving DB storage to Supabase.
- Existing SQLite data belongs to one initial owner account.
- Public multi-user signup is desired, but Telegram capture remains single-owner/admin-linked in the first launch.
- True offline write sync is out of scope for this phase; iOS uses online writes plus cached reads.
