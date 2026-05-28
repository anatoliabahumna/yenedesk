# Public Cloud P0 Checkpoints

Date: 2026-05-27

## Checkpoint 1 - Current P0 surface inspection

- Evidence: read `docs/Public_Cloud_Launch_Implementation_Plan.md`, root `AGENTS.md`, backend/frontend package scripts, Supabase migrations, cloud routes, deployment scripts, and iOS network configuration.
- Findings: cloud mode already has Supabase auth, BYOK secrets, cloud routes, and initial migrations, but P0 gaps remain in production DB role checks, real RLS readiness probing, tenant-scoped foreign keys, cloud ingestion replay protection, cloud SSE chat, tunnel-only origin config, and iOS release ATS/host pinning.
- Tooling note: the Supabase CLI is not installed in this workspace (`supabase --version` returned `command not found`), so new migration files are created directly and verified by tests/static checks instead of `supabase migration new`.

## Checkpoint 2 - Backend P0 safety gates

- Changed: production Supabase/cloud mode now fails startup when it would lack `DATABASE_URL` or fall back to SQLite; startup/readiness verify the effective DB role, reject superuser/BYPASSRLS/NOLOGIN/table-owner configurations, and run a real two-owner RLS readiness probe.
- Changed: Telegram webhook secret verification runs before JSON parsing and route handling; missing production secrets fail startup/readiness; bad or absent webhook headers fail closed.
- Evidence: `npm -w @yenedesk/backend test` passed with 343 tests and 1 skipped live-DB test after rerunning outside the sandbox for localhost listener tests.
- Evidence: `npm -w @yenedesk/backend run lint` passed.

## Checkpoint 3 - Tenant integrity and ingestion replay

- Changed: added a P0 Supabase migration that makes `yenedesk_api` a safe LOGIN role, adds fail-fast orphan/cross-owner checks, adds tenant-scoped composite FKs for notes/tasks/AI/finance/meals/ingestions, and adds seeded RLS readiness probes.
- Changed: cloud route/workspace code validates related IDs before writes, including task parents, finance categories/imports, meal recipes, AI ingestions, and generated actions.
- Changed: ingestion confirmation now atomically claims `pending -> applying -> applied`, checks expiry/status inside the transaction boundary, returns conflicts for replay/state issues, and uses HMAC-protected Telegram callback data.
- Evidence: focused P0 backend suite passed: `node --test tests/cloud-ai-ask.test.js tests/cloud-safety.test.js tests/postgres-rls.test.js tests/postgres-live-rls.test.js tests/postgres-migration-safety.test.js tests/cloud-workspace.test.js tests/cloud-telegram.test.js tests/telegram-callbacks.test.js tests/deploy-ingress.test.js tests/ios-release-safety.test.js` with 35 passing tests and 1 skipped live-DB test.
- Live-DB note: `backend/tests/postgres-live-rls.test.js` is present for CI/provisioned beta DBs and requires `POSTGRES_RLS_TEST_DATABASE_URL`, `POSTGRES_RLS_TEST_OWNER_A`, and `POSTGRES_RLS_TEST_OWNER_B` pointing at existing test auth users. It skipped locally because those credentials are not available.

## Checkpoint 4 - Chat contract, ingress, and iOS release safety

- Changed: cloud `/api/ai/ask` supports SSE when requested and JSON otherwise; web and iOS clients use content-type based fallback so JSON responses do not hang stream parsers.
- Changed: tunnel-only ingress is explicit: nginx binds app/API vhosts to loopback, Cloudflare Tunnel targets loopback, env validation requires `INGRESS_MODE=tunnel-only`, firewall scripts deny public `80/443`, and origin verification probes both HTTP and HTTPS direct-origin access.
- Changed: iOS Release uses a production API host allowlist before attaching Supabase bearer tokens; Debug keeps local ATS exceptions in a separate plist; Release no longer contains local-network or insecure HTTP ATS exceptions.
- Evidence: `npm -w @yenedesk/frontend test` passed with 183 tests; `npm -w @yenedesk/frontend run lint` passed; `npm -w @yenedesk/frontend run build` passed.
- Evidence: `npm ci --omit=dev` in `backend` passed and did not modify manifests or lockfiles; `npm ci` plus `npm run build` in `frontend` passed and did not modify manifests or lockfiles.
- Evidence: `bash -n deploy/digitalocean/validate-cloud-env.sh`, `bash -n deploy/digitalocean/configure-origin-firewall.sh`, and `bash -n deploy/digitalocean/verify-origin-ingress.sh` passed; `bash deploy/digitalocean/validate-cloud-env.sh /private/tmp/yenedesk-beta.env` passed with 15 ok, 0 warnings, 0 failures.
- Evidence: `plutil -lint ios/YeneDeskNative/Info.plist` and `plutil -lint ios/YeneDeskNative/Info-Debug.plist` passed; `node --test backend/tests/ios-release-safety.test.js backend/tests/mobile-static.test.js` passed.
- Local blocker: `nginx -v` failed with `command not found`, so `nginx -t` could not be run here.
- Local blocker: XcodeBuildMCP is available, but `xcrun` cannot find `xcodebuild` or `simctl` on this machine, so iOS simulator build/tests could not run locally.

## Checkpoint 5 - Route validation, webhook abuse limits, and deploy env gate

- Changed: cloud finance transaction creation now validates both category and import-batch ownership before insert; meal-plan create/update ownership validation is covered by static route tests.
- Changed: Telegram webhooks now have per-chat and per-user short-window limits after the secret precheck and before AI/ingestion handling; rate-limit diagnostics log only scope, a short key hash, and retry timing.
- Changed: DigitalOcean deploy now runs `validate-cloud-env.sh` from the release archive before production install and before switching the active release link.
- Evidence: `npm ci` in `backend` passed and left lockfiles unchanged.
- Evidence: `npm run lint` in `backend` passed.
- Evidence: focused P0 backend suite passed: `node --test tests/cloud-ai-ask.test.js tests/cloud-safety.test.js tests/postgres-rls.test.js tests/postgres-live-rls.test.js tests/postgres-migration-safety.test.js tests/cloud-workspace.test.js tests/cloud-route-validation.test.js tests/cloud-telegram.test.js tests/telegram-callbacks.test.js tests/telegram-update-rate-limit.test.js tests/deploy-ingress.test.js tests/ios-release-safety.test.js` with 44 passing tests and 1 skipped live-DB test.
- Evidence: full backend suite needed localhost socket permission for `tests/http-client.test.js`; the normal sandbox run failed with `listen EPERM: operation not permitted 127.0.0.1`, then the escalated rerun of `npm test` passed with 352 passing tests and 1 skipped live-DB test.
- Evidence: `bash -n deploy/digitalocean/deploy.sh`, `bash -n deploy/digitalocean/validate-cloud-env.sh`, `bash -n deploy/digitalocean/configure-origin-firewall.sh`, and `bash -n deploy/digitalocean/verify-origin-ingress.sh` passed.
- Evidence: final `npm ci --omit=dev` in `backend` passed and lockfiles remained unchanged; `git diff --check` passed.
- Evidence: reran frontend clean checks after the backend/deploy checkpoint: `npm ci`, `npm test` (183 passing tests), `npm run lint`, and `npm run build` all passed in `frontend`.
- Local blocker remains: `nginx -v` returned `command not found`, `xcrun --find xcodebuild` returned `unable to find utility "xcodebuild"`, and `supabase --version` returned `command not found`; live Postgres RLS, nginx config validation, Supabase CLI migration execution, and iOS simulator builds need a provisioned beta environment/developer toolchain.

## Checkpoint 6 - Release migration path

- Changed: DigitalOcean deploy now requires `apply-postgres-migrations.sh` in the release archive and runs it after cloud env validation but before production install and active-link switch.
- Changed: the migration runner uses `psql`, applies `supabase/migrations/*.sql` once, records applied files in `yenedesk_migrations.schema_migrations`, and refuses to use the `yenedesk_api` application role as the migration DSN user.
- Changed: migration admin credentials are documented as `/opt/yenedesk/shared/migration.env`, separate from `backend.env` and the systemd `EnvironmentFile`; legacy SQLite mode skips the migration runner.
- Evidence: `bash -n deploy/digitalocean/apply-postgres-migrations.sh`, `bash -n deploy/digitalocean/deploy.sh`, and `bash -n deploy/digitalocean/bootstrap-server.sh` passed.
- Evidence: `node --test backend/tests/deploy-ingress.test.js` passed with 6 tests.
- Evidence: `BACKEND_ENV_FILE=/dev/null bash deploy/digitalocean/apply-postgres-migrations.sh /dev/null` skipped with `Skipping Postgres migrations for non-Postgres data backend.`
- Local blocker remains: `psql` is not installed locally, so the live migration apply path still needs a provisioned deploy host or CI runner with PostgreSQL client tools and a real `MIGRATION_DATABASE_URL`.

## Checkpoint 7 - Origin host config preflight

- Changed: added `validate-origin-config.sh` and wired it into `deploy.sh` after env validation and before migrations, production install, and active-link switch.
- Changed: origin config validation rejects stale Cloudflare Tunnel placeholders, public nginx `80/443` listeners in tunnel-only mode, non-loopback backend systemd binding, and migration admin credentials in the runtime unit.
- Changed: bootstrap now preserves an existing host-specific `cloudflared-config.yml` instead of overwriting it with the repository placeholder template, and installs the origin config validator into shared host scripts.
- Evidence: `bash -n deploy/digitalocean/validate-origin-config.sh`, `bash -n deploy/digitalocean/deploy.sh`, and `bash -n deploy/digitalocean/bootstrap-server.sh` passed.
- Evidence: `node --test backend/tests/deploy-ingress.test.js` passed with 7 tests.
- Evidence: `SYSTEM_CONFIG_DIR=deploy/digitalocean REQUIRE_NGINX_CONFIG_TEST=0 REQUIRE_SYSTEMD_VERIFY=0 BACKEND_ENV_FILE=deploy/digitalocean/backend.env.example bash deploy/digitalocean/validate-origin-config.sh deploy/digitalocean/backend.env.example` failed as intended with `cloudflared config still contains a placeholder`.
- Evidence: focused P0 backend suite passed after the deploy preflight changes: `node --test tests/cloud-ai-ask.test.js tests/cloud-safety.test.js tests/postgres-rls.test.js tests/postgres-live-rls.test.js tests/postgres-migration-safety.test.js tests/cloud-workspace.test.js tests/cloud-route-validation.test.js tests/cloud-telegram.test.js tests/telegram-callbacks.test.js tests/telegram-update-rate-limit.test.js tests/deploy-ingress.test.js tests/ios-release-safety.test.js` with 47 passing tests and 1 skipped live-DB test.
- Evidence: `npm run lint` in `backend` passed; final `npm ci --omit=dev` in `backend` passed.

## Checkpoint 8 - Cloud edge control-plane verification

- Changed: added `verify-cloud-edge-apis.sh`, a read-only verifier that consumes Cloudflare and DigitalOcean tokens from the operator environment without printing them, and installs it via `bootstrap-server.sh` into the host shared bin directory.
- Changed: the verifier requires `app.yenedesk.com` and `api.yenedesk.com` to be exactly one proxied Cloudflare CNAME to the configured Tunnel, can infer the Tunnel ID when both hostnames already point at the same `*.cfargotunnel.com` target, rejects direct `A`/`AAAA` origin DNS records, checks that the Tunnel is not deleted when the account can be discovered, and confirms the DigitalOcean droplet public IPv4 when provided.
- Changed: optional DigitalOcean cloud firewall verification now rejects broad public SSH and public `80/443`, including exact ports, comma lists, `all`, and ranges that include watched ports, and ensures the selected firewall applies to the droplet.
- Evidence: `bash -n deploy/digitalocean/verify-cloud-edge-apis.sh` and `bash -n deploy/digitalocean/bootstrap-server.sh` passed.
- Evidence: `node --test backend/tests/deploy-ingress.test.js` passed with 11 tests, including executable mocked API checks for safe tunnel config, inferred Tunnel ID, direct `A` record rejection, and public `80-443` firewall range rejection.
- Live control-plane proof pending: run the verifier with `CLOUDFLARE_API_TOKEN`, `DIGITALOCEAN_ACCESS_TOKEN`, `PUBLIC_ORIGIN_IP`, and `DO_FIREWALL_ID` or `DO_FIREWALL_NAME` in a secure operator shell; `CF_TUNNEL_ID` is optional when DNS already points at the tunnel. This workspace will not persist or print the temporary token values.

## Checkpoint 9 - Live Supabase preflight and final local loop

- Changed: made the P0 tenant-integrity migration idempotent for its new tenant-scoped FK constraint names, so a later deploy-runner execution will not fail if the same constraint names already exist.
- Changed: added covering indexes for the new tenant-scoped composite FKs that Supabase advisors flagged as unindexed after the migration.
- Evidence: Supabase connector project discovery found project `fsexqfgmybktohbroxyl` active and healthy in `eu-central-1`; `yenedesk_api` is `LOGIN`, not superuser, and `NOBYPASSRLS`.
- Evidence: live read-only data preflight for the P0 tenant FK migration returned `0` orphan/cross-owner rows for note tags, note revisions, note vector metadata, task parents, AI conversation/ingestion links, finance categories/import batches/budgets/recurring rows, and meal-plan recipes.
- Evidence: live Supabase apply via the migration API succeeded for `p0_tenant_integrity_constraints` and `p0_fk_covering_indexes`; the full repo migration still retains `alter role yenedesk_api` for deploy-host/admin-DSN execution, but the Supabase migration API could not run `alter role` and the role was verified safe separately.
- Evidence: live schema verification found all 11 P0 tenant-scoped FK constraints, the expanded ingestion status check including `applying`, RLS enabled with 2 seeded readiness probe rows, and all 7 new FK covering indexes.
- Evidence: live rollback-only FK probes passed for notes/tasks, finance, and meal/AI/ingestion cross-owner references. The Supabase connector role is `BYPASSRLS`, so it cannot produce valid live RLS execution proof; app-role live RLS still requires `POSTGRES_RLS_TEST_DATABASE_URL` for `yenedesk_api` plus two dedicated auth users.
- Evidence: Supabase security advisor still reports only `auth_leaked_password_protection` WARN, which is P1 auth-abuse scope; performance advisor no longer reports unindexed FK findings for the new P0 constraints, only unused-index INFO findings on fresh indexes and existing indexes.
- Evidence: `node --test backend/tests/postgres-live-rls.test.js backend/tests/postgres-migration-safety.test.js` passed with 4 passing migration tests and 1 skipped live-DB test after fixing the live test to match the current `user_secrets` schema without deleting real secrets.
- Evidence: final local backend focused P0 suite passed with 51 passing tests and 1 skipped live-DB test; backend `npm run lint` passed; frontend `npm ci`, `npm test` (183 passing tests), `npm run lint`, and `npm run build` passed; backend final `npm ci --omit=dev` passed; `git diff --check` passed; lockfile diffs are empty.
- Local blocker remains: `POSTGRES_RLS_TEST_DATABASE_URL` is not set, `psql` is not installed, `nginx` is not installed, and `xcrun --find xcodebuild` cannot find Xcode, so live RLS test execution, deploy-host migration execution, nginx config validation, and iOS simulator builds still require the beta infrastructure/developer toolchain.

## Checkpoint 10 - Live origin firewall and Cloudflare permission audit

- Changed: replaced `cloudflare-tunnel-dns.sh` with a reproducible Tunnel/DNS configurator that discovers the zone/account, creates or reuses the `yenedesk-beta` tunnel when permitted, configures remote ingress to `http://127.0.0.1:8080`, deletes stale hostname DNS records, recreates proxied tunnel CNAMEs, and can write the tunnel run token to an operator-only `0600` file outside the repo.
- Changed: added `configure-digitalocean-firewall.sh` and `configure-cloudflared-service.sh`; bootstrap now installs the Tunnel/DNS configurator, DigitalOcean cloud firewall configurator, and cloudflared token-file systemd service configurator into the host shared bin directory.
- Evidence: `bash -n deploy/digitalocean/cloudflare-tunnel-dns.sh`, `bash -n deploy/digitalocean/configure-digitalocean-firewall.sh`, `bash -n deploy/digitalocean/configure-cloudflared-service.sh`, and `bash -n deploy/digitalocean/bootstrap-server.sh` passed; `node --test backend/tests/deploy-ingress.test.js` passed with 11 tests after adding coverage for the Tunnel/DNS configurator, cloud firewall configurator, and token-file cloudflared service.
- Evidence: live DigitalOcean API shows droplet `ubuntu-s-1vcpu-1gb-fra1` active at `165.232.73.7`; created cloud firewall `18f48f80-7251-40b0-bcab-9b43e3c1e32b`, attached it to droplet `573426001`, restricted SSH to the current operator `/32`, and left public `80/443` closed.
- Evidence: live DigitalOcean firewall verifier passed: firewall `18f48f80-7251-40b0-bcab-9b43e3c1e32b` applies to droplet `573426001` and blocks public SSH/`80/443`.
- Evidence: direct-origin verification against `165.232.73.7` timed out on public origin access after the firewall change, which is the expected blocked direct-origin behavior.
- Evidence: after the Cloudflare token permission update, `cloudflare-tunnel-dns.sh` created Tunnel `189be10b-149a-454e-aca7-9f71063c0b79`, configured app/API ingress to `http://127.0.0.1:8080`, wrote the connector run token to `/private/tmp/yenedesk-secrets/cloudflare-tunnel-token.txt` with `0600`, and replaced `app.yenedesk.com` and `api.yenedesk.com` with proxied CNAMEs to `189be10b-149a-454e-aca7-9f71063c0b79.cfargotunnel.com`.
- Evidence: `verify-cloud-edge-apis.sh` passed against the live Cloudflare and DigitalOcean APIs: app/API DNS point to the configured Tunnel, the Tunnel exists and is not deleted, the droplet public IPv4 matches `165.232.73.7`, and the DigitalOcean firewall applies to the droplet while blocking public SSH/`80/443`.
- Evidence: installed `yenedesk-cloudflared.service` on the droplet with `cloudflared tunnel --no-autoupdate run --token-file /etc/cloudflared/yenedesk-tunnel-token`; the service is active, registered four Cloudflare Tunnel connections, and nginx now listens only on `127.0.0.1:8080` for the app/API vhosts.
- Evidence: copied the updated deploy helper scripts into `/opt/yenedesk/shared/bin` on the droplet and ran the live host preflight; `BACKEND_ENV_FILE=/opt/yenedesk/shared/backend.env SYSTEM_CONFIG_DIR=/opt/yenedesk/shared/system /opt/yenedesk/shared/bin/validate-origin-config.sh` passed, including `nginx -t` and `systemd-analyze verify`.
- Evidence: final live origin verification passed: `PUBLIC_ORIGIN_IP=165.232.73.7 APP_HOSTNAME=app.yenedesk.com API_HOSTNAME=api.yenedesk.com bash deploy/digitalocean/verify-origin-ingress.sh` reported that the public origin is closed and Cloudflare hostnames respond.

## Checkpoint 11 - P0 audit closure

- Changed: regenerated package-local lockfiles so `backend/package-lock.json` includes `jose` and `pg`, and `frontend/package-lock.json` includes `@supabase/supabase-js`; a manifest/lockfile consistency script now reports no missing or extra package-local dependency entries.
- Changed: iOS `IntegrationConfig` now prefers cloud per-user integration status under `user.ai` and `user.telegram` while retaining legacy top-level fallback, and decodes the per-user Telegram bot username used by cloud responses.
- Changed: production/cloud Telegram webhook startup/readiness now reject weak secrets shorter than 16 characters, matching deploy validation instead of only checking non-empty values.
- Changed: production DB role safety now rejects extra permissive `user_secrets` RLS policies in addition to requiring the intended `yenedesk_api` owner-scoped backend policy.
- Evidence: exact sequential clean commands passed: `cd backend && npm ci --omit=dev`, then `cd ../frontend && npm ci && npm test --if-present && npm run lint --if-present && npm run build`; frontend reported 183 passing tests and a successful Vite production build.
- Evidence: focused backend P0 suite passed after restoring backend dev dependencies for tests: `node --test backend/tests/cloud-safety.test.js backend/tests/readiness.test.js backend/tests/deploy-ingress.test.js backend/tests/postgres-migration-safety.test.js backend/tests/cloud-workspace.test.js backend/tests/cloud-route-validation.test.js backend/tests/cloud-telegram.test.js backend/tests/telegram-callbacks.test.js backend/tests/telegram-update-rate-limit.test.js backend/tests/cloud-ai-ask.test.js backend/tests/ios-release-safety.test.js backend/tests/mobile-static.test.js` with 44 passing tests and 0 skipped.
- Evidence: after tightening `user_secrets` policy drift checks, `node --test tests/postgres-rls.test.js tests/cloud-safety.test.js tests/readiness.test.js tests/postgres-migration-safety.test.js` passed in `backend` with 23 passing tests and 0 skipped.
- Evidence: live app-role RLS integration test passed on the droplet using the current test file and stricter `postgres.js`, the live `yenedesk_api` app-role `DATABASE_URL` from `/opt/yenedesk/shared/backend.env`, and dedicated auth users `p0-rls-a@yenedesk.invalid` and `p0-rls-b@yenedesk.invalid`; it proved cross-user row hiding, update/delete hiding, RLS readiness, and cross-owner relationship-reference rejection.
- Evidence: live Cloudflare readiness passed through the tunnel: `curl https://api.yenedesk.com/api/ready` returned `status: ok`; live direct-origin verification passed again with the public origin closed and Cloudflare hostnames responding.
- Evidence: `plutil -lint ios/YeneDeskNative/Info.plist ios/YeneDeskNative/Info-Debug.plist` passed; `swiftc -parse ios/YeneDeskNative/Models/Models.swift ios/YeneDeskNativeTests/ValidatorsTests.swift` passed for the touched Swift files. `xcrun --find xcodebuild` and XcodeBuildMCP scheme discovery still fail because this machine has no `xcodebuild`, so native iOS build/simulator tests remain a local toolchain limitation rather than a repo/config pass.
- Evidence: backend `npm run lint --if-present` passed; final `cd backend && npm ci --omit=dev` passed after test/lint execution; `git diff --check` passed.

## Checkpoint 12 - Finding follow-up closure

- Changed: ingestion creation no longer reopens applied, cancelled, or expired source-message conflicts; terminal captures remain terminal before confirmation logic can run.
- Changed: tunnel-only deploy validation now fails non-loopback backend `HOST` values from the runtime env file, detects more public `80/443` nginx listener forms, pins systemd `HOST=127.0.0.1` after `EnvironmentFile`, and defaults deploy verification to nginx on `127.0.0.1:8080`.
- Changed: removed the `SECURITY DEFINER` Telegram helper that returned `user_secrets` ciphertext by chat id; Telegram lookup now returns only owner id, then decrypts the secret inside the owner's RLS context, and startup/readiness reject future `SECURITY DEFINER` functions that touch `user_secrets` or ciphertext.
- Changed: iOS now has explicit `Debug`, `TestFlight`, and `App Store` build configurations; TestFlight/App Store use production plist behavior and host pinning, while Debug keeps local-development separation.
- Changed: fixed the listed P1 gaps needed for controlled beta safety: nginx `/env.js` and `/assets/` redeclare security headers, deleted accounts get an app-layer tombstone that rejects existing Supabase access tokens at the API boundary, Telegram auth failures emit structured log events, known AI provider hosts still receive request-time DNS validation, weather settings are hidden as unavailable in cloud iOS, and the web sidebar labels cloud mode as `Cloud beta`.
- Evidence: focused finding suite passed: `cd backend && node --test tests/cloud-workspace.test.js tests/postgres-rls.test.js tests/postgres-migration-safety.test.js tests/readiness.test.js tests/cloud-telegram.test.js tests/cloud-route-validation.test.js tests/ai-outbound-policy.test.js tests/deploy-ingress.test.js tests/mobile-static.test.js` with 70 passing tests and 0 skipped.
- Evidence: full backend suite passed: `npm -w @yenedesk/backend test` with 410 passing tests, 1 skipped live-DB test, and 0 failures; `npm -w @yenedesk/backend run lint` passed.
- Evidence: frontend checks passed: `npm -w @yenedesk/frontend test -- Sidebar.test.jsx Settings.test.jsx` with 20 passing tests, plus `npm -w @yenedesk/frontend run lint` and `npm -w @yenedesk/frontend run build`.
- Evidence: deploy/static checks passed: `bash -n deploy/digitalocean/validate-cloud-env.sh deploy/digitalocean/validate-origin-config.sh deploy/digitalocean/deploy.sh deploy/digitalocean/verify.sh deploy/digitalocean/verify-origin-ingress.sh`, `plutil -lint ios/YeneDeskNative/Info.plist ios/YeneDeskNative/Info-Debug.plist`, and `git diff --check`.
- Evidence: native iOS verification passed with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`: `xcodebuild -list -project ios/YeneDeskNative.xcodeproj` listed `Debug`, `TestFlight`, and `App Store`; `xcodebuild test -project ios/YeneDeskNative.xcodeproj -scheme YeneDeskNative -destination 'id=EEBE2A66-41C5-44D5-B505-510B4C369946' -derivedDataPath /private/tmp/yenedesk-deriveddata -parallel-testing-enabled NO` executed 66 tests with 0 failures; `xcodebuild build -project ios/YeneDeskNative.xcodeproj -scheme YeneDeskNative -configuration 'App Store' -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath /private/tmp/yenedesk-deriveddata-appstore CODE_SIGNING_ALLOWED=NO` succeeded.
- Evidence: live Supabase migrations applied to project `fsexqfgmybktohbroxyl`: `remove_definer_user_secret_lookup` and `deleted_accounts_tombstone`.
- Evidence: live function verification returned `old_secret_lookup_count = 0`, `owner_lookup_count = 1`, and `owner_lookup_mentions_secret_material = false`.
- Evidence: live deleted-account verification returned RLS enabled, the `deleted_accounts backend owned rows` policy present, and `yenedesk_api` granted select/insert/update.
