# Public Cloud Launch Implementation Plan

## Release Gates

Public production traffic is blocked until every P0 goal passes. TestFlight or App Store distribution is blocked until all iOS release-safety goals pass. Scale-up beyond a controlled beta is blocked until all P1 goals pass. P2 items may ship after launch only when they are documented, risk-accepted, and tracked.

## P0 — Public Launch Blockers

### 1. Produce a clean, reproducible deployment

**Goal:** A fresh checkout can install, build, migrate, deploy, and start the cloud stack without manual dependency repair.

**Implementation:**

- Regenerate and commit backend and frontend lockfiles after adding all cloud dependencies, including PostgreSQL, JWT/JWKS, and Supabase client packages.
- Add CI jobs that run the same install commands used by production deployment.
- Add a clean-checkout smoke deploy path that validates backend startup, frontend build, migrations, systemd unit rendering, nginx config validation, and health/readiness checks.
- Ensure deployment scripts fail on missing placeholders, invalid SSL mode, missing production secrets, stale tunnel placeholders, and both development-auth-bypass variable names.
- Make production startup fail if the app falls back to SQLite in cloud mode.

**Verification:**

- `npm ci --omit=dev` passes in `backend` from a clean checkout.
- `npm ci` and the production frontend build pass from a clean checkout.
- Production deploy script completes without modifying any lockfile.
- CI fails if `package.json` and lockfiles drift.
- A newly provisioned environment reaches healthy readiness without SQLite fallback.

### 2. Establish a safe production database role model

**Goal:** Production database access cannot bypass tenant isolation by accident, and the documented DSN matches the actual database role design.

**Implementation:**

- Choose one production role strategy:
  - Make `yenedesk_api` a real `LOGIN` role with `NOBYPASSRLS`, no superuser privileges, and only the required grants; or
  - Use a separate login role that immediately `SET ROLE yenedesk_api` before application queries.
- Remove or update examples that show a `NOLOGIN` role as the DSN user.
- Add startup checks that fail production boot unless:
  - The effective API role is the expected role.
  - The role is not superuser.
  - The role does not have `BYPASSRLS`.
  - The role is not relying on table-owner bypass for tenant tables.
  - `user_secrets` access works only through the intended backend policy.
- Add readiness checks that perform a real RLS probe, not only a database ping.
- Add documentation for how the production role and password are created, rotated, and verified.

**Verification:**

- Connecting with the documented `DATABASE_URL` succeeds.
- Connecting as `postgres`, `service_role`, any superuser, or any `BYPASSRLS` role fails startup.
- A role without `LOGIN` is never shown as a DSN user.
- Cross-user read, write, update, delete, and relationship-reference attempts fail.
- CI includes an integration test with two users proving user A cannot access user B’s notes, tasks, finance rows, AI history, Telegram bindings, encrypted secrets, or ingestions.

### 3. Complete tenant-safe relational integrity

**Goal:** Every row relationship is tenant-scoped at both the database and application layers.

**Implementation:**

- Add tenant-scoped composite keys and foreign keys for every relationship that currently references another tenant-owned table by ID only.
- Cover at least:
  - Finance transaction category.
  - Finance budget category.
  - Finance recurring category.
  - Task parent task.
  - Meal-plan recipe.
  - Any note, task, project, inbox, AI-ingestion, or generated-action relationship that accepts a related ID from a client or AI tool.
- Add route-level validation for every related ID before insert or update.
- Add migration cleanup that identifies existing cross-owner or orphaned references and either rejects the migration or repairs the rows safely.
- Add negative tests that attempt to create a user-owned row referencing another user’s related row.

**Verification:**

- All tenant-owned foreign-key relationships include `owner_id` in the constraint or have an equivalent database-enforced tenant check.
- Attempts to reference another owner’s related row fail before commit.
- Delete and update behavior cannot be blocked or distorted by another tenant’s row.
- Tests cover tasks, finance, meal planning, notes, ingestions, and AI-generated mutations.

### 4. Make Telegram webhooks fail closed

**Goal:** No unauthenticated or spoofed Telegram update can reach user data, AI execution, ingestion confirmation, or Telegram replies.

**Implementation:**

- Require a strong `TELEGRAM_WEBHOOK_SECRET` in production whenever Telegram webhooks are enabled.
- Reject the webhook route with `503` or fail startup/readiness if the secret is missing.
- Always verify `X-Telegram-Bot-Api-Secret-Token` before parsing or acting on webhook payloads.
- Add route-specific rate limiting for Telegram webhooks.
- Add per-chat and per-user abuse limits.
- Prefer per-bot or per-binding webhook secrets derived from an HMAC key rather than one global shared secret for all bots.
- Log diagnostic context without logging bot tokens, webhook secrets, BYOK secrets, bearer tokens, or full private message payloads.

**Verification:**

- Production boot fails when Telegram is enabled and the webhook secret is empty.
- Webhook requests without the secret header are rejected.
- Webhook requests with the wrong secret header are rejected.
- Webhook requests with a valid secret but unknown chat binding do not run AI or mutate data.
- Rejected webhook attempts are rate-limited and logged safely.

### 5. Make ingestion confirmation atomic and single-use

**Goal:** A generated ingestion can be applied at most once, only while pending, only before expiry, and only for the correct owner/chat context.

**Implementation:**

- Move the pending/unexpired state gate inside the same database transaction that applies the mutation.
- Use a single conditional transition such as `pending -> applying -> applied`, guarded by `status = 'pending'` and `expires_at > now()`.
- Return `409 Conflict` for expired, already-applied, cancelled, or concurrently claimed ingestions.
- Lock the ingestion row before applying generated actions.
- Make Telegram callback data tamper-resistant with a nonce or MAC.
- Keep chat binding verification for Telegram callbacks.
- Ensure destructive generated actions require the same single-use gate as additive actions.

**Verification:**

- Double-clicking web confirmation applies once.
- Replaying the same Telegram callback applies once.
- Concurrent confirmation requests result in exactly one success and all others returning `409`.
- Expired ingestions cannot be applied.
- Cancelled ingestions cannot be applied.
- Tests prove no duplicate tasks, transactions, deletes, edits, or replies are produced under replay or race conditions.

### 6. Block unintended direct origin access

**Goal:** The origin cannot be reached in a way that bypasses the intended edge, tunnel, TLS, WAF, or rate-limit posture.

**Implementation:**

- Decide and document the ingress model:
  - **Tunnel-only:** bind nginx tunnel vhosts to loopback or firewall public `80/443`; allow outbound tunnel traffic only.
  - **Direct-public:** configure public TLS, HSTS, WAF/rate rules, and monitoring intentionally.
- For tunnel-only deployment, add a DigitalOcean Cloud Firewall or host firewall that blocks public inbound `80/443`.
- Restrict SSH to controlled sources.
- Add automated checks to confirm the public droplet IP does not serve the app/API when tunnel-only mode is selected.
- Keep nginx and Cloudflare configuration aligned with the chosen model.

**Verification:**

- Public droplet IP does not respond on `80/443` in tunnel-only mode.
- App and API remain reachable through the configured Cloudflare hostname.
- Firewall rules are created by infrastructure scripts, not only by manual operator action.
- SSH access is limited to documented operator sources.

### 7. Define and implement the Desk Chat API contract

**Goal:** Web and iOS Desk Chat behave correctly in cloud mode.

**Implementation:**

- Choose one contract:
  - `/api/ai/ask` supports SSE when `Accept: text/event-stream` is sent and JSON otherwise; or
  - `/api/ai/ask` is JSON-only and both clients explicitly fall back to non-streaming cloud behavior.
- Align frontend and iOS clients with that contract.
- Add content-type based fallback handling so a JSON response cannot hang an SSE parser.
- Add timeout and error UX for model/provider failures.
- Add tests for token events, tool-call events, done events, provider errors, and non-streaming fallback.

**Verification:**

- Web cloud chat returns a visible answer.
- iOS cloud chat returns a visible answer.
- SSE clients receive `token`, `tool_call`, and `done` events when streaming is enabled.
- JSON clients parse the final answer when streaming is disabled.
- Provider errors produce user-visible errors instead of hung sessions.

### 8. Ship a safe iOS release network configuration

**Goal:** App Store and TestFlight builds cannot leak Supabase bearer tokens to arbitrary or development backends.

**Implementation:**

- Split Debug, TestFlight, and App Store network configuration.
- Remove insecure ATS exceptions and personal/local hostnames from the release target.
- Remove or disable `NSAllowsLocalNetworking` in the release target unless there is a documented App Store reason.
- Pin the production API host in release builds, or gate custom backend URLs behind a debug/internal entitlement.
- Prevent `Authorization: Bearer <Supabase token>` from being sent to any untrusted host.
- Update settings copy so production iOS does not describe the backend as a local companion.
- Align iOS integration models with the cloud integration status response.

**Verification:**

- Release `Info.plist` contains no insecure HTTP exception domain.
- Release build cannot set an arbitrary production backend URL.
- Debug builds can still use local endpoints when explicitly enabled.
- Bearer tokens are sent only to trusted production hosts in release builds.
- iOS integration status correctly displays per-user AI and Telegram state.

## P1 — Security, Abuse, and Product Parity

### 9. Add browser security headers and cache controls

**Goal:** Browser-delivered credentials and private data are protected against common web compromise and caching risks.

**Implementation:**

- Add a production Content Security Policy covering:
  - App origin.
  - API origin.
  - Supabase project origin.
  - Cloudflare Turnstile script/frame endpoints.
  - Google Fonts if still used.
- Move inline scripts to external files or protect them with nonces/hashes.
- Add HSTS on HTTPS hosts.
- Add `Cache-Control: no-store` to all authenticated API responses.
- Keep `/env.js` `no-store` and verify the header after nginx and Cloudflare.
- Ensure logout and account switch clear persisted query caches.
- Shorten persisted query-cache retention.
- Avoid persisting the most sensitive modules unless explicitly required for offline use.

**Verification:**

- Browser security-header tests pass for app and API hosts.
- Turnstile still loads under CSP.
- Authenticated API responses contain `Cache-Control: no-store`.
- `/env.js` contains `Cache-Control: no-store` at the browser after passing through nginx and Cloudflare.
- Logging out removes persisted private query data.
- Switching accounts cannot reveal the prior account’s cached data.

### 10. Close auth abuse and account-state gaps

**Goal:** Signup, reset, session, and sign-out behavior are consistent across web, iOS, Supabase, and backend enforcement.

**Implementation:**

- Enforce Supabase Auth settings:
  - Email confirmation.
  - CAPTCHA or equivalent bot protection.
  - Password policy.
  - Reset throttling.
  - Redirect URL allowlist.
- Add native CAPTCHA support or route native signup/reset through a protected web flow.
- Add backend enforcement for confirmed-email state if Supabase can issue sessions before confirmation in the selected settings.
- Confirm the exact Supabase sign-out scope used by web and iOS.
- Update UI copy to accurately describe whether sign-out is local, global, or global with an access-token-TTL caveat.
- Configure short access-token TTLs appropriate for stolen-token risk.
- Add tests for password recovery, email confirmation, refresh, global sign-out, and revoked refresh-token behavior.

**Verification:**

- Web signup/reset and iOS signup/reset cannot bypass required bot controls.
- Unconfirmed accounts cannot use protected backend routes when confirmation is required.
- Supabase redirect allowlist rejects unapproved redirect targets.
- “Sign out everywhere” revokes refresh tokens globally when shown.
- Existing access tokens expire according to the configured TTL.
- Password recovery works on web and has a defined native behavior.

### 11. Harden AI and BYOK outbound behavior

**Goal:** User-configured AI provider settings cannot become an SSRF primitive or uncontrolled cost path.

**Implementation:**

- Restrict custom AI `baseURL` values to HTTPS.
- Reject localhost, loopback, RFC1918/private ranges, link-local addresses, metadata IPs, internal DNS names, and non-public resolved IPs.
- Prefer an allowlist for known OpenAI-compatible providers.
- Resolve and validate DNS at request time, including redirects.
- Key AI rate limits by authenticated user, not only IP.
- Add model/provider compatibility validation at save time.
- Store default provider/model selection in configuration, not hard-coded code paths.
- Add budget and quota telemetry for user BYOK and operator-paid calls.

**Verification:**

- Attempts to set `http://localhost`, private IPs, metadata endpoints, internal hostnames, and redirecting URLs fail.
- Known allowed public providers succeed.
- AI ask limits are per user and cannot be exhausted by another user on the same IP.
- Provider errors are surfaced without leaking API keys.
- Model defaults can be changed by config and are covered by integration tests.

### 12. Bound Telegram media processing and transcription cost

**Goal:** Telegram media cannot cause memory pressure, disk pressure, or unbounded operator-paid transcription costs.

**Implementation:**

- Check Telegram `file_size` before download.
- Enforce byte limits, audio-duration limits, and MIME-type allowlists.
- Stream downloads or cap buffers instead of reading unbounded files into memory.
- Add per-chat and per-user media quotas.
- Require user BYOK for transcription or enforce an explicit operator quota.
- Add audit logging for transcription cost events.
- Reject unsupported media with a clear Telegram reply.

**Verification:**

- Oversized files are rejected before download.
- Supported files under the limit process successfully.
- Repeated media submissions hit quota and stop.
- Operator-paid transcription cannot exceed configured limits.
- Memory usage remains bounded during media tests.

### 13. Restore cloud recurrence behavior

**Goal:** Recurring tasks and recurring finance work in cloud mode or are intentionally hidden.

**Implementation:**

- Implement a Postgres-aware scheduler using either:
  - An app worker with advisory locks; or
  - Supabase Cron or `pg_cron` for scheduled database-side jobs.
- Ensure only one worker instance processes a due recurrence at a time.
- Track scheduler runs, failures, and lag.
- Backfill or repair recurrence rows created while the worker was disabled.
- If recurrence will not ship, hide or disable recurrence UI in cloud mode with clear copy.

**Verification:**

- A recurring task creates its next occurrence on schedule.
- A recurring finance transaction creates its next expected instance.
- Two backend instances cannot duplicate recurrence output.
- Worker failure is visible in readiness or monitoring.
- Cloud-mode recurrence tests cover task and finance paths.

### 14. Restore or intentionally disable missing cloud feature surfaces

**Goal:** Cloud mode does not silently return empty or misleading data for features that existed locally.

**Implementation:**

- Audit all cloud routes that return stubs, `null`, empty arrays, or `410`.
- Restore weather behavior or hide weather-dependent UI in cloud mode.
- Replace deleted backup/export UX with cloud-appropriate flows.
- Update settings copy that still says “local-only” or implies local companion behavior.
- Add explicit unavailable-state UI where a feature is intentionally deferred.

**Verification:**

- No cloud route silently returns placeholder data without a product decision.
- Weather UI is either functional or hidden.
- Backup, export, and account flows show accurate status.
- Settings copy matches the cloud deployment model.

### 15. Define backup, restore, export, and deletion operations

**Goal:** Operator recovery and user privacy workflows are documented, implemented, and testable.

**Runbook:** See `docs/Public_Cloud_Backup_Restore_Export_Deletion_Runbook.md` for the beta backup tier, RPO/RTO, restore owner, staging restore drill, logical export, and authenticated app-data deletion procedures.

**Implementation:**

- Document Supabase backup tier, RPO, RTO, retention, and restore owner.
- Add a restore drill for staging.
- Add a CLI or runbook for logical exports where needed.
- Implement authenticated user data export.
- Implement authenticated account deletion.
- Verify cascades remove owner-scoped rows, encrypted secrets, Telegram bindings, AI history, cached server artifacts, and derived data.
- Document legal retention exceptions if any.

**Verification:**

- A staging restore drill succeeds from backup.
- User export contains the expected owned data and no other user data.
- Account deletion removes or anonymizes all required rows.
- Deletion tests include encrypted `user_secrets`.
- The operational runbook includes RPO, RTO, restore owner, and escalation path.

### 16. Add encrypted-secret key rotation

**Goal:** Rotating `USER_SECRETS_ENCRYPTION_KEY` does not make stored BYOK secrets unreadable.

**Implementation:**

- Store `key_id` with every encrypted secret.
- Support multiple active decrypt keys and one write key.
- Add a rewrap job that decrypts old-key ciphertext and re-encrypts with the new write key.
- Add rotation and emergency key-disable runbooks.
- Add metrics for secrets by key version.

**Verification:**

- Secrets encrypted with old and new keys both decrypt during the dual-read window.
- Rewrap job migrates all eligible rows.
- Removing the old key after rewrap does not break active users.
- Failed decrypts are visible without logging plaintext or key material.

### 17. Strengthen readiness and monitoring

**Goal:** Readiness reflects the ability to safely serve real production traffic.

**Implementation:**

- Add readiness checks for:
  - Expected DB role and RLS enforcement.
  - Required production secrets.
  - Telegram webhook fail-closed posture.
  - Supabase Auth config presence.
  - Runtime `/env.js` public config.
  - AI route availability.
  - Scheduler freshness.
  - Migration version.
- Separate liveness from readiness.
- Add structured logs and alerts for:
  - RLS startup failure.
  - Webhook auth failures.
  - Ingestion replay attempts.
  - Scheduler lag.
  - AI/provider failures.
  - Excessive media/transcription usage.

**Verification:**

- Readiness fails for wrong DB role.
- Readiness fails for missing webhook secret in production Telegram mode.
- Readiness fails for stale scheduler runs when recurrence is enabled.
- Liveness remains healthy for recoverable dependency outages when appropriate.
- Alerts fire in staging for synthetic failures.

## P2 — Maintainability, Cleanup, and UX Polish

### 18. Isolate legacy local-mode routes from cloud mode

**Goal:** Cloud mode cannot accidentally call SQLite-only code paths.

**Implementation:**

- Conditionally mount or return `404/410` for legacy session endpoints in cloud mode.
- Ensure `/api/auth/session` cannot call SQLite helpers when SQLite is disabled.
- Keep local-mode modules only if local mode remains a supported product.
- If cloud-only is the target, delete duplicate SQLite AI, integration, ingestion, and secret-store implementations after migration parity is proven.

**Verification:**

- Cloud-mode route tests cannot trigger `db.prepare` or other SQLite stubs.
- Legacy endpoints return intentional responses in cloud mode.
- Local-mode tests still pass if local mode is retained.
- No module with cloud routes imports SQLite-only code at top level.

### 19. Reduce unnecessary write amplification

**Goal:** Routine authenticated reads do not update profile rows on every request.

**Implementation:**

- Replace per-request profile upsert with one of:
  - Signup/auth webhook creation.
  - First-session creation plus process/cache guard.
  - Idempotent creation without updating `email` or `updated_at` every request.
- Validate behavior for users whose email changes in Supabase Auth.
- Prevent empty or malformed email claims from overwriting a valid profile email.

**Verification:**

- Repeated authenticated GETs do not update `profiles.updated_at`.
- New users still receive a profile row.
- Email changes propagate through an intentional path.
- Empty or malformed email claims cannot overwrite good profile data.

### 20. Tighten request limits and route-level throttling

**Goal:** API request sizes and rate limits match actual product needs.

**Implementation:**

- Lower global JSON body limit from `10mb` unless a route explicitly needs it.
- Add route-specific limits for notes, imports, media, and webhook payloads where larger bodies are expected.
- Key authenticated rate limits by `req.userId`.
- Include IP as a secondary signal for anonymous and webhook endpoints.
- Add consistent `429` responses and retry headers.

**Verification:**

- Normal notes, tasks, finance, and settings requests pass under the new limit.
- Oversized generic JSON requests fail early.
- One user cannot consume another user’s AI quota through shared IP egress.
- Webhook and media limits are independently enforced.

### 21. Fix environment validation and deployment placeholders

**Goal:** Production validation catches known unsafe or confusing states before boot.

**Implementation:**

- Validate both `DEV_AUTH_BYPASS` and `YENEDESK_DEV_AUTH_BYPASS` as forbidden in production.
- Validate `USER_SECRETS_ENCRYPTION_KEY` according to the actual accepted formats.
- Warn or fail on unedited tunnel and domain placeholders.
- Require `sslmode=verify-full` or document any exception.
- Refuse old server-wide AI/Telegram keys if per-user BYOK is required.
- Refuse service-role Supabase keys in public frontend/runtime config.

**Verification:**

- Validator fails every known unsafe fixture.
- Validator passes a documented production fixture.
- Startup independently refuses critical unsafe states even if the validator was skipped.

### 22. Improve operational diagnostics

**Goal:** Operators can debug external integrations without exposing secrets.

**Implementation:**

- Include Telegram API error response bodies in sanitized logs.
- Log provider names, status codes, and stable error categories for AI failures.
- Redact API keys, bot tokens, webhook secrets, bearer tokens, and message contents by default.
- Add correlation IDs across API request, ingestion, AI call, and Telegram reply.

**Verification:**

- Failed Telegram `setWebhook` calls produce actionable sanitized logs.
- Failed AI calls identify provider and error class without secret leakage.
- Redaction tests cover tokens and BYOK secrets.

### 23. Clean up low-risk correctness and UX issues

**Goal:** Remove confusing or fragile implementation details that can become future defects.

**Implementation:**

- Remove unused SQL parameters in note revision restore.
- Add a confirmed-account landing state such as `/login?confirmed=1`.
- Remove or document empty unauthorized-safe-path configuration.
- Rename cloud/backend mode helpers if `supabase` and `postgres` are both accepted values.
- Keep CRUD duplication only while local mode remains supported; otherwise converge on a shared workspace abstraction.
- Add tests around password recovery UI and first-login confirmation state.

**Verification:**

- Static analysis reports no unused SQL parameters in touched code.
- Confirmation link produces clear user feedback.
- Auth bootstrap does not cause unnecessary unauthorized teardown loops.
- Naming reflects actual supported data modes.

## Verification Matrix

| Area | Required proof before launch |
|---|---|
| Deployment | Clean checkout installs, builds, migrates, and starts with production install and deploy commands. |
| Database isolation | Wrong roles fail startup; user A cannot read, write, reference, or delete user B data. |
| Webhook safety | Missing or wrong Telegram secret fails closed; replayed callbacks apply zero or one mutation. |
| Origin protection | Public origin IP cannot bypass Cloudflare or tunnel posture in tunnel-only mode. |
| Client parity | Web and iOS chat, auth, settings, integration status, and recovery flows work in cloud mode. |
| Browser security | CSP, HSTS, no-store, logout cache clearing, and account-switch cache isolation pass browser tests. |
| iOS release safety | Release build has no insecure ATS exception and cannot retarget bearer tokens to arbitrary hosts. |
| Abuse controls | AI, Telegram, media, signup, reset, and authenticated API limits are per user/chat where appropriate. |
| Operations | Backups, restore drill, export, deletion, secret rotation, scheduler monitoring, and readiness checks are documented and tested. |
| Product parity | Recurrence and weather are either functional in cloud mode or intentionally hidden with accurate copy. |

## Minimum Exit Criteria

The launch candidate is ready for public beta only when all of the following are true:

1. All P0 items have passing automated tests or documented staging proof.
2. The production deployment path has been executed from a clean checkout.
3. The database role and RLS probes fail closed under intentional misconfiguration, and CI's required `postgres_live_rls` job passes with app-role test credentials.
4. Telegram webhook, ingestion replay, and tenant-boundary negative tests pass.
5. Web and iOS clients complete the same core cloud workflows.
6. Security headers, authenticated cache controls, and iOS release network restrictions are verified against built artifacts.
7. Backup/restore, account deletion, and secret rotation procedures have named owners and at least one staging drill or executable test.
