# YeneDesk Remediation Review — Report

## Phase 1 — Baseline state
- Working dir: `/Users/mac/Desktop/YeneDesk_clean_main`
- Tree clean: no (`?? REMEDIATION_REVIEW_PLAN.md`, `?? REVIEW_REPORT.md`)
- PROGRESS.md tasks: DONE 39 / DEFERRED 0 / TODO 4 / BLOCKED 3
- BLOCKED-*.md files at root: `BLOCKED-T-1001.md`, `BLOCKED-T-502.md`, `BLOCKED-T-803.md`
- Backend tests: 209 passing (`npm test`, escalated run)
- Frontend tests: 27 passing (`npm test`, escalated run; below plan target 35)
- Ops tests: 16 passing (`npm test`, escalated run)
- npm audit (critical / high): 0 / 0 (`npm audit --omit=dev --json`, escalated run)
- Lint (backend / frontend / ops): 0 / 0 / 0
- Plan §1 invariants passing: 11 of 19
- Docker builds: skipped (`command -v docker` returned no path)
- Auth+CSRF round-trip: skipped (no running backend)

## Phase 2 — Per-task verdicts

Note: the prompt says 47 tasks, but `IMPLEMENTATION_PLAN.md` §3 contains 49 task IDs (`T-001`..`T-1002`). This table covers all 49.

| Task | Verdict | Evidence | Notes |
|------|---------|----------|-------|
| T-001 | PASS | `backend/.eslintrc.cjs:1`; `npm -w @yenedesk/backend run lint` exit 0 | Backend lint exists and runs with warnings only. |
| T-002 | PASS | `.github/workflows/ci.yml:17`, `.github/workflows/ci.yml:34` | CI lint job runs backend/frontend/ops lint. |
| T-003 | PASS | `PROGRESS.md:1`; `scripts/verify-plan.sh` executable (`-rwxr-xr-x`) | Verification script exists. |
| T-101 | PARTIAL | `backend/package.json:28`; `npm audit --omit=dev --json` reports 0 critical/high | Plan state check asks for `sanitize-html` `^2.18.0` or later; current is `^2.17.4`. |
| T-102 | PASS | `grep -rn "actionConfirmation" ops-dashboard/server/app.js` exit 1; `ops-dashboard/tests/regressions.test.js` test 11 passed | No app.js leak found. |
| T-103 | PASS | `ops-dashboard/server/app.js:284`, `ops-dashboard/tests/regressions.test.js:41` | Mutating route enumeration test passed. |
| T-104 | PASS | `ops-dashboard/README.md:44`; `ops-dashboard/server/app.js:50` | Mutation policy documented; allowlist exported. |
| T-105 | PASS | `backend/validators/finance.js:134` | `file_id` uses UUID validation. |
| T-106 | PASS | `backend/routes/finance.js:419`; backend route tests 18-19 passed | Upload commit path is resolved/guarded and tested. |
| T-107 | PASS | `backend/routes/finance.js:140`; backend route test 20 passed | Parenthesized amount normalization tested. |
| T-201 | PASS | `backend/lib/integrations/query-executor.js:187`; backend query test 81 passed | Finance query excludes soft-deleted transactions. |
| T-202 | PASS | `backend/routes/notes.js:330`, `backend/routes/notes.js:363`; backend route tests 3-5 passed | Notes PATCH can clear content to SQL NULL. |
| T-203 | PASS | `backend/routes/finance.js:582`; backend route tests 14-15 passed | Finance category PATCH uses dynamic fields and rejects null for NOT NULL fields. |
| T-204 | PASS | `backend/routes/finance.js:586`; backend route tests 16-17 passed | Transaction PATCH accepts nullable note. |
| T-205 | PASS | `backend/routes/meals.js:42`; backend route test 23 passed | Recipe PATCH uses dynamic fields and nullable fields clear. |
| T-206 | PASS | `backend/routes/meals.js:117`; backend route test 24 passed | Meal plan PATCH uses dynamic fields and nullable fields clear. |
| T-207 | PASS | `backend/routes/tasks.js:250`, `backend/routes/tasks.js:273`; backend route tests 7-9 passed | Reorder filters open, non-deleted tasks. |
| T-208 | PASS | `backend/routes/tasks.js:312`; backend route tests 10-12 passed | Self, deleted-parent, and descendant parent updates are rejected. |
| T-209 | PASS | `backend/lib/scheduler.js:235`, `backend/lib/scheduler.js:258`; scheduler test 94 passed | Per-row generated counter is scoped inside row loop. |
| T-210 | PASS | `backend/lib/settings-store.js:73`, `backend/lib/settings-store.js:81`; settings test 101 passed | Null settings delete stored row and GET reflects null. |
| T-301 | PARTIAL | `backend/lib/settings-store.js:44`; `backend/lib/dates.js:35` | `getUserTimezone()` exists with 1-minute cache, but it is exported from `settings-store`, not `lib/dates.js` as the state check specifies. |
| T-302 | PASS | `backend/lib/integrations/query-executor.js:10`; query tests 61-67 passed | Date range resolution uses user timezone helper and no local Date getters for today math. |
| T-303 | PASS | `backend/routes/dashboard.js:257`; backend dashboard test 97.2 passed | Dashboard summary uses user timezone; weather fetch remains external. |
| T-304 | PASS | `frontend/src/hooks/useDashboardData.js:1`; grep for `getLocalDateString|getWeekStart` returned no hits | Frontend dashboard local date helpers removed. |
| T-401 | PASS | `backend/routes/dashboard.js:352`, `backend/routes/dashboard.js:482`; backend dashboard test 97.3 passed | Seven-day series are returned; finance filters deleted rows. |
| T-402 | PASS | `swiftc -parse ios/YeneDeskNative/YeneDeskNativeApp.swift` exit 0 | Swift parse check succeeded. |
| T-403 | PASS | `frontend/src/hooks/useDashboardData.js:83`; `frontend/src/test/Home.test.jsx` exists | Two `useQuery` calls and no `Promise.allSettled`. |
| T-501 | PASS | `frontend/src/hooks/useFinanceData.js:22`, `frontend/src/hooks/useFinanceData.js:46` | Finance hook uses Query/Mutation. |
| T-502 | FAIL | `frontend/src/hooks/useMealsData.js:1`, `frontend/src/hooks/useMealsData.js:35`; `BLOCKED-T-502.md:3` | Meals hook still uses `useState`/`useEffect` and manual fetch/reload. |
| T-503 | PASS | `frontend/src/hooks/useReviewData.js:108` | Review hook uses Query. |
| T-504 | PASS | `frontend/src/hooks/useInboxData.js:9`, `frontend/src/hooks/useInboxData.js:19` | Inbox hook uses Query/Mutation. |
| T-505 | FAIL | `frontend/src/modules/Notes.jsx:66`, `frontend/src/modules/Notes.jsx:96`; `frontend/src/pages/Settings.jsx:199` | Raw/ad-hoc fetch and client-side search remain outside Query/Mutation migration. |
| T-601 | PASS | `backend/lib/session.js:7`, `backend/routes/auth.js:80`; auth tests passed | PBKDF2-SHA512 storage and change-password route exist. |
| T-602 | PASS | `backend/lib/session.js:175`, `backend/lib/session.js:241`; auth route test 5 passed | Session CSRF claim and cookie are issued. |
| T-603 | PASS | `backend/lib/auth.js:29`; `frontend/src/lib/api.js:47`; auth route tests 5-6 passed | CSRF enforced for session non-GET; API key bypass tested. |
| T-701 | PASS | `backend/lib/http-client.js:1`; `backend/routes/dashboard.js:108`; http-client tests passed | External fetches use `fetchWithTimeout`; no raw `await fetch(` in backend routes/lib grep. |
| T-702 | PASS | `backend/lib/scheduler.js:271`; `backend/lib/backup.js:1`; scheduler backup tests passed | Backup schedule and status settings are persisted. |
| T-703 | PASS | `backend/tests/fireworks.test.js` test 47; `backend/tests/telegram-service.test.js` test 119 | Multiple parsed actions are preserved and applied in a transaction. |
| T-704 | PASS | `node -e "require('./backend/lib/integrations/ai-workspace')"` prints OK; `grep -rn "require.*fireworks" backend/` exit 1 | Provider-neutral module resolves; no Fireworks requires. |
| T-801 | PASS | `package.json:6`; `ls shared/schemas` absent; source grep for `@yenedesk/schemas` has no source hits | Only plan/review docs mention the removed package. |
| T-802 | PASS | `ls ios/Packages/YeneDeskKit 2>/dev/null` exit 1/no output | Dead iOS package absent. |
| T-803 | UNVERIFIABLE | `command -v docker` returned no path; `BLOCKED-T-803.md:3` | Docker build cannot be verified in this environment. |
| T-901 | FAIL | `frontend/src/modules/Notes.jsx:66`, `frontend/src/modules/Notes.jsx:96` | Notes still fetches full list and filters client-side; no debounced `/api/notes/search` Query path. |
| T-902 | FAIL | `wc -l frontend/src/pages/Settings.jsx` = 981; `find frontend/src/pages/settings` no files | Settings remains above 300 lines and has no section components. |
| T-903 | PASS | `wc -l frontend/src/pages/Home.jsx` = 283; `frontend/src/pages/home/FocusList.jsx` exists | Home split below 300 lines. |
| T-904 | FAIL | `find frontend/src -name '*Home*.test*' -o -name '*Inbox*.test*' -o -name '*Notes*.test*'` returns `Home.test.jsx` and `useInboxData.test.jsx` only; frontend tests 27 < 35 | Required page-level Inbox and Notes tests are missing. |
| T-905 | PASS | `backend/tests/sanitize.test.js` passed; `grep -n "no longer mounts" ios/README.md` no hits | Sanitize policy test exists and iOS README phrase removed. |
| T-1001 | PASS | `backend/package.json:16`, `frontend/package.json:9`, `ops-dashboard/package.json:14`, `.github/workflows/ci.yml:17` | Current state has all lint scripts and CI lint job; root blocker file is stale. |
| T-1002 | FAIL | `backend/package.json:26`; `ops-dashboard/package.json:27`; `npm audit --omit=dev --json` 0 high/critical | Plan state check requires `express-rate-limit >=8.6.0`; both workspaces are `^8.5.2`. |

## Phase 3 — Cross-cutting findings

### F-1 — Root blocker files remain
- Severity: high
- Affected tasks: T-502, T-803, T-1001
- Evidence: `find . -maxdepth 1 -name 'BLOCKED-*.md' -print` returned `./BLOCKED-T-803.md`, `./BLOCKED-T-502.md`, `./BLOCKED-T-1001.md`; plan §1 requires no root blocker files.
- Recommended action: Resolve or reclassify each blocker, then remove stale root markers once the underlying task state is known. T-502 is a real implementation gap; T-803 is environment-unverified; T-1001 appears stale because the lint scripts and CI job exist.

### F-2 — Frontend Query rollout is incomplete
- Severity: high
- Affected tasks: T-502, T-505
- Evidence: `frontend/src/hooks/useMealsData.js:1`, `frontend/src/hooks/useMealsData.js:35`; `grep -rn "useState\|useEffect" frontend/src/hooks/use{Finance,Meals,Review,Inbox}Data*` returns useMealsData hits.
- Recommended action: Migrate `useMealsData` to `useQuery`/`useMutation`, add/repair its hook test, and rerun the global ad-hoc fetch audit.

### F-3 — Notes FTS task is not implemented
- Severity: low
- Affected tasks: T-901
- Evidence: `frontend/src/modules/Notes.jsx:66` fetches `/api/notes`; `frontend/src/modules/Notes.jsx:96` filters client-side.
- Recommended action: Switch Notes search to a debounced Query against `/api/notes/search` and keep tag/kind behavior explicit.

### F-4 — Settings split is not implemented
- Severity: low
- Affected tasks: T-902
- Evidence: `wc -l frontend/src/pages/Settings.jsx` reports 981; no `frontend/src/pages/settings/` files exist.
- Recommended action: Extract the planned Settings sections until the page is below the plan’s 300-line threshold.

### F-5 — Page-level frontend test target is below plan
- Severity: low
- Affected tasks: T-904
- Evidence: `npm test` reports frontend 27 tests, below the plan target of 35; file scan shows `frontend/src/test/Home.test.jsx` and `frontend/src/hooks/useInboxData.test.jsx`, but no Notes page test.
- Recommended action: Add the missing page-level Inbox and Notes tests and bring frontend test count to the stated threshold.

### F-6 — Dependency state does not match version floor
- Severity: high
- Affected tasks: T-1002
- Evidence: `backend/package.json:26` and `ops-dashboard/package.json:27` both set `express-rate-limit` to `^8.5.2`, while the task requires `>=8.6.0`.
- Recommended action: Reconcile the plan with the available package versions or bump both manifests/lockfiles to a version satisfying the stated floor.

### F-7 — T-301 helper lives in a different module than specified
- Severity: medium
- Affected tasks: T-301
- Evidence: `backend/lib/settings-store.js:44` defines `getUserTimezone`; `backend/lib/dates.js:35` exports only `getLocalDateString`, `nowInTimezone`, and `addDays`.
- Recommended action: Either move/re-export `getUserTimezone` through `lib/dates.js` or amend the plan/ledger to document the intentional module choice.

### F-8 — Docker verification unavailable
- Severity: medium
- Affected tasks: T-803
- Evidence: `command -v docker` returned no path; `BLOCKED-T-803.md:3` documents the required docker build verification.
- Recommended action: Run the two root-context Docker builds in a Docker-capable environment and update the blocker/result accordingly.

### F-9 — Soft-delete consistency passed
- Severity: none
- Affected tasks: T-201, T-401
- Evidence: `backend/lib/integrations/query-executor.js:187`, `backend/routes/dashboard.js:299`, `backend/routes/dashboard.js:310`, `backend/routes/dashboard.js:394`, `backend/routes/dashboard.js:409`.
- Recommended action: None.

### F-10 — Timezone consistency passed with one allowed generatedAt use
- Severity: none
- Affected tasks: T-302, T-303
- Evidence: `backend/lib/integrations/query-executor.js:10` uses timezone helper; `backend/routes/dashboard.js:257` uses `nowInTimezone(getUserTimezone())`; `backend/routes/dashboard.js:500` uses `new Date().toISOString()` only for response metadata.
- Recommended action: None.

### F-11 — Mutation policy runtime coverage passed
- Severity: none
- Affected tasks: T-103, T-104
- Evidence: `ops-dashboard/tests/regressions.test.js:41`, `ops-dashboard/tests/regressions.test.js:82`; ops-dashboard test 8 passed.
- Recommended action: None.

### F-12 — Scope boundary passed
- Severity: none
- Affected tasks: Section 7, AI overhaul boundary
- Evidence: `rg` found Hono/Bun/Drizzle/OpenAPI/Sentry mentions only in plan/review documentation and comments; no `lib/ai/observer.js`, `lib/ai/retry.js`, `lib/ai/agent.js`, `lib/ai/tools/registry.js`, `ai_calls`, `ai_conversations`, or `ai_messages` implementation files/tables were found.
- Recommended action: None.

## Summary

- PROGRESS.md claim: 39 DONE, 0 DEFERRED, 4 TODO, 3 BLOCKED
- Phase 2 actual: PASS 40 / PARTIAL 2 / FAIL 6 / REGRESSION 0 / UNVERIFIABLE 1 / DEFERRED-OK 0
- Ledger vs reality mismatches: 9
- BLOCKED-*.md files at root: `BLOCKED-T-1001.md`, `BLOCKED-T-502.md`, `BLOCKED-T-803.md`
- Cross-cutting findings: 12 (high: 3, medium: 2, low: 3)

## Recommendations

1. Finish T-502 and T-505 together: migrate `useMealsData`, repair/add tests, and clear the global ad-hoc fetch invariant.
2. Resolve T-1002’s version-floor mismatch for `express-rate-limit` in backend and ops-dashboard.
3. Verify T-803 in a Docker-capable environment, then remove or update `BLOCKED-T-803.md`.
4. Complete the remaining Milestone 9 work: Notes FTS search, Settings split, and page-level Notes/Inbox tests.
5. Clean up stale ledger/blocker state, especially `BLOCKED-T-1001.md`, because current disk state satisfies the lint/CI requirements.
