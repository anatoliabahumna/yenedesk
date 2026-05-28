# AGENTS.md

## Purpose

This repository contains YeneDesk, a personal productivity application with a legacy local SQLite mode and a new public-cloud mode based on Supabase Auth, PostgreSQL RLS, per-user BYOK integrations, a web SPA, a native iOS app, and DigitalOcean/Cloudflare deployment assets.

Use this file as the default working agreement for coding agents. Keep changes small, verifiable, and security-preserving. When a task references `docs/Public_Cloud_Launch_Implementation_Plan.md`, treat that document as the source of truth for launch sequencing and acceptance criteria.

## Repository Map

- `backend/` — Node/Express API, auth middleware, cloud routes, SQLite legacy routes, integration logic, tests.
- `frontend/` — Web SPA, Supabase browser auth, API client, TanStack Query persistence, settings and chat UI.
- `ios/` — Native iOS app, Supabase Auth REST client, Keychain session storage, API client, release/debug network configuration.
- `supabase/migrations/` — PostgreSQL schema, RLS policies, helper functions, roles, grants, and data migrations.
- `deploy/digitalocean/` — nginx, systemd, cloudflared, validation, provisioning, and deployment scripts.
- `docs/` — Operational plans, launch checklists, runbooks, and long-form implementation notes.

## First Steps For Every Task

1. Read the user request, then inspect the current repo state before editing. Do not rely only on older review notes or stale line numbers.
2. Check for the closest `AGENTS.md` in the current directory path. More specific guidance overrides this root file.
3. Identify whether the task affects local mode, cloud mode, web, iOS, database, deployment, or security posture.
4. Prefer the smallest safe change that satisfies the requested behavior and preserves existing supported behavior.
5. Add or update tests for every behavior change unless the change is documentation-only.
6. Run the most relevant checks before reporting completion. If a check cannot run because of missing external credentials or infrastructure, say exactly what blocked it.

## Codex and Workspace Setup Notes

Codex follows layered `AGENTS.md` instructions: this root file applies across the repo, and any nested `AGENTS.md` applies to files under its directory and overrides conflicting root guidance. Keep this file concise and concrete: project map, setup gotchas, exact commands, security invariants, and verification expectations are useful; vague preferences are not.

Known workspace setup frictions:

- This checkout is a separate git worktree. Confirm context with `git rev-parse --show-toplevel --git-dir --absolute-git-dir` before changing remotes or branch state. Do not switch, merge, rebase, or reset another YeneDesk worktree to solve a task here.
- The git metadata may live outside the writable workspace, such as under `/Users/mac/Desktop/YeneDesk_clean_main/.git/worktrees/yenedesk-active-work`. Git config writes, remote edits, or similar metadata updates may need an escalated command. Keep project file edits in this worktree.
- The existing GitHub repository is `anatoliabahumna/yenedesk`. If asked to continue work in cloud or sync Codex work, prefer adding or using `origin=https://github.com/anatoliabahumna/yenedesk.git` and pushing the current branch. Do not create a duplicate repo unless the user explicitly asks after this check.
- GitHub CLI auth can look invalid inside the sandbox while the keychain auth works outside it. Check with `gh auth status`; if it fails due to sandbox/keychain access, rerun with escalation. The GitHub connector can list repos even when local `gh` needs re-auth, so use it to avoid guessing repo names.
- The worktree may contain many unrelated modified or untracked files from prior agent work. Always inspect `git status -sb` and relevant diffs before staging or pushing. Stage explicit paths when the task is narrow.
- User-provided infrastructure tokens have appeared in chat history. Never copy DigitalOcean, Cloudflare, Supabase, database, AI, or Telegram secrets into repo files, docs, shell history snippets, committed fixtures, or final answers. Use temporary files under `/private/tmp/yenedesk-secrets/` only when a command needs a secret.
- Before pushing or publishing, scan tracked and unignored files for secret-shaped values with `rg` and exclude dependency/build directories. Treat placeholder names in docs and tests differently from real token values, but investigate anything that looks live.
- Network access is restricted in the sandbox. If an essential command fails with DNS, registry, GitHub, Supabase, DigitalOcean, Cloudflare, or SSH/network errors, rerun the same narrow command with the required escalation rather than inventing a local workaround.
- Supabase work should use the Supabase MCP/plugin when available. The production project used for this app is `fsexqfgmybktohbroxyl`, and the app role is `yenedesk_api`; do not use service-role credentials or bypass RLS in application runtime.
- Supabase Auth's built-in email sender has a low production quota. If signup returns `email rate limit exceeded` or `over_email_send_rate_limit`, the app is usually not broken. Use an already confirmed test user for immediate smoke tests, and configure custom SMTP in the Supabase dashboard for the real fix.
- Cloudflare token/API failures are usually permission or token-scope issues, not application bugs. Verify the token can read the zone and edit DNS before changing deploy scripts. Keep DNS, tunnel, and origin-firewall changes reproducible in `deploy/digitalocean/`.
- DigitalOcean and SSH operations require network escalation. Prefer the repo scripts in `deploy/digitalocean/`, keep payloads and droplet facts out of committed docs unless they are non-secret operational facts, and verify public readiness after deploy.
- Local `nginx`, `supabase`, or other infra CLIs may be missing. Do not mark verification as passed when the tool is unavailable; run syntax/static checks that are available and document the exact command that remains for a provisioned environment.
- The default macOS `xcrun` path may not point at the installed Xcode. If plain `xcrun --find xcodebuild` or `xcrun simctl` fails, use `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun ...`.
- Simulator work is GUI/session sensitive. If `CoreSimulatorService` disconnects or simulator logs are permission-blocked, open the Simulator app in the user session and rerun the narrow `simctl` command with `DEVELOPER_DIR` set. Do not treat CoreSimulator service failures as app regressions without a build/runtime error.
- The requested local simulator has been `iPhone 17 Pro Max` on iOS `26.5`; confirm it exists before hard-coding the destination. If unavailable, list installed devices and use a matching available simulator.
- Keeping the iOS simulator alive may require a macOS keep-awake job. The clean workaround used here was `launchctl submit -l com.yenedesk.simulator.keepalive -- /usr/bin/caffeinate -dimsu -t 28800`; verify with `launchctl list`.
- iOS release-safety can be checked without a full simulator run. When CoreSimulator is brittle, run plist/static tests such as `plutil -lint ios/YeneDeskNative/Info.plist`, `plutil -lint ios/YeneDeskNative/Info-Debug.plist`, and the repo's mobile/static Node tests, then clearly state that full XCTest still needs a healthy simulator.
- Frontend runtime config lives in `frontend/public/env.js` for local/static behavior and must stay public-only. Do not put server secrets or service-role keys into frontend or iOS config to unblock tests.
- Live smoke tests should use public URLs and a confirmed Supabase user loaded from the operator validation env files below. If AI or Telegram BYOK keys are not provided, the smoke test can pass with those checks skipped, but final reporting must call out the skipped coverage.

## Credential Surface Separation

Keep these credential surfaces separate. Do not merge operator, migration, or runtime secrets into one file, and do not copy values between surfaces just to make a command easier.

### 1. VPS Runtime Env

Production runtime env lives only on the VPS at `/opt/yenedesk/shared/backend.env`. It is the backend service's runtime configuration, not an operator scratch file.

Expected ownership and permissions:

```bash
sudo chown root:yenedesk /opt/yenedesk/shared/backend.env
sudo chmod 0640 /opt/yenedesk/shared/backend.env
```

Runtime env may contain only secrets and settings the running backend needs, such as:

- `NODE_ENV`, `HOST`, `PORT`, `TRUST_PROXY`
- `DATA_BACKEND=postgres`, `AUTH_PROVIDER=supabase`
- `DATABASE_API_ROLE=yenedesk_api`
- `DATABASE_URL` for the `yenedesk_api` app role, never `postgres`, `service_role`, or a superuser
- `PGSSLROOTCERT`
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`
- `USER_SECRETS_ENCRYPTION_KEY`, `USER_SECRETS_ENCRYPTION_KEY_ID`
- `TELEGRAM_WEBHOOK_SECRET`
- `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`
- `INGRESS_MODE=tunnel-only`, `PUBLIC_ORIGIN_IP`, `SSH_ALLOWED_CIDRS`

Never put these in `/opt/yenedesk/shared/backend.env`:

- `CLOUDFLARE_API_TOKEN`
- `DIGITALOCEAN_ACCESS_TOKEN`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_MANAGEMENT_ACCESS_TOKEN`
- `MIGRATION_DATABASE_URL`
- `SMOKE_PASSWORD`
- `SMOKE_ACCESS_TOKEN`

Validate runtime env with the repo checker:

```bash
sudo BACKEND_ENV_FILE=/opt/yenedesk/shared/backend.env \
  bash deploy/digitalocean/validate-cloud-env.sh
```

After changing runtime env, restart and recheck the backend:

```bash
sudo systemctl restart yenedesk-backend
sudo systemctl is-active --quiet yenedesk-backend
```

### 2. Migration/Admin DB Env

Migration/admin DB credentials live only on the VPS at `/opt/yenedesk/shared/migration.env`. This file is intentionally more privileged than runtime and must never be passed to the app service.

Expected ownership and permissions:

```bash
sudo chown root:root /opt/yenedesk/shared/migration.env
sudo chmod 0600 /opt/yenedesk/shared/migration.env
```

It should contain only:

```bash
MIGRATION_DATABASE_URL=postgresql://postgres:...@db.fsexqfgmybktohbroxyl.supabase.co:5432/postgres?sslmode=verify-full
```

Use it only with `deploy/digitalocean/apply-postgres-migrations.sh`. The backend service must not expose `MIGRATION_DATABASE_URL`; verify with `deploy/digitalocean/validate-origin-config.sh` when available, or with `systemctl cat yenedesk-backend` as a fallback.

If the real admin DSN is not available, leave `migration.env` present but empty/placeholder-free with `0600` permissions. Do not fabricate a DSN and do not use the app role for migrations that require admin privileges.

### 3. Operator Live-Validation Env

Operator validation files live outside the repo under `/private/tmp/yenedesk-secrets/` for laptop/Codex checks. The directory must be private:

```bash
umask 077
mkdir -p /private/tmp/yenedesk-secrets
chmod 0700 /private/tmp/yenedesk-secrets
chmod 0600 /private/tmp/yenedesk-secrets/*.env
```

Use `/private/tmp/yenedesk-secrets/live-target.env` for non-secret target metadata:

- `YENEDESK_DOMAIN`, `APP_URL`, `API_URL`
- `APP_HOSTNAME`, `API_HOSTNAME`, `PUBLIC_ORIGIN_IP`
- `SUPABASE_PROJECT_REF`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`
- `CF_ZONE_ID`, `CF_ACCOUNT_ID`, `CF_TUNNEL_ID`
- `DO_DROPLET_ID`, `DO_FIREWALL_NAME`
- `POSTGRES_RLS_TEST_OWNER_A`, `POSTGRES_RLS_TEST_OWNER_B`

Use `/private/tmp/yenedesk-secrets/live-secrets.env` for operator-only secrets:

- `CLOUDFLARE_API_TOKEN`
- `DIGITALOCEAN_ACCESS_TOKEN`
- `SUPABASE_MANAGEMENT_ACCESS_TOKEN`, when available
- `POSTGRES_RLS_TEST_DATABASE_URL` for the `yenedesk_api` app role
- `SMOKE_EMAIL`, `SMOKE_PASSWORD`, or one-off `SMOKE_ACCESS_TOKEN`

Load these only for the command session:

```bash
set -a
. /private/tmp/yenedesk-secrets/live-target.env
. /private/tmp/yenedesk-secrets/live-secrets.env
set +a
```

Do not commit these files, print their values, paste them into chat, or copy them into `backend.env`.

## Live Validation Playbook

Live validation usually needs network escalation from this Codex workspace. The safe pattern is: keep secrets in `/private/tmp/yenedesk-secrets/*.env`, run one exact repo script or one exact SSH command, and request escalation for that command only.

Good first check:

```bash
set -a
. /private/tmp/yenedesk-secrets/live-target.env
. /private/tmp/yenedesk-secrets/live-secrets.env
set +a
bash deploy/digitalocean/verify-cloud-edge-apis.sh
```

Use token classes deliberately:

- Read-only validation: Cloudflare Zone Read, DNS Read, Tunnel Read; DigitalOcean droplet/firewall/tag read.
- Mutation/bootstrap: Cloudflare Zone Read, DNS Edit, Tunnel Read/Edit; DigitalOcean droplet read plus firewall create/update.
- Cloudflare Tunnel run tokens are connector credentials, not API tokens. Keep them in token-file mode as used by `deploy/digitalocean/configure-cloudflared-service.sh`.

For Supabase, keep four credential types separate:

- Public publishable key: allowed in `/env.js`, web, and iOS.
- App-role DB DSN: `yenedesk_api`, used by runtime and live RLS checks.
- Migration/admin DB DSN: only in `/opt/yenedesk/shared/migration.env`.
- Management API token: operator-only, used for reading Auth/Data API/project settings, never runtime.

Use two dedicated confirmed smoke/RLS users, store only their UUIDs as `POSTGRES_RLS_TEST_OWNER_A` and `POSTGRES_RLS_TEST_OWNER_B`, and run live RLS with the app role, not `postgres` or `service_role`:

```bash
cd backend
POSTGRES_RLS_TEST_REQUIRED=1 \
node --test tests/postgres-live-rls.test.js
```

If direct Supabase Postgres is IPv6-only from the laptop and local RLS tests fail with `EHOSTUNREACH`, run the same live RLS test on the VPS using `/opt/yenedesk/shared/backend.env`; do not downgrade SSL, switch to an admin role, or skip RLS verification.

For public smoke:

```bash
bash deploy/digitalocean/live-smoke.sh
```

Use `SMOKE_ACCESS_TOKEN` when Supabase CAPTCHA/email confirmation blocks password automation. Use `SMOKE_MUTATE_WORKSPACE=1` only for dedicated smoke accounts.

For direct Supabase/PostgREST posture, backend-owned tables must not be directly writable by normal client roles. Verify that `anon` and `authenticated` do not have table privileges on backend-managed tables such as:

- `telegram_bindings`
- `telegram_bind_codes`
- `message_ingestions`
- `ai_calls`
- `ai_conversations`
- `ai_messages`
- `user_secrets`
- `scheduler_runs`
- `app_settings`

If grants reappear, add a focused migration that revokes direct grants from those backend-owned tables and add/update a migration safety test.

## Launch Priority Rules

For public-cloud launch work, prioritize in this order:

1. Tenant isolation and RLS correctness.
2. Authentication, session handling, and token safety.
3. Secret handling and BYOK safety.
4. Webhook, ingestion, AI, media, and abuse controls.
5. Deployment reproducibility and origin protection.
6. Web/iOS cloud behavior parity.
7. Backups, restore, deletion, key rotation, monitoring, and runbooks.
8. UX polish and code cleanup.

Do not start lower-priority work when a requested goal explicitly scopes the task to a higher-priority release gate, except when the lower-priority change is required to complete the higher-priority fix.

## Non-Negotiable Security Rules

- Never weaken RLS, auth, CSP, ATS, cache controls, secret handling, or tenant scoping to make a test pass.
- Never place Supabase service-role keys, database passwords, webhook secrets, bot tokens, BYOK provider keys, JWT signing secrets, or encryption keys in frontend runtime config, iOS bundle config, tests, logs, docs, or committed fixtures.
- Never log plaintext secrets, bearer tokens, bot tokens, webhook headers, private message bodies, or decrypted BYOK values.
- Use parameterized SQL only. Do not concatenate untrusted values into SQL.
- Treat `owner_id` as a security boundary. Every tenant-owned query, mutation, relationship, migration, and generated AI action must preserve owner isolation.
- Do not use `postgres`, `service_role`, superuser, table-owner, or `BYPASSRLS` roles as the production app role.
- Production startup/readiness must fail closed for missing critical secrets, wrong DB role, failed RLS probes, unsafe dev bypasses, and enabled webhooks without webhook-secret enforcement.
- In cloud mode, do not silently fall back to SQLite.
- Do not send Supabase bearer tokens to arbitrary, user-configurable, local, or development backends in iOS release builds.
- For custom AI provider URLs, block SSRF targets: localhost, loopback, RFC1918/private ranges, link-local ranges, metadata IPs, internal hostnames, non-HTTPS URLs, and unsafe redirects.

## Public Cloud Implementation Rules

### Database and RLS

- Prefer database-enforced tenant safety over application-only checks.
- Use tenant-scoped composite foreign keys for relationships between owner-owned rows, such as `(owner_id, related_id) -> (owner_id, id)`.
- Add route-level related-ID validation before insert/update, even when database constraints exist.
- For migrations that tighten constraints, include a safe cleanup or fail-fast query for orphaned or cross-owner data.
- Add negative tests where user A attempts to read, write, reference, update, or delete user B data.
- Readiness must test real RLS behavior, not only `SELECT 1`.

### Telegram, Ingestions, and AI Actions

- Telegram webhooks must fail closed when the secret is missing or wrong.
- Verify `X-Telegram-Bot-Api-Secret-Token` before parsing or acting on webhook payloads.
- Unknown chats must never run AI, mutate data, or receive private replies.
- Ingestion confirmation must be transactional, single-use, pending-only, unexpired-only, and owner/chat-scoped.
- Replays, double-clicks, concurrent requests, and expired/cancelled ingestions must produce zero or one applied mutation.
- Destructive AI-generated actions require the same confirmation and replay protections as additive actions.
- Rate limits for authenticated AI and integration routes should be keyed by authenticated user and, where relevant, by Telegram chat.

### Web and Runtime Config

- `/env.js` may contain only public runtime configuration.
- Keep `/env.js` and all authenticated API responses `Cache-Control: no-store` unless a route is intentionally public and cache-safe.
- Logout and account switching must clear persisted private query/cache data.
- CSP changes must continue to allow required app/API/Supabase/Turnstile/font connections without allowing broad script execution.

### iOS

- Keep Debug/TestFlight/App Store network behavior explicit and separate.
- Release builds must pin trusted production hosts or use an equivalent allowlist.
- Release builds must not include insecure ATS exceptions, personal hostnames, arbitrary backend retargeting, or unnecessary local-network allowances.
- Keychain storage should remain device-bound for refresh-token-grade secrets unless a task explicitly changes the security model.
- iOS cloud models and settings copy must match the actual backend cloud responses and product behavior.

### Deployment and Operations

- A clean checkout must install, build, migrate, and start without manual lockfile or dependency repair.
- Production deploy scripts must fail on stale placeholders, invalid SSL mode, wrong role, missing production secrets, and dev bypass variables.
- If Cloudflare Tunnel is the intended ingress, public origin access to `80/443` must be blocked or nginx must bind tunnel vhosts to loopback.
- Keep systemd/nginx/cloudflared changes reproducible in repo scripts, not only in manual notes.
- Add or update runbooks when changing backup, restore, deletion, key rotation, scheduler, DNS, tunnel, or firewall behavior.

## Local Mode Compatibility

- Preserve local SQLite mode unless the task explicitly removes or disables it.
- Do not import SQLite-only modules from cloud-only code paths at top level if those imports can throw in Postgres mode.
- If a feature cannot work in cloud mode yet, hide it or return an explicit unavailable state. Do not return misleading empty data.
- Avoid duplicating business logic across SQLite and cloud paths when a shared workspace abstraction is practical, but do not perform large refactors unless requested.

## Dependency and Lockfile Rules

- When changing any `package.json`, update and commit the matching lockfile.
- Production dependency changes must be intentional and justified by the task.
- Do not work around `npm ci` failures by using `npm install` in deployment scripts.
- Do not vendor generated dependency folders.

## Command Guidance

Inspect each package’s `package.json` before running commands. Prefer the repo’s existing scripts over inventing new ones.

Common checks to run when relevant:

```bash
# Backend dependency and test checks
cd backend
npm ci
npm test
npm run lint --if-present

# Backend production install check used by deploy flow
cd backend
npm ci --omit=dev

# Frontend dependency, test, and production build checks
cd frontend
npm ci
npm test --if-present
npm run lint --if-present
npm run build

# Environment/deploy validation when deployment files change
cd deploy/digitalocean
bash validate-cloud-env.sh path/to/backend.env
nginx -t -c "$PWD/nginx-desk.conf"  # only when a local nginx-compatible environment is available
```

For iOS changes, inspect the workspace/project and scheme names first, then run the narrowest available build or test command. Use `xcodebuild` only with the actual scheme and destination found in the repo.

For Supabase/Postgres changes, run migration tests or database integration tests when available. If a live Supabase/Postgres instance is required but unavailable, provide the exact command that should be run and the specific verification it performs.

## Testing Expectations

- Security-sensitive fixes need negative tests, not only happy-path tests.
- RLS work needs at least two-user isolation coverage.
- Webhook and ingestion work needs replay/race/expired-state coverage.
- Cache/logout/account-switch work needs tests proving private data does not survive across users.
- iOS release-network work needs tests or static checks proving release builds cannot send bearer tokens to untrusted hosts.
- Deployment work needs clean-checkout and production-command verification.
- If a task changes public behavior, update or add user-visible tests where the repo already has that test layer.

## Coding Conventions

- Keep changes focused and avoid unrelated formatting churn.
- Prefer clear, boring code over clever abstractions.
- Use explicit names for security-sensitive states, such as `pending`, `applying`, `applied`, `cancelled`, and `expired`.
- Keep validation close to boundaries: request parsing, route handlers, migrations, startup checks, and readiness checks.
- Use transactions for multi-step state changes.
- Return explicit HTTP status codes for security and concurrency failures: `401/403` for auth, `409` for replay/state conflicts, `429` for rate limits, and `503` for unsafe or unavailable service configuration.
- Keep errors actionable for operators while redacting sensitive values.
- Prefer small helper functions with direct tests over large route-level blocks.

## Documentation Expectations

Update docs or runbooks when changing:

- Production environment variables.
- Database role, grants, RLS, or migration process.
- Supabase Auth dashboard requirements.
- Backup, restore, export, deletion, or retention behavior.
- Cloudflare, nginx, firewall, tunnel, DNS, or TLS posture.
- iOS release/debug configuration.
- Public API contracts used by web or iOS.

When documenting security behavior, state the invariant and how to verify it. Avoid vague claims like “secure” or “hardened” without a checkable mechanism.

## Definition of Done

A task is complete only when:

1. The requested behavior is implemented.
2. Relevant tests are added or updated.
3. Relevant checks have been run, or blockers are clearly documented.
4. Security invariants are preserved.
5. Public docs/runbooks/config examples are updated when behavior or operations change.
6. The final report lists changed areas, commands run, results, and any remaining risks or missing external inputs.

## Final Response Format For Coding Tasks

When reporting back, include:

- What changed.
- How it was verified, including exact commands and outcomes.
- Any tests that could not run and why.
- Any follow-up risk that remains outside the requested scope.

Do not claim production readiness unless all applicable verification criteria have passed.
