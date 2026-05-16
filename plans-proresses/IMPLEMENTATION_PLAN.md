# YeneDesk Remediation Plan

**Scope:** Fix every real issue identified in `REVIEW.md` and `REVIEW-2.md` against the
codebase at HEAD of branch `claude/stupefied-elbakyan-208b6a` (commit `679a8df`,
"Update commit message generation"). No speculative rewrites — every change either
fixes a named issue or is the most direct way to fix one.

Both reviews target the same codebase. REVIEW-2.md was generated at a slightly
earlier snapshot, so a few of its line numbers no longer line up; the underlying
findings still apply. REVIEW.md's findings about `ops-dashboard/`, `shared/schemas/`,
`Dockerfile.*`, finance CSV import, `parent_task_id`, `scheduler.js`, and Settings
`backup.schedule` are all valid against the current code.

---

## 1. Goal and success criteria

**Done means:** every issue in the traceability matrix (Section 2) is either marked
fixed (with a passing verification) or marked DEFERRED with a justification, AND the
following checks all pass from a clean clone.

### Verifiable success criteria

Each criterion is checkable by running a command or grepping a file. The
executing agent considers the plan complete only when **every** box is satisfied.

- [ ] `npm test` exits 0 with backend ≥ 195 tests passing, frontend ≥ 35 tests
      passing, ops-dashboard ≥ 16 tests passing (baseline was 169 / 21 / 13;
      new tests are added in this plan).
- [ ] `npm audit --omit=dev` reports **0 critical** and **0 high** advisories
      across the workspace.
- [ ] `npm run lint` (added in Milestone 0) exits 0 for backend, frontend, and
      ops-dashboard workspaces.
- [ ] `node -e "require('./backend/lib/integrations/ai-workspace')"` resolves
      (file renamed from `fireworks.js`); `grep -rn "require.*fireworks" backend/` returns no
      hits outside `tests/` (back-compat aliases retained in tests only).
- [ ] `grep -rn "@yenedesk/schemas" .` returns no hits in `backend/`, `frontend/`,
      or `ops-dashboard/`; `shared/schemas/` directory does not exist;
      `package.json` root workspaces list omits `shared/schemas`.
- [ ] `ls ios/Packages/YeneDeskKit 2>/dev/null` returns nothing
      (directory removed).
- [ ] `docker build -f Dockerfile.backend .` and `docker build -f Dockerfile.frontend .`
      both succeed when run from the repo root.
- [ ] `curl -sS -X POST http://localhost:3010/api/auth/login -H 'content-type:
      application/json' -d '{"password":"WRONG"}'` returns 401, then
      `... -d '{"password":"CORRECT"}'` returns 200 + session cookie + CSRF
      cookie. A `POST /api/notes` without the CSRF header returns 403; with it,
      returns 201.
- [ ] `grep -rn "COALESCE(?" backend/routes/` returns hits only in
      `backend/routes/tasks.js` `recurrence_group_id` line (intentional) — no
      other PATCH route uses `COALESCE(?, col)` for nullable fields.
- [ ] `curl -X PATCH http://.../api/notes/1 -d '{"content":null}'` clears the
      content field to `NULL` in SQLite (verified by integration test).
- [ ] `curl -X PATCH http://.../api/tasks/reorder -d '{"ids":[<deleted_id>]}'`
      does not change `sort_order` on soft-deleted rows (integration test).
- [ ] `curl http://.../api/dashboard/summary` response includes
      `dailySpend`, `dailyWorkouts`, `dailyMealCount`, `dailyTaskCounts`
      arrays of length 7 (one per day for the last 7 days, oldest first).
- [ ] `grep -n "Promise.allSettled" frontend/src/hooks/useDashboardData.js`
      returns no hits (hook now uses `useQuery` against `/api/dashboard/summary`
      + `/api/dashboard/open-loops`).
- [ ] `grep -rn "useState\|useEffect" frontend/src/hooks/use{Finance,Meals,Review,Inbox}Data*` returns
      no remaining ad-hoc fetch state machinery (all five hooks use TanStack
      Query).
- [ ] `grep -rn "actionConfirmation" ops-dashboard/server/app.js` returns hits
      only inside `requireMutationConfirmation` and audit log calls — `publicConfig`
      does not include the phrase.
- [ ] `grep -rn "ALL_MUTATING_ROUTES" ops-dashboard/tests/` returns at least one
      hit: a regression test enumerates every mutating `/admin-api/*` route
      and asserts `requireMutationConfirmation` is wired.
- [ ] `grep -n "fetchWithTimeout" backend/routes/dashboard.js
      backend/lib/ai/client.js backend/lib/integrations/telegram-api.js` shows
      every external `fetch(` call replaced.
- [ ] No `BLOCKED-*.md` files exist in repo root.
- [ ] `PROGRESS.md` exists with every task marked DONE (or DEFERRED with
      reason).

---

## 2. Issue-to-task traceability matrix

| ID | Source | Location | Description | Task IDs |
|----|--------|----------|-------------|----------|
| I-01 | REVIEW-2 §9 #1, REVIEW §7 | `backend/package.json:14`, `backend/lib/sanitize.js` | `sanitize-html@2.17.3` critical CVE GHSA-rpr9-rxv7-x643 | T-101 |
| I-02 | REVIEW §9 #1 | `ops-dashboard/server/app.js:48-55, 105-107` | `publicConfig` returns `actionConfirmation`; UI doesn't need to learn the phrase | T-102 |
| I-03 | REVIEW §9 #1 | `ops-dashboard/server/app.js:271, 300, 325, 400, 412, 440, 457-516` | Many mutating ops-dashboard routes skip `requireMutationConfirmation` | T-103, T-104 |
| I-04 | REVIEW §9 #2 | `Dockerfile.backend:3-5`, `Dockerfile.frontend:3-8` | Dockerfiles don't copy `shared/schemas` so `npm ci` fails on `file:../shared/schemas` | T-801, T-802 (depends on I-19 outcome) |
| I-05 | REVIEW §9 #3 | `backend/lib/integrations/query-executor.js:188-200` | `queryFinance` aggregation missing `t.deleted_at IS NULL` | T-201 |
| I-06 | REVIEW §9 #4, REVIEW §3 | `backend/routes/finance.js:410-414, 132-138`, `backend/validators/finance.js:128` | CSV `file_id` path-traversal; `normalizeAmount('(45.00)')` returns +45 instead of -45 | T-105, T-106, T-107 |
| I-07 | REVIEW §9 #5, REVIEW §2 | `shared/schemas/`, `backend/package.json:20`, `frontend/package.json:13` | `@yenedesk/schemas` declared but never imported; incomplete schemas | T-801 |
| I-08 | REVIEW-2 §9 #2 | `ios/YeneDeskNative/Networking/APIClient.swift:106-108`, `ios/README.md` | iOS sends no auth header and disables cookies | T-905 (docs only, per user decision to defer iOS auth) |
| I-09 | REVIEW-2 §9 #3, REVIEW §3 | `backend/routes/notes.js:316`, `backend/routes/finance.js:31,105`, `backend/routes/meals.js:42-47, 119` | `COALESCE(?, col)` pattern silently drops attempts to NULL a field | T-202, T-203, T-204, T-205, T-206 |
| I-10 | REVIEW-2 §9 #4 | `frontend/src/hooks/useDashboardData.js:115-249` | Web dashboard fires 8 parallel fetches and recomputes signals locally | T-401, T-403 |
| I-11 | REVIEW-2 §9 #5, REVIEW §4 | `backend/routes/tasks.js:248-275` | Task reorder accepts arbitrary IDs; doesn't filter soft-deleted; back-compat `/reorder` has no view scope | T-207 |
| I-12 | REVIEW §4 | `backend/routes/tasks.js:290-333` | `parent_task_id` PATCH lacks self/cycle check | T-208 |
| I-13 | REVIEW §4 | `backend/lib/scheduler.js:170-197` | Recurring-transaction `generated` counter accumulates across rows; later rows mis-stamp `last_generated_at` | T-209 |
| I-14 | REVIEW-2 §4, REVIEW §4 | `backend/lib/dates.js`, `backend/lib/integrations/query-executor.js:8-55`, `frontend/src/hooks/useDashboardData.js:4-8` | Three implementations of `getLocalDateString`; `resolveDateRange` ignores user timezone | T-301, T-302, T-303, T-304 |
| I-15 | REVIEW §3 | `backend/routes/settings.js:57-68` | Nullable settings stored as `''`, returned as empty string | T-210 |
| I-16 | REVIEW §3, REVIEW §4 | `frontend/src/pages/Settings.jsx:655-667`, `backend/lib/scheduler.js` | Settings exposes `backup.schedule` but no scheduler honors it | T-702 |
| I-17 | REVIEW §3 | `backend/lib/integrations/fireworks.js:412-430, 497-507` | AI parser reads only the first tool call; multi-action messages truncated | T-703 |
| I-18 | REVIEW §3, REVIEW-2 §4 | `backend/routes/dashboard.js:101-111`, `backend/lib/ai/client.js:65-69`, `backend/lib/integrations/telegram-api.js` | External fetches have no timeout/abort | T-701 |
| I-19 | REVIEW §3, REVIEW §9 #5 | `shared/schemas/`, root `package.json:6-13` | Phantom architecture: shared schemas package declared but unused, incomplete | T-801 |
| I-20 | REVIEW §2 | `ios/Packages/YeneDeskKit/` | Parallel iOS package not imported by the app | T-802 |
| I-21 | REVIEW §5, REVIEW-2 §5 | `backend/routes/auth.js:53`, `backend/lib/session.js:34-45` | `ADMIN_PASSWORD` compared plaintext via `safeCompare`; inconsistent with ops dashboard's PBKDF2 | T-601 |
| I-22 | REVIEW §5, REVIEW-2 §5 | `backend/lib/session.js`, `backend/routes/auth.js` | No CSRF token on cookie-authed mutations | T-602, T-603 |
| I-23 | REVIEW-2 §3 | `frontend/src/pages/Settings.jsx`, `frontend/src/pages/Home.jsx`, `frontend/src/modules/Notes.jsx`, `frontend/src/modules/Finance.jsx` | Pages too large (981 / 590 / 677 / 618 lines) — targeted splits per user decision | T-902, T-903 |
| I-24 | REVIEW-2 §3, REVIEW §6 | `frontend/src/hooks/{useFinanceData,useMealsData,useReviewData,useInboxData}.js` | `useEffect` + manual loading state everywhere; React Query installed but used only in Tasks | T-501, T-502, T-503, T-504, T-505 |
| I-25 | REVIEW-2 §2 | `backend/lib/sanitize.js`, `frontend/src/lib/sanitize.js` | Sanitization allowlist duplicated; "keep both in sync" comment | T-905 |
| I-26 | REVIEW-2 §2 | `backend/lib/integrations/fireworks.js` and importers | "Fireworks" name leak — file is provider-agnostic | T-704 |
| I-27 | REVIEW §6 | `frontend/src/modules/Notes.jsx:96-110` | Notes page filters client-side over full list; backend FTS unused | T-901 |
| I-28 | REVIEW-2 §8, REVIEW §8 | `.github/workflows/ci.yml`, backend has no eslint config | No ESLint in CI for any workspace; backend has no eslint config | T-001, T-002, T-1001 |
| I-29 | REVIEW-2 §8 | `frontend/src/test/`, no page-level tests for Home/Inbox/Notes | Page-level tests missing | T-904 |
| I-30 | REVIEW-2 §3 (mass duplication) | All POST/PATCH routes | "Create then SELECT" pattern repeated ~30 times | DEFERRED — minor, no correctness impact; SQLite `RETURNING` swap is mechanical refactor, not bug fix |
| I-31 | REVIEW-2 §4 | `backend/lib/integrations/fireworks.js:448-462` | `looksLikePromptLeak` is denylist regex | DEFERRED — user explicitly skipped (defense-in-depth only) |
| I-32 | REVIEW-2 §4 | `backend/lib/integrations/fireworks.js:485-510` | No token budget enforcement on context size | DEFERRED — user explicitly skipped |
| I-33 | REVIEW-2 §4 | `backend/lib/integrations/telegram-service.js:93` | Follow-up question detection is heuristic | DEFERRED — user explicitly skipped |
| I-34 | REVIEW-2 §4 | various tables | Soft-delete vs hard-delete inconsistency across domains | DEFERRED — REVIEW-2 itself says "probably fine for a single-user app"; deletion semantics are intentional |
| I-35 | REVIEW-2 §3 | `frontend/src/components/...` decorative classes | "uppercase tracking-widest font-data" repeated everywhere | DEFERRED — out of scope per user (target splits only, no full refactor) |
| I-36 | REVIEW §8 | no Dependabot config | No automated dep updates | DEFERRED — user did not select |
| I-37 | REVIEW §8 | no docker build CI job | No CI coverage of Dockerfiles | DEFERRED — user did not select |
| I-38 | REVIEW §8 | no iOS CI build | iOS regressions caught only locally | DEFERRED — user did not select |
| I-39 | REVIEW §6 | `frontend/src/modules/Finance.jsx` uses `window.prompt` | Prototype interaction | DEFERRED — out of scope; pre-existing UI debt |
| I-40 | REVIEW-2 §7 | `express ^4.18.2` | Express 4 in maintenance | DEFERRED — both reviews say not a real problem |
| I-41 | REVIEW-2 §7 | `better-sqlite3 ^9.2.2` | Newer 12.x available | DEFERRED — works fine; `RETURNING` not adopted (see I-30) |

---

## 3. Task breakdown

Tasks are numbered by milestone. Each task lists files, steps, verification,
rollback, and dependencies. The agent must complete tasks in order within a
milestone; milestones may overlap only where dependencies permit (noted).

### Milestone 0 — Verification harness

Required before any other work. The current backend has no ESLint config; the
plan depends on lint as a gate.

#### T-001 — Add backend ESLint config

- **Goal:** Backend has a working `npm run lint` script that exits 0 on the
  current code.
- **Files to touch:**
  - `backend/.eslintrc.cjs` (new)
  - `backend/package.json` (add `"lint": "eslint ."` script and `eslint` devDep)
  - `backend/.eslintignore` (new — exclude `node_modules`, `tests/fixtures`)
- **Steps:**
  1. Add `eslint@^9.36.0`, `globals@^16.4.0` to `backend/devDependencies` (match
     frontend versions).
  2. Create `backend/.eslintrc.cjs` extending `eslint:recommended` with
     `env: { node: true, es2024: true }`, `parserOptions: { ecmaVersion: 'latest',
     sourceType: 'script' }`, and overrides for test files that enable
     `node:test` globals.
  3. Add `"lint": "eslint ."` to `backend/package.json` scripts.
  4. Run `npm -w @yenedesk/backend run lint`. Fix any errors. If the existing
     code has unused-variables or no-unused-expressions complaints, add
     `eslint-disable-next-line` comments OR adjust the rule to `warn`. Goal is
     zero **errors** on first run, not zero warnings.
- **Verification:** `npm -w @yenedesk/backend run lint && echo OK` prints `OK`.
- **Rollback:** Delete the new files and the lint script entry.
- **Depends on:** none.

#### T-002 — Wire ESLint into CI

- **Goal:** CI fails when lint fails for any workspace.
- **Files to touch:** `.github/workflows/ci.yml`
- **Steps:**
  1. Add a new job `lint` that runs after checkout + setup + `npm ci`:
     ```yaml
     - run: npm -w @yenedesk/backend run lint
     - run: npm -w @yenedesk/frontend run lint
     - run: npm -w @yenedesk/ops-dashboard run lint
     ```
  2. Ensure existing `frontend/eslint.config.js` and
     `ops-dashboard/eslint.config.js` lint scripts pass locally first.
- **Verification:** `act -j lint` locally OR pushing to a feature branch runs
  the new job. `npm -w @yenedesk/backend run lint && npm -w @yenedesk/frontend run lint && npm -w @yenedesk/ops-dashboard run lint` all succeed locally.
- **Rollback:** Remove the lint job from `ci.yml`.
- **Depends on:** T-001.

#### T-003 — Initialise PROGRESS.md and verification scripts

- **Goal:** The agent's progress record exists and the full verification suite
  can be run with one command.
- **Files to touch:**
  - `PROGRESS.md` (new)
  - `scripts/verify-plan.sh` (new) — wraps the full success-criteria check
- **Steps:**
  1. Copy the template in Section 5 into `PROGRESS.md`.
  2. Write `scripts/verify-plan.sh` that runs in order: `npm ci`, `npm test`,
     `npm audit --omit=dev --audit-level=high`, `npm -w @yenedesk/backend run lint`,
     `npm -w @yenedesk/frontend run lint`, `npm -w @yenedesk/ops-dashboard run lint`.
     Exit non-zero on any failure.
  3. `chmod +x scripts/verify-plan.sh`.
- **Verification:** `bash scripts/verify-plan.sh` runs to completion and exits
  0 (post-T-001) or exits non-zero with a clear failure (pre-fix state).
- **Rollback:** Delete the files.
- **Depends on:** T-001.

### Milestone 1 — Critical security patches

The sanitize-html CVE and ops-dashboard mutation safety are the highest-impact
items. Address before any other code change so the agent's later work runs
against a non-vulnerable baseline.

#### T-101 — Bump sanitize-html

- **Goal:** Critical CVE GHSA-rpr9-rxv7-x643 closed.
- **Files to touch:** `backend/package.json`, `backend/package-lock.json` (auto)
- **Steps:**
  1. Edit `backend/package.json` to `"sanitize-html": "^2.18.0"`.
  2. From repo root: `npm install`.
  3. Run `npm audit --omit=dev`. Expect 0 critical advisories. The
     `ip-address`/`express-rate-limit` moderate advisory may remain — handle
     in T-1002 (bump express-rate-limit).
- **Verification:**
  - `npm audit --omit=dev --audit-level=critical` exits 0.
  - `npm -w @yenedesk/backend test -- --test-name-pattern=sanitiz` passes.
- **Rollback:** Revert manifest + lockfile.
- **Depends on:** none.

#### T-102 — Stop leaking `actionConfirmation`

- **Goal:** `/admin-api/auth/status` and all `publicConfig` consumers stop
  returning the confirmation phrase.
- **Files to touch:** `ops-dashboard/server/app.js`
- **Steps:**
  1. Remove the `actionConfirmation: config.actionConfirmation` line from
     `publicConfig` (line 54).
  2. Audit every UI use of `config.actionConfirmation` in `ops-dashboard/src/`.
     Replace with a UI-side constant or a per-action label fetched from a new
     authenticated endpoint that returns the phrase only if the caller has a
     valid session AND `enableMutations` is true.
- **Verification:**
  - `grep -rn "actionConfirmation" ops-dashboard/server/app.js` shows hits only
    inside `requireMutationConfirmation` middleware and audit log calls, not
    inside `publicConfig`.
  - New test `ops-dashboard/tests/regressions.test.js`: GET
    `/admin-api/auth/status` (no session) — assert response JSON
    `.config.actionConfirmation` is `undefined`.
- **Rollback:** Restore the line.
- **Depends on:** none.

#### T-103 — Audit all mutating ops-dashboard routes

- **Goal:** Every state-changing `/admin-api/*` route requires
  `requireMutationConfirmation` (or is explicitly exempt with a documented
  reason: login/logout/session-renew).
- **Files to touch:** `ops-dashboard/server/app.js`,
  `ops-dashboard/tests/regressions.test.js`
- **Steps:**
  1. Build a list of every `app.{post,put,patch,delete}` under `${ADMIN_PREFIX}`.
     Existing wired-up routes: `/deployments/deploy`, `/deployments/rollback`,
     `/ci/deploy`, `/integrations/telegram/set-webhook`,
     `/integrations/telegram/delete-webhook`, conditionally `/services/restart-backend-systemd`.
  2. For each unwired mutating route, add `requireMutationConfirmation` as
     middleware. Routes that change state: `/owner/fixer/apply`,
     `/owner/telegram/set-webhook` (duplicate of integrations route — remove
     duplicate), `/owner/enrollments`, `/services/:id/start`, `/services/:id/stop`,
     `/jobs/:id/run`, `/config/env` (PUT), `/config/env/restore`,
     `/integrations/telegram/test-message` (sends a real message), `/integrations/ai/test`
     (calls a real provider; treat as state-changing since it costs money),
     `/support-bundle` (writes a bundle file).
  3. Exempt routes (no `requireMutationConfirmation`): `/auth/setup`,
     `/auth/login`, `/auth/logout`, `/agent/enroll`, `/owner/diagnostic-bundle`
     (read-only snapshot), `/owner/fixer/parse` (parses input, no side effect),
     `/config/env/preview` (computes diff, no write), `/config/env/backup`
     (creates a backup of current state — argue: this is itself a state-change.
     **Add the guard.**), `/deployments/preflight` (read-only check).
  4. Add a regression test in `ops-dashboard/tests/regressions.test.js`:
     ```js
     // Enumerate every mutating route by inspecting the app's _router stack
     // and assert each is preceded by requireMutationConfirmation OR appears
     // in an allowlist with a documented reason.
     ```
     The test should: import `createApp`, walk `app._router.stack`, filter by
     methods POST/PUT/PATCH/DELETE under `/admin-api`, and for each route
     compare the middleware stack to an expected shape.
- **Verification:**
  - With `enableMutations=false`: integration test POST
    `/admin-api/owner/fixer/apply` returns 403 (was 200/400).
  - New enumeration test passes.
  - All 13 existing ops-dashboard tests still pass.
- **Rollback:** Revert middleware additions.
- **Depends on:** T-102.

#### T-104 — Document and enforce an admin-mutation policy

- **Goal:** The mutation policy is documented so future routes can't accidentally
  skip the guard.
- **Files to touch:** `ops-dashboard/README.md`, `ops-dashboard/server/app.js`
  (a top-of-file comment)
- **Steps:**
  1. Add a section to `ops-dashboard/README.md` titled "Mutation policy" that
     describes the default-deny rule: any route registered with `app.post|put|
     patch|delete` under `/admin-api` must either go through
     `requireMutationConfirmation` or be listed in the `READ_ONLY_OR_AUTH_ROUTES`
     allowlist with a rationale.
  2. In `ops-dashboard/server/app.js`, export the `READ_ONLY_OR_AUTH_ROUTES`
     allowlist so the regression test in T-103 can consume it.
- **Verification:** Manual: opening README shows the section.
- **Rollback:** Revert.
- **Depends on:** T-103.

#### T-105 — Finance CSV `file_id` UUID validation

- **Goal:** `file_id` cannot reference a path outside `UPLOAD_DIR`.
- **Files to touch:** `backend/validators/finance.js`
- **Steps:**
  1. Change the `file_id` schema from `z.string().trim().min(1)` to
     `z.string().uuid('file_id must be the UUID returned by /import/preview')`.
- **Verification:** New test in `backend/tests/routes.test.js` POSTs
  `/api/finance/import/commit` with `file_id: '../../etc/passwd'` and expects
  400 with the new message.
- **Rollback:** Revert validator.
- **Depends on:** none.

#### T-106 — Finance CSV path containment guard

- **Goal:** Even if `file_id` somehow contains traversal characters, the
  filesystem call cannot escape `UPLOAD_DIR`.
- **Files to touch:** `backend/routes/finance.js`
- **Steps:**
  1. In `/import/commit`, after computing `filePath`, do:
     ```js
     const baseDir = path.resolve(UPLOAD_DIR);
     const resolved = path.resolve(filePath);
     if (!resolved.startsWith(baseDir + path.sep)) {
       return res.status(400).json({ error: 'file_id is not a valid upload' });
     }
     ```
  2. Same containment check before `fs.rmSync(filePath, ...)`.
- **Verification:** Unit test forces a path that exits the base dir (write a
  fixture, then mock `path.join` behavior or set `file_id` so that even with
  UUID validation removed the guard catches it). Assert 400 + the file is not
  deleted.
- **Rollback:** Remove guard.
- **Depends on:** T-105.

#### T-107 — Fix `normalizeAmount` debit parsing + bad-amount tests

- **Goal:** `(45.00)` parses to `-45`. Existing positive-amount behavior
  unchanged.
- **Files to touch:** `backend/routes/finance.js`, `backend/tests/routes.test.js`
- **Steps:**
  1. Replace `normalizeAmount` with:
     ```js
     function normalizeAmount(value) {
       const raw = String(value || '').trim();
       const negativeByParens = /^\(.*\)$/.test(raw);
       const cleaned = raw.replace(/[$,()]/g, '').trim();
       const amount = Number(cleaned);
       if (!Number.isFinite(amount) || amount === 0) return null;
       return negativeByParens ? -Math.abs(amount) : amount;
     }
     ```
  2. Add tests: `(45.00) → -45`, `45 → 45`, `-45 → -45`, `$1,234.56 → 1234.56`,
     `abc → null`, `0 → null`.
- **Verification:** Run `npm -w @yenedesk/backend test --
  --test-name-pattern=normalizeAmount`.
- **Rollback:** Revert function.
- **Depends on:** none.

### Milestone 2 — Backend correctness fixes

#### T-201 — `queryFinance` respects soft-deletes

- **Goal:** AI/Telegram finance answers don't include deleted transactions.
- **Files to touch:** `backend/lib/integrations/query-executor.js`,
  `backend/tests/query-executor.test.js`
- **Steps:**
  1. In `queryFinance`, change the SQL FROM clause to add
     `WHERE t.deleted_at IS NULL` (and adjust the `1=1` placeholder accordingly).
  2. Add a test: insert one expense, soft-delete it, run `queryFinance({period: 'all'})`,
     expect `totalExpense === 0` and `byCategory` empty.
- **Verification:** New test passes; existing query-executor tests still pass.
- **Rollback:** Revert SQL.
- **Depends on:** none.

#### T-202 — Notes PATCH: dynamic UPDATE

- **Goal:** `PATCH /api/notes/:id` with `{content: null}` clears `content` to
  SQL NULL. `{title: 'x'}` (no content) leaves content alone.
- **Files to touch:** `backend/routes/notes.js`, `backend/tests/routes.test.js`,
  potentially `backend/validators/notes.js` to allow `content: null`.
- **Steps:**
  1. Rewrite the PATCH handler the way `routes/fitness.js:75-93` already does:
     iterate `[title, content, kind, is_pinned]`, push `<col> = ?` and the
     value only when `req.body[col] !== undefined`. `null` is passed through;
     `undefined` is skipped. Keep the `sanitizeNoteHtml(content)` call when
     `content !== null && content !== undefined`.
  2. Verify validator allows `content: null`. If not, change `content` schema to
     `z.string().nullable().optional()` (matching the existing null handling).
  3. Add tests: `PATCH {content: null}` → returned `content === null`;
     `PATCH {title: 'x'}` → content unchanged; `PATCH {}` → 200, no changes.
- **Verification:** New tests pass.
- **Rollback:** Restore the COALESCE UPDATE.
- **Depends on:** none.

#### T-203 — Finance categories PATCH: dynamic UPDATE

- **Goal:** `PATCH /api/finance/categories/:id` with `{name: null}` is a 400
  (name is NOT NULL in schema) but `{kind: null}` is also rejected (kind is
  NOT NULL). For columns that are nullable, allow clearing. Since both columns
  on `finance_categories` are NOT NULL, the visible win is uniformity with
  other PATCH routes — and rejecting `null` explicitly in the validator.
- **Files to touch:** `backend/routes/finance.js`,
  `backend/validators/finance.js`, `backend/tests/routes.test.js`
- **Steps:**
  1. Rewrite the PATCH handler with the dynamic builder pattern.
  2. In validator, ensure `name` and `kind` reject `null` with a clear message.
  3. Add tests for partial updates.
- **Verification:** Tests pass.
- **Rollback:** Restore COALESCE pattern.
- **Depends on:** none.

#### T-204 — Finance transactions PATCH: dynamic UPDATE

- **Goal:** `PATCH /api/finance/transactions/:id` with `{note: null}` clears
  the note column.
- **Files to touch:** `backend/routes/finance.js`,
  `backend/validators/finance.js`, `backend/tests/routes.test.js`
- **Steps:**
  1. Rewrite the PATCH handler with the dynamic builder.
  2. Allow `note: null` in validator (already nullable in schema). `category_id`,
     `amount`, `date` remain non-nullable.
  3. Add tests: `{note: null}` → `note === null`; `{amount: 200}` → note unchanged.
- **Verification:** Tests pass.
- **Rollback:** Restore COALESCE.
- **Depends on:** none.

#### T-205 — Meal recipes PATCH: dynamic UPDATE

- **Goal:** Optional recipe fields (`ingredients`, `steps`, `prep_minutes`,
  `servings`, `calories`) can be cleared to NULL.
- **Files to touch:** `backend/routes/meals.js`,
  `backend/validators/meals.js`, `backend/tests/routes.test.js`
- **Steps:**
  1. Rewrite with the dynamic builder. `title` (NOT NULL) cannot be nulled.
  2. Add tests for clearing each nullable field individually.
- **Verification:** Tests pass.
- **Rollback:** Restore COALESCE.
- **Depends on:** none.

#### T-206 — Meal plans PATCH: dynamic UPDATE

- **Goal:** `recipe_id`, `note` can be cleared.
- **Files to touch:** `backend/routes/meals.js`,
  `backend/validators/meals.js`, `backend/tests/routes.test.js`
- **Steps:**
  1. Rewrite. `date`, `type` are NOT NULL.
  2. Tests: `{recipe_id: null}` → null; `{note: null}` → null.
- **Verification:** Tests pass.
- **Rollback:** Restore.
- **Depends on:** none.

#### T-207 — Task reorder safety

- **Goal:** Soft-deleted tasks cannot be reordered. The back-compat `/reorder`
  route validates that all IDs belong to a coherent open-task set.
- **Files to touch:** `backend/routes/tasks.js`, `backend/tests/routes.test.js`
- **Steps:**
  1. In `/order` and `/reorder`, change the UPDATE to
     `UPDATE tasks SET sort_order = ?, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`.
  2. In `/order`: extend the existing `allowed` Set check to **every** view
     (not just `today`). If `view === 'all'`, the allowed set is "all open
     non-deleted tasks". Reject the entire request with 400 if any ID is not in
     the allowed set.
  3. In `/reorder`: build an allowed set of all open tasks (`deleted_at IS NULL
     AND is_completed = 0`); reject the request 400 if any ID is missing.
  4. Tests: soft-delete a task, attempt to reorder; expect 400 and `sort_order`
     unchanged. Submit a known-good list; expect 200 and updates.
- **Verification:** Tests pass.
- **Rollback:** Revert handlers.
- **Depends on:** none.

#### T-208 — Task PATCH parent_task_id cycle check

- **Goal:** `PATCH /api/tasks/:id { parent_task_id: <id> }` rejects:
  (a) `parent_task_id === id` (self-parent),
  (b) parent that is a descendant of this task (cycle),
  (c) parent that is soft-deleted.
- **Files to touch:** `backend/routes/tasks.js`,
  `backend/tests/routes.test.js`
- **Steps:**
  1. Before the UPDATE, if `req.body.parent_task_id !== undefined` and `!== null`:
     - If `Number(parent_task_id) === Number(id)` → 400 "Task cannot be its own
       parent".
     - SELECT the parent: must exist and `deleted_at IS NULL`. Otherwise 400.
     - Walk descendants via a recursive CTE
       (`WITH RECURSIVE descendants(id) AS (SELECT id FROM tasks WHERE
       parent_task_id = ? UNION ALL SELECT t.id FROM tasks t JOIN descendants d ON
       t.parent_task_id = d.id) SELECT 1 FROM descendants WHERE id = ?`).
       If the parent appears in the descendants of the current task → 400 "Would
       create a cycle".
  2. Tests: self-parent, parent=deleted, parent in descendants — all return 400
     and don't change the row.
- **Verification:** Tests pass.
- **Rollback:** Revert.
- **Depends on:** none.

#### T-209 — Scheduler per-row generation tracking

- **Goal:** `last_generated_at` on a `finance_recurring` row is stamped only
  when **that row** actually generated at least one transaction.
- **Files to touch:** `backend/lib/scheduler.js`, `backend/tests/recurrence.test.js`
- **Steps:**
  1. Move the `let generated = 0` counter inside the per-row try block, and
     re-introduce an outer `totalGenerated` for the return value.
  2. The `UPDATE finance_recurring SET ... last_generated_at = ?` uses the
     per-row counter, not the outer accumulator.
  3. Add a test that creates two recurring rows where the first generates and
     the second is paused (skip_next_count > 0); assert the second's
     `last_generated_at` is unchanged after the tick.
- **Verification:** Test passes; existing scheduler tests still pass.
- **Rollback:** Revert.
- **Depends on:** none.

#### T-210 — Settings null preservation

- **Goal:** Setting a nullable key to `null` results in `null` (or row absence),
  not `''`.
- **Files to touch:** `backend/routes/settings.js`, `backend/lib/settings-store.js`,
  `backend/tests/settings-store.test.js`
- **Steps:**
  1. In `saveSettings` (settings-store.js), if the value is `null`, DELETE the
     row instead of upserting `''`. Update the function signature/contract to
     allow `null`.
  2. In `routes/settings.js` PUT, when `parsed.data === null`, pass `null`
     through to `saveSettings` instead of coercing to `''`.
  3. In `GET /api/settings`, rows that don't exist fall through to
     `defaultSettings()` — which already includes `null` defaults. The returned
     `values` object now reflects `null` accurately.
  4. Tests: PUT `{values: {'backup.cloud_provider': null}}`, then GET,
     expect `values['backup.cloud_provider'] === null`.
- **Verification:** Tests pass.
- **Rollback:** Restore coercion.
- **Depends on:** none.

### Milestone 3 — Timezone unification

Source of truth: the `user.timezone` setting (default `process.env.TZ || 'UTC'`).

#### T-301 — `getUserTimezone()` helper

- **Goal:** A single helper returns the active user timezone.
- **Files to touch:** `backend/lib/dates.js`, `backend/lib/settings-store.js` (or
  introduce a small `backend/lib/user-settings.js` if the helper doesn't fit).
- **Steps:**
  1. Add `getUserTimezone()` that reads the `user.timezone` row from
     `app_settings`, falls back to `process.env.TZ`, then to `'UTC'`.
  2. Cache the value in-process for 1 minute to avoid hot-loop DB calls.
- **Verification:** Unit test in `backend/tests/dates.test.js`.
- **Rollback:** Remove helper.
- **Depends on:** none.

#### T-302 — `query-executor.resolveDateRange` uses user TZ

- **Goal:** `'today'`, `'this_week'`, `'this_month'`, etc., compute against the
  user's timezone, not the server's local clock.
- **Files to touch:** `backend/lib/integrations/query-executor.js`,
  `backend/tests/query-executor.test.js`
- **Steps:**
  1. Replace `new Date()` and local getters with calls to
     `getLocalDateString(new Date(), getUserTimezone())` and
     `addDays(...)`.
  2. Re-derive `monday`, `sunday`, `firstDay`, `lastDay` using the user TZ.
  3. Test by stubbing `getUserTimezone() === 'Asia/Tokyo'` while server is UTC,
     then asserting `resolveDateRange('today')` returns the Tokyo date.
- **Verification:** New test passes.
- **Rollback:** Revert.
- **Depends on:** T-301.

#### T-303 — Dashboard summary/open-loops use user TZ exclusively

- **Goal:** Date math for summary and open-loops uses `getUserTimezone()` and no
  longer depends on the weather location's timezone for non-weather purposes.
- **Files to touch:** `backend/routes/dashboard.js`
- **Steps:**
  1. Replace `const today = nowInTimezone(location.timezone);` with
     `const today = nowInTimezone(getUserTimezone());` for the date math.
     Keep `location.timezone` only inside the Open-Meteo URL building (weather
     data still uses the weather location's tz).
- **Verification:** Existing dashboard tests still pass. Add a test that sets
  `user.timezone = 'America/New_York'` and weather to Tokyo, asserts `today` in
  the summary response is the New York date.
- **Rollback:** Revert.
- **Depends on:** T-301.

#### T-304 — Frontend drops local `getLocalDateString` in dashboard hook

- **Goal:** `useDashboardData.js` does not implement its own date math. Date
  values come from the backend summary (`today`, `weekStart`) and the daily
  series arrays.
- **Files to touch:** `frontend/src/hooks/useDashboardData.js`, `frontend/src/lib/dates.js`
- **Steps:**
  1. Remove the local `getLocalDateString`, `parseDateLike`, `getWeekStart`,
     `isWithinWindow` helpers. (Will be obsolete after T-401/T-403.)
  2. If other modules still use `frontend/src/lib/dates.js`, leave that file
     alone but add a JSDoc comment that it should not be used for "today"
     computations; use server-supplied `today` instead.
- **Verification:** Build still succeeds (caught by T-403). `grep -n
  "getLocalDateString\|getWeekStart" frontend/src/hooks/useDashboardData.js` is
  empty after T-403 lands.
- **Rollback:** Restore helpers.
- **Depends on:** T-303, T-401, T-403.

### Milestone 4 — Dashboard summary consolidation

#### T-401 — Extend `/api/dashboard/summary` with daily series

- **Goal:** Summary returns `dailySpend`, `dailyWorkouts`, `dailyMealCount`,
  `dailyTaskCounts` arrays (each length 7, oldest first, keyed by date string).
- **Files to touch:** `backend/routes/dashboard.js`,
  `backend/tests/routes.test.js`
- **Steps:**
  1. Compute the 7-day window `[weekStart, today]` (already exists). For each
     of finance, fitness, meal_plans, tasks (created/completed), run a
     `GROUP BY substr(date, 1, 10)` query and fill missing days with zeroes.
  2. All finance queries MUST include `t.deleted_at IS NULL` (this is the same
     fix as T-201 — apply consistently).
  3. Shape:
     ```json
     {
       "dailySpend": [{"date": "2026-05-09", "expense": 12.5, "income": 0}, ...],
       "dailyWorkouts": [{"date": "2026-05-09", "count": 1, "minutes": 30}, ...],
       "dailyMealCount": [{"date": "2026-05-09", "count": 3}, ...],
       "dailyTaskCounts": [{"date": "2026-05-09", "completed": 2, "created": 4}, ...]
     }
     ```
  4. Add tests asserting array length 7 and correct values for inserted
     fixtures. Include a deleted-transaction in the fixture to verify it's
     filtered.
- **Verification:** Tests pass.
- **Rollback:** Revert handler.
- **Depends on:** T-201 (soft-delete filter), T-303 (user TZ).

#### T-402 — iOS Today view: no breakage from extended summary

- **Goal:** Existing iOS `TodayViewModel` consumers don't break when the new
  fields appear.
- **Files to touch:** `ios/YeneDeskNative/Features/Today/TodayViewModel.swift`,
  `ios/YeneDeskNative/Models/Models.swift`
- **Steps:**
  1. The iOS JSON decoder uses `Decodable` — extra fields are ignored unless
     the model explicitly opts in. Confirm by reading the existing model
     (likely no change needed).
  2. Optionally expose the daily series for richer iOS visuals. Mark this
     **optional** in the plan — only do it if a `swiftc -parse` check passes
     in <5 minutes. If Xcode is not available, just verify decoders ignore
     unknown keys.
- **Verification:** Manual: `swiftc -parse $(find ios/YeneDeskNative -name
  '*.swift' -print)` succeeds.
- **Rollback:** Revert any iOS changes.
- **Depends on:** T-401.

#### T-403 — Frontend dashboard hook → TanStack Query + summary

- **Goal:** `useDashboardData.js` makes exactly two requests (summary +
  open-loops), uses TanStack Query, derives **nothing** locally that the
  backend already provides.
- **Files to touch:** `frontend/src/hooks/useDashboardData.js`,
  `frontend/src/lib/query.js`, `frontend/src/pages/Home.jsx`,
  `frontend/src/test/Home.test.jsx` (new)
- **Steps:**
  1. Add `dashboardSummary` and `dashboardOpenLoops` to `queryKeys` in
     `frontend/src/lib/query.js`.
  2. Replace the entire `useDashboardData` body with two `useQuery` calls and
     a memoized `prioritySections` (input: `summary.focusTasks`).
  3. The hook returns `{ summary, openLoops, isLoading, error, refresh }`.
  4. Update Home.jsx call sites; the previous shape (`prioritySections`,
     `signals`, `recentNotes`, etc.) maps directly from `summary`.
  5. Delete now-dead helpers (`parseDateLike`, `taskSortScore`,
     `buildPrioritySections`, etc.) ONLY if no other module imports them.
- **Verification:**
  - `grep -n "Promise.allSettled" frontend/src/hooks/useDashboardData.js`
    returns nothing.
  - Home page loads in `vite dev` with the same UI (manual smoke test).
  - New page-level test in `frontend/src/test/Home.test.jsx` renders Home with
    a mocked summary and asserts focus tasks appear.
- **Rollback:** Revert to previous hook.
- **Depends on:** T-401.

### Milestone 5 — TanStack Query rollout

#### T-501 — Migrate `useFinanceData`

- **Goal:** `useFinanceData` uses `useQuery`/`useMutation` end-to-end.
- **Files to touch:** `frontend/src/hooks/useFinanceData.js`,
  `frontend/src/hooks/useFinanceData.test.jsx`, `frontend/src/modules/Finance.jsx`
- **Steps:**
  1. Replace all `useEffect+fetch` with `useQuery({queryKey: [...], queryFn:
     () => apiJson(...)})`. Invalidate keys on mutations.
  2. Update tests to use `QueryClientProvider` wrapper (`createQueryClient`).
- **Verification:** `npm -w @yenedesk/frontend test --
  src/hooks/useFinanceData.test.jsx` passes.
- **Rollback:** Revert.
- **Depends on:** none.

#### T-502 — Migrate `useMealsData`

- **Goal/files/steps/verification/rollback:** As T-501 but for meals.
- **Depends on:** none.

#### T-503 — Migrate `useReviewData`

- **Goal/files/steps/verification/rollback:** As T-501 but for review.
- **Depends on:** none.

#### T-504 — Migrate `useInboxData`

- **Goal/files/steps/verification/rollback:** As T-501 but for inbox.
- **Depends on:** none.

#### T-505 — Audit remaining ad-hoc fetch state

- **Goal:** No page/module file uses `useEffect` for data fetching where a
  `useQuery` would fit.
- **Files to touch:** All `frontend/src/pages/*.jsx` and `frontend/src/modules/*.jsx`
- **Steps:**
  1. `grep -rn "useEffect" frontend/src/pages frontend/src/modules` and review
     each hit. Convert data fetches; leave event listeners, focus traps, and
     keyboard handlers alone.
  2. Settings.jsx, Logs.jsx, Inbox.jsx, Review.jsx, Notes.jsx, Fitness.jsx,
     Finance.jsx, Meals.jsx — each gets a useQuery pass.
- **Verification:** `grep -rn "fetch\(\|apiJson\(" frontend/src/pages
  frontend/src/modules | grep -v "useQuery\|useMutation" | wc -l` returns 0
  (excepting the existing `frontend/src/lib/api.js`).
- **Rollback:** Per-file revert.
- **Depends on:** T-501..T-504.

### Milestone 6 — Auth + CSRF hardening

#### T-601 — PBKDF2 password storage with first-run setup

- **Goal:** `ADMIN_PASSWORD` is no longer compared plaintext. The backend
  stores a PBKDF2 hash; first-run bootstraps from env, then operates from the
  stored hash.
- **Files to touch:** `backend/lib/session.js`, `backend/lib/auth.js`,
  `backend/routes/auth.js`, `backend/database.js` (migration),
  `backend/lib/migrations.js`, `backend/tests/auth-routes.test.js`,
  `backend/tests/auth.test.js`
- **Steps:**
  1. Add a migration that creates an `admin_credentials` row in `app_settings`
     (or a dedicated `admin_credentials` table). Schema:
     `{username, password_hash, salt, iterations, created_at, updated_at}`.
     Use `crypto.pbkdf2Sync` with `iterations=210000`, `keylen=64`, `digest='sha512'`.
  2. Modify `hasSessionAuthConfigured` to also accept the existence of a stored
     hash. Existing env-var path remains for first-run bootstrap only.
  3. On first request, if no hash row exists but `ADMIN_PASSWORD` env is set,
     hash it and write the row, then verify against the row. Log a one-time
     warning to `logger.info` indicating bootstrap.
  4. `getAdminPassword` is renamed `verifyAdminPassword(plaintext)` returning
     boolean; uses constant-time compare on hashes.
  5. Add `POST /api/auth/change-password` (authenticated, requires current +
     new password) that rotates the stored hash.
  6. Tests: bootstrap flow, login against stored hash, change-password.
- **Verification:** Tests pass; existing 169 backend tests still pass; manual
  login still works.
- **Rollback:** Revert files; migration can stay (idempotent).
- **Depends on:** none.

#### T-602 — CSRF token issuance on session establish

- **Goal:** Successful login (and existing valid sessions) carry an
  unguessable CSRF token. Token rotates on each new session.
- **Files to touch:** `backend/lib/session.js`, `backend/routes/auth.js`,
  `backend/lib/auth.js`
- **Steps:**
  1. Extend the session payload to include `csrf: <random>`. Set a non-HttpOnly
     cookie `yenedesk_csrf` containing the token. The session cookie itself
     stays HttpOnly+SameSite=Strict.
  2. On login: generate new token, set cookie. On `/api/auth/session`: if a
     session exists but no CSRF cookie, mint one.
- **Verification:** Manual: after login, browser has both cookies; the value of
  `yenedesk_csrf` matches the payload's `csrf` claim.
- **Rollback:** Revert.
- **Depends on:** T-601.

#### T-603 — CSRF header required on cookie-authed mutations

- **Goal:** A cookie-authed `POST/PUT/PATCH/DELETE` to `/api/*` without
  `X-CSRF-Token: <token>` returns 403. API-key requests (Authorization: Bearer)
  skip the check.
- **Files to touch:** `backend/lib/auth.js`, `backend/server.js`,
  `frontend/src/lib/api.js`, `backend/tests/auth-routes.test.js`
- **Steps:**
  1. In `authMiddleware`, after session resolution: if `req.auth.type ===
     'session'` and method is not GET/HEAD/OPTIONS, require
     `req.get('X-CSRF-Token') === session.csrf`. Otherwise 403.
  2. In `frontend/src/lib/api.js`, on every non-GET request, read
     `document.cookie` for `yenedesk_csrf` and set the header.
  3. Add tests for: missing header → 403; wrong header → 403; valid header →
     succeeds; API-key auth → skips check.
- **Verification:** Tests pass; manual smoke from web app still works.
- **Rollback:** Revert.
- **Depends on:** T-602.

### Milestone 7 — Infrastructure

#### T-701 — `fetchWithTimeout` shared helper

- **Goal:** External fetches abort after a configurable timeout (default
  10000ms).
- **Files to touch:** `backend/lib/http-client.js` (new),
  `backend/routes/dashboard.js`, `backend/lib/ai/client.js`,
  `backend/lib/integrations/telegram-api.js`, `backend/tests/http-client.test.js`
  (new)
- **Steps:**
  1. `backend/lib/http-client.js` exports `fetchWithTimeout(url, init, {timeoutMs
     = 10000} = {})`. Uses `AbortController`; clears timer on success.
  2. Replace every `await fetch(` in the listed files with `await
     fetchWithTimeout(`. Default 10s for weather/quote; 20s for AI provider
     (configurable via `AI_TIMEOUT_MS`); 10s for Telegram.
  3. Unit tests using a mock server that delays 100ms and 30s.
- **Verification:** Tests pass; `grep -n "await fetch(" backend/routes
  backend/lib | grep -v "fetchImpl\|fetchWithTimeout"` returns 0.
- **Rollback:** Revert per file.
- **Depends on:** none.

#### T-702 — Backup scheduler honors `backup.schedule`

- **Goal:** When `backup.schedule = daily|weekly|monthly`, the scheduler tick
  creates a backup at most that often, persists `last_backup_at` and
  last-result, and surfaces this in Settings.
- **Files to touch:** `backend/lib/scheduler.js`, `backend/routes/backup.js`,
  `backend/routes/settings.js`, `backend/tests/recurrence.test.js` (or new
  `backend/tests/scheduler-backup.test.js`)
- **Steps:**
  1. Add a `materializeBackups(startedAt, errors)` helper in scheduler.js. Read
     `backup.schedule`. If `off`, return 0. Else compute next-due from
     `last_backup_at` setting (cadence based on schedule and user TZ midnight).
     If due, call the existing backup creation routine (`createBackup()` in
     `routes/backup.js` — refactor to a `lib/backup.js` module so the scheduler
     and the route can share it). Persist `last_backup_at` and `last_backup_status`
     as settings.
  2. Add a settings GET passthrough so the frontend can show `last_backup_at`
     and `last_backup_status`.
  3. Tests: stub the clock; assert "daily" generates one backup per 24h tick,
     "off" generates none, error path sets `last_backup_status = 'error'`.
- **Verification:** Tests pass.
- **Rollback:** Revert.
- **Depends on:** T-301 (user TZ for cadence math).

#### T-703 — AI parser iterates all tool calls

- **Goal:** A model response with multiple tool calls produces multiple
  domain actions, not just the first.
- **Files to touch:** `backend/lib/integrations/fireworks.js` (then renamed in
  T-704), `backend/lib/integrations/message-ingestions.js`,
  `backend/tests/fireworks.test.js`, `backend/tests/telegram-service.test.js`
- **Steps:**
  1. Refactor `parseToolResponse(message)` to return an array of normalized
     payloads: `Array<{tool, payload, isQuery, textContent}>`. Iterate
     `message.toolCalls || message.tool_calls`; preserve order; each entry is
     `normalizeToolPayload(name, args)`.
  2. Update callers (`parseMessage`, telegram-service) to handle an array.
     Multi-action ingestions stage one `message_ingestion` row but with
     `draft_actions_json` capturing all parsed actions in order.
  3. `applyIngestionTransaction` iterates and applies each action in a single
     transaction.
  4. Backward compatibility: if the response is a single tool call, behavior is
     unchanged.
  5. Tests: a mock model response with two tool calls (e.g. `create_task` +
     `log_expense`) results in 1 task row + 1 expense row after confirmation.
- **Verification:** New test passes; existing 169 tests still pass.
- **Rollback:** Revert parser.
- **Depends on:** none.

#### T-704 — Rename `fireworks.js` → `ai-workspace.js`

- **Goal:** Provider-neutral name. Old import path still works (alias).
- **Files to touch:** `backend/lib/integrations/fireworks.js` →
  `backend/lib/integrations/ai-workspace.js`, all importers
  (`backend/routes/dashboard.js`, `backend/lib/integrations/telegram-service.js`),
  test files that re-import internals.
- **Steps:**
  1. `git mv backend/lib/integrations/fireworks.js
     backend/lib/integrations/ai-workspace.js`.
  2. Keep exports `parseMessageWithFireworks` and
     `answerWorkspaceQueryWithFireworks` as aliases for back-compat (no
     external consumers exist, but tests reference them).
  3. Update all `require('./fireworks')` / `require('../fireworks')` /
     `require('./integrations/fireworks')` to the new path.
  4. Optional: rewrite the canonical export names to `parseMessage` and
     `answerWorkspaceQuery`; keep the `WithFireworks` aliases.
- **Verification:** `grep -rn "require.*fireworks" backend/` returns only test
  files. `npm test` passes.
- **Rollback:** `git mv` back.
- **Depends on:** T-703 (so the parser changes ride the rename).

### Milestone 8 — Cleanup: delete dead architecture, fix Docker

#### T-801 — Delete `shared/schemas` package + remove deps

- **Goal:** `shared/schemas/` and `@yenedesk/schemas` references gone.
- **Files to touch:** `package.json` (root workspaces), `backend/package.json`,
  `frontend/package.json`, delete `shared/schemas/`
- **Steps:**
  1. Remove `"shared/schemas"` from root `package.json` workspaces array.
  2. Remove `"@yenedesk/schemas": "file:../shared/schemas"` from backend AND
     frontend package.json dependencies.
  3. `rm -rf shared/schemas`. If `shared/` is now empty, `rmdir shared`.
  4. `npm install` (regenerate lockfile).
  5. `npm test` confirms nothing broke (nothing imported the package).
- **Verification:**
  - `grep -rn "@yenedesk/schemas" .` returns no hits outside `node_modules`.
  - `ls shared/schemas 2>/dev/null` returns nothing.
  - `npm test` passes.
- **Rollback:** `git restore` everything; `npm install`.
- **Depends on:** none.

#### T-802 — Delete `ios/Packages/YeneDeskKit`

- **Goal:** Dead Swift package removed; iOS app continues to build.
- **Files to touch:** delete `ios/Packages/YeneDeskKit/`, and any references in
  `ios/YeneDeskNative.xcodeproj/`.
- **Steps:**
  1. Check the Xcode project for package references: `grep -rn "YeneDeskKit"
     ios/YeneDeskNative.xcodeproj/`. Remove any `XCSwiftPackageProductDependency`
     or `XCRemoteSwiftPackageReference` entries pointing at the local package.
  2. `rm -rf ios/Packages/YeneDeskKit`. If `ios/Packages/` is now empty,
     `rmdir`.
- **Verification:** `swiftc -parse $(find ios/YeneDeskNative -name '*.swift' -print)`
  succeeds (no broken imports, since the app never imported the package).
  `grep -rn "YeneDeskKit\|YeneDeskAPI\|YeneDeskApplication" ios/YeneDeskNative/`
  returns 0.
- **Rollback:** `git restore` directory and project file.
- **Depends on:** none.

#### T-803 — Root-context workspace Dockerfiles

- **Goal:** `docker build -f Dockerfile.backend .` and `docker build -f
  Dockerfile.frontend .` from repo root both succeed and produce working
  images.
- **Files to touch:** `Dockerfile.backend`, `Dockerfile.frontend`,
  `docker-compose.yml`, `deploy/docker/frontend-nginx.conf` (verify)
- **Steps:**
  1. Rewrite `Dockerfile.backend` to mirror `Dockerfile.ops-dashboard`:
     ```Dockerfile
     FROM node:22-alpine AS deps
     WORKDIR /app
     COPY package*.json ./
     COPY backend/package.json ./backend/package.json
     COPY frontend/package.json ./frontend/package.json
     COPY ops-dashboard/package.json ./ops-dashboard/package.json
     RUN npm ci --omit=dev --workspace @yenedesk/backend

     FROM node:22-alpine AS runtime
     WORKDIR /app
     COPY --from=deps /app/node_modules ./node_modules
     COPY --from=deps /app/backend/node_modules ./backend/node_modules
     COPY backend ./backend
     ENV NODE_ENV=production
     ENV PORT=3010
     EXPOSE 3010
     USER node
     CMD ["node", "backend/server.js"]
     ```
     Note: after T-801, the `@yenedesk/schemas` reference is gone, so no need to
     COPY `shared/schemas/`. If T-801 hasn't happened yet, copy it before
     `npm ci`.
  2. Rewrite `Dockerfile.frontend` similarly: install workspace deps from
     root, run `npm -w @yenedesk/frontend run build`, then copy `dist/` into
     nginx stage.
  3. Verify `docker-compose.yml` still works (it already uses `context: .`).
- **Verification:** `docker build -f Dockerfile.backend . -t yenedesk-backend:test`
  succeeds. Run the image with the proper env vars and curl
  `/api/health`.
- **Rollback:** Restore previous Dockerfiles.
- **Depends on:** T-801.

### Milestone 9 — Notes FTS, targeted page splits, small fixes

#### T-901 — Wire Notes page search to backend FTS

- **Goal:** `/api/notes/search` is used for text search; client-side filter is
  scoped to the `kind` toggle only.
- **Files to touch:** `frontend/src/modules/Notes.jsx`,
  `frontend/src/modules/Notes.test.jsx` (new or extended)
- **Steps:**
  1. Replace the `useMemo` filter for text search with a `useQuery` against
     `/api/notes/search?q=<query>&limit=50` debounced by 250ms.
  2. When the search query is empty, fall back to the existing list endpoint.
  3. Keep the `kind` filter client-side (cheap).
  4. Add page-level test asserting the search query hits `/api/notes/search`.
- **Verification:** Test passes; manual: typing in the search box hits FTS.
- **Rollback:** Revert.
- **Depends on:** T-501-T-505 (TanStack Query rollout).

#### T-902 — Split Settings.jsx into per-section components

- **Goal:** Settings.jsx shrinks from 981 lines to ≤300 lines by extracting
  panels into sibling files. Each panel is independently testable.
- **Files to touch:** `frontend/src/pages/Settings.jsx`, new
  `frontend/src/pages/settings/{WeatherPanel,AiPanel,TelegramPanel,WebhookPanel,SecurityPanel,BackupPanel,CorePanel}.jsx`
- **Steps:**
  1. Identify the section blocks in Settings.jsx and lift each into its own
     component. Each consumes its own `useQuery`/`useMutation` instead of the
     parent passing props.
  2. The parent Settings.jsx becomes a layout + navigation switch.
- **Verification:**
  - `wc -l frontend/src/pages/Settings.jsx` reports ≤ 300.
  - Existing `frontend/src/pages/Settings.test.jsx` still passes; expand it to
    render each panel independently.
- **Rollback:** Revert.
- **Depends on:** T-505.

#### T-903 — Split Home.jsx into dashboard cards

- **Goal:** Home.jsx shrinks from 590 lines to ≤ 300 lines.
- **Files to touch:** `frontend/src/pages/Home.jsx`, new
  `frontend/src/pages/home/{FocusList,WeeklySpendCard,WorkoutsCard,InboxCard,QuickActions}.jsx`
- **Steps:**
  1. Extract dialog implementations into their own files first (they're heavy).
  2. Extract each dashboard card.
  3. Home.jsx renders a composition + minimal layout.
- **Verification:** `wc -l frontend/src/pages/Home.jsx` ≤ 300.
- **Rollback:** Revert.
- **Depends on:** T-403.

#### T-904 — Page-level tests for Home, Inbox, Notes

- **Goal:** Each of these pages has at least one render test asserting a key
  data row appears with a mocked API.
- **Files to touch:** `frontend/src/test/Home.test.jsx` (new — created in T-403
  if not done),
  `frontend/src/test/Inbox.test.jsx` (new),
  `frontend/src/test/Notes.test.jsx` (new or extended)
- **Steps:**
  1. Mock `apiJson` to return a fixture summary.
  2. Render the page wrapped in `QueryClientProvider` and the test
     `MemoryRouter`. Assert visible content.
- **Verification:** `npm -w @yenedesk/frontend test --
  src/test/{Home,Inbox,Notes}.test.jsx` passes.
- **Rollback:** Revert.
- **Depends on:** T-403, T-901, T-903.

#### T-905 — Sanitization allowlist sync test + iOS docs honesty

- **Goal:** A test fails if `backend/lib/sanitize.js` and
  `frontend/src/lib/sanitize.js` allowlists drift. iOS README accurately
  describes the auth posture.
- **Files to touch:** `backend/tests/sanitize.test.js` (new or extended),
  `frontend/src/test/sanitize.test.js` (new), `ios/README.md`
- **Steps:**
  1. Add a tiny constant in each side that hardcodes the expected allowlist;
     the test compares the actual allowlist to the constant. (Cross-runtime
     code-sharing without a shared package; matches the "delete shared/schemas"
     decision.) Document the policy in a comment.
  2. Rewrite `ios/README.md` to clearly state: "This app is dev-only against a
     YeneDesk backend running without admin/API auth (e.g. localhost dev). It
     does not implement login. Do not point it at a production backend that
     requires authentication." Remove any prior claim that the backend "no
     longer mounts account/session middleware".
- **Verification:** Tests pass; `grep -n "no longer mounts" ios/README.md`
  returns no hits.
- **Rollback:** Revert.
- **Depends on:** none.

### Milestone 10 — CI hardening

#### T-1001 — `lint` script in every workspace, wired into CI

- **Goal:** All three workspaces have `npm run lint` and CI fails on lint errors.
- **Files to touch:** already touched in T-001 / T-002. Verify in this task.
- **Steps:**
  1. Confirm `frontend/package.json` and `ops-dashboard/package.json` have
     `"lint"` scripts (they do).
  2. Confirm `backend/package.json` has the lint script added in T-001.
  3. Confirm the lint job in `.github/workflows/ci.yml` runs all three.
- **Verification:** A PR with a deliberate lint error fails CI.
- **Rollback:** N/A — this is a verification task.
- **Depends on:** T-001, T-002.

#### T-1002 — Bump `express-rate-limit` past moderate advisory

- **Goal:** Address GHSA-v2v4-37r5-5v8g (ip-address transitive).
- **Files to touch:** `backend/package.json`, `ops-dashboard/package.json`
  (both depend on it)
- **Steps:**
  1. Bump to `^8.6.0` (or whatever is current at run-time) in both
     workspaces.
  2. `npm install`. Confirm no API breakage (the affected `ip-address` package
     usage is internal; the rate-limit API is stable).
  3. Run tests.
- **Verification:** `npm audit --omit=dev --audit-level=high` exits 0.
- **Rollback:** Revert.
- **Depends on:** none.

---

## 4. Agent execution protocol

The agent executes this plan autonomously. Every loop iteration follows this
protocol exactly.

### Session start ritual

1. Read `IMPLEMENTATION_PLAN.md` (this file).
2. Read `PROGRESS.md`.
3. Run `bash scripts/verify-plan.sh` (after Milestone 0). Confirm the recorded
   "current state" in `PROGRESS.md` matches what the verification reports. If
   it doesn't, update `PROGRESS.md`'s "Last verification" section with the new
   reality before continuing.
4. Identify the next unblocked task: lowest-numbered task in `PROGRESS.md`
   whose status is `TODO` and whose `Depends on` list is all `DONE`. If
   nothing is unblocked, recheck blocked tasks — perhaps the block has been
   resolved.

### Per-task loop

For task `T-XYZ`:

1. **State the task** in chat: "Starting T-XYZ — <Goal>".
2. **Load only what's needed.** Working context must contain: this protocol
   section, the task's full spec from §3, `PROGRESS.md`, and the files listed
   in "Files to touch". Read more on demand; do not preload sibling tasks.
3. **Make the smallest change** that satisfies the steps. No drive-by
   refactors. No "while I'm here" edits.
4. **Run task-level verification.** Exact commands listed under the task. All
   must pass.
5. **Run regression check.** From repo root: `npm test`. Must pass.
6. **Run lint** (after Milestone 0). `npm -w @yenedesk/<workspace> run lint` for
   the workspace you touched.
7. **Commit** with a message of the form:
   `T-XYZ: <one-line goal>` followed by a brief body referencing the issue ID.
   Example: `T-101: Bump sanitize-html to ^2.18.0 to close GHSA-rpr9-rxv7-x643
   (I-01)`.
8. **Update `PROGRESS.md`**: mark `T-XYZ` DONE, record the commit SHA, append
   to "Last verification" with timestamp + result.

### Failure handling

If verification fails:

1. Read the actual error.
2. Try ONE alternative fix consistent with the task's "Steps".
3. Re-run verification.
4. If verification fails a second time **with a different fix already
   attempted**, STOP. Write `BLOCKED-T-XYZ.md` to the repo root with:
   - The task ID and goal
   - What was tried (commits or diffs)
   - What failed (exact error output)
   - What input is needed (a specific question for the human)
5. Mark the task `BLOCKED` in `PROGRESS.md` and proceed to the next unblocked
   task.

### Context management

- At the start of every task, the agent must hold ONLY: this protocol section,
  the current task's spec, `PROGRESS.md`, and the listed "Files to touch".
  Other reviews/specs/files are loaded on demand.
- If working context approaches its limit mid-task (e.g. the file being edited
  is itself >2000 lines and reading other files would push the limit): write
  `HANDOFF-T-XYZ.md` snapshotting:
  - The current diff (`git diff` output)
  - What's done so far
  - What's next
  - Any open questions
  Then stop cleanly. The next session re-reads the handoff and resumes.

### Loop termination

The agent stops when, in a single session:

1. Every task in `PROGRESS.md` is marked DONE or DEFERRED.
2. `bash scripts/verify-plan.sh` exits 0.
3. Every checkbox in §1 success criteria is verifiable as passing.

Not before. Not after. Do not start new work after the success criteria pass.

---

## 5. Progress tracking — `PROGRESS.md` format

Create `PROGRESS.md` at repo root with this structure. The agent maintains it
on every task completion.

```markdown
# YeneDesk Remediation — Progress

## Status legend
TODO       not started
IN_PROGRESS started but not yet verified
DONE       verification passed, commit landed
BLOCKED    failed twice; see BLOCKED-<id>.md
DEFERRED   intentionally not addressed; see §7 of IMPLEMENTATION_PLAN.md

## Last verification
Timestamp: 2026-05-15T00:00:00Z
Command: bash scripts/verify-plan.sh
Result: <output summary>
Tests: backend 169/169, frontend 21/21, ops 13/13
Audit: 1 critical, 2 moderate (pre-fix)

## Tasks

### Milestone 0 — Verification harness
- [ ] T-001  TODO  Add backend ESLint config
- [ ] T-002  TODO  Wire ESLint into CI
- [ ] T-003  TODO  Initialise PROGRESS.md and verification scripts

### Milestone 1 — Critical security
- [ ] T-101  TODO  Bump sanitize-html
- [ ] T-102  TODO  Stop leaking actionConfirmation
- [ ] T-103  TODO  Audit mutating ops-dashboard routes
- [ ] T-104  TODO  Document mutation policy
- [ ] T-105  TODO  CSV file_id UUID validation
- [ ] T-106  TODO  CSV path containment guard
- [ ] T-107  TODO  Fix normalizeAmount parens

### Milestone 2 — Backend correctness
- [ ] T-201  TODO  queryFinance soft-delete
- [ ] T-202  TODO  Notes PATCH dynamic UPDATE
- [ ] T-203  TODO  Finance categories PATCH
- [ ] T-204  TODO  Finance transactions PATCH
- [ ] T-205  TODO  Meal recipes PATCH
- [ ] T-206  TODO  Meal plans PATCH
- [ ] T-207  TODO  Task reorder safety
- [ ] T-208  TODO  Task parent cycle check
- [ ] T-209  TODO  Scheduler per-row counter
- [ ] T-210  TODO  Settings null preservation

### Milestone 3 — Timezone
- [ ] T-301  TODO  getUserTimezone helper
- [ ] T-302  TODO  query-executor uses user TZ
- [ ] T-303  TODO  Dashboard uses user TZ
- [ ] T-304  TODO  Frontend drops local dates

### Milestone 4 — Dashboard summary
- [ ] T-401  TODO  Extend summary with daily series
- [ ] T-402  TODO  iOS summary compatibility
- [ ] T-403  TODO  useDashboardData → query+summary

### Milestone 5 — TanStack Query rollout
- [ ] T-501  TODO  useFinanceData
- [ ] T-502  TODO  useMealsData
- [ ] T-503  TODO  useReviewData
- [ ] T-504  TODO  useInboxData
- [ ] T-505  TODO  Audit remaining ad-hoc fetches

### Milestone 6 — Auth + CSRF
- [ ] T-601  TODO  PBKDF2 admin password
- [ ] T-602  TODO  CSRF token issuance
- [ ] T-603  TODO  CSRF header required

### Milestone 7 — Infrastructure
- [ ] T-701  TODO  fetchWithTimeout helper
- [ ] T-702  TODO  Backup scheduler
- [ ] T-703  TODO  Multi tool-call parser
- [ ] T-704  TODO  Rename fireworks.js → ai-workspace.js

### Milestone 8 — Cleanup
- [ ] T-801  TODO  Delete shared/schemas
- [ ] T-802  TODO  Delete ios/Packages/YeneDeskKit
- [ ] T-803  TODO  Root-context Dockerfiles

### Milestone 9 — UX & docs
- [ ] T-901  TODO  Notes FTS
- [ ] T-902  TODO  Split Settings.jsx
- [ ] T-903  TODO  Split Home.jsx
- [ ] T-904  TODO  Page-level tests
- [ ] T-905  TODO  Sanitize sync + iOS README

### Milestone 10 — CI
- [ ] T-1001 TODO  Lint in CI
- [ ] T-1002 TODO  Bump express-rate-limit

## Deviations from plan
(empty — log any here with justification)
```

Format rules the agent must follow:

- One line per task, with status and one-line description.
- When marking DONE, append the commit SHA in parens: `- [x] T-101 DONE
  (commit abcdef1) Bump sanitize-html`.
- "Last verification" is updated after every full plan-level verification run.
- "Deviations from plan" captures any case where the agent chose differently
  than the spec. Required entry: task ID, what changed, why.

---

## 6. Verification harness

### Task-level (fast, targeted)

Used inside the per-task loop. Examples:

- `npm -w @yenedesk/backend test -- --test-name-pattern=<pattern>`
- `npm -w @yenedesk/frontend test -- src/<path>/<file>.test.jsx`
- `npm -w @yenedesk/ops-dashboard test`
- `grep -rn "<pattern>" <path>`
- `node -e "require('./<path>')"`

### Milestone-level (broader)

Run after every task in a milestone is DONE:

- Full workspace tests: `npm test`
- Affected lint: `npm -w @yenedesk/<workspace> run lint`
- Affected build (frontends / ops): `npm -w @yenedesk/<workspace> run build`

### Plan-level (the success criteria)

Run before marking the plan complete:

```bash
bash scripts/verify-plan.sh
```

This script (created in T-003) runs in order:

1. `npm ci` (clean install)
2. `npm test` (all workspaces)
3. `npm audit --omit=dev --audit-level=high` (exits 0 means clean)
4. `npm -w @yenedesk/backend run lint`
5. `npm -w @yenedesk/frontend run lint`
6. `npm -w @yenedesk/ops-dashboard run lint`
7. `npm -w @yenedesk/frontend run build`
8. `npm -w @yenedesk/ops-dashboard run build`
9. `docker build -f Dockerfile.backend . -t yenedesk-backend:verify` (skipped
   if `SKIP_DOCKER=1`)
10. `docker build -f Dockerfile.frontend . -t yenedesk-frontend:verify` (skipped
    if `SKIP_DOCKER=1`)

Plus a final pass that greps the success-criteria conditions from §1.

---

## 7. Out of scope

The following items appear in the reviews but are deliberately not addressed
by this plan. Each has a reason.

| ID | Item | Reason |
|----|------|--------|
| I-30 | Replace `INSERT/UPDATE … RETURNING` for the ~30 "create then SELECT" route patterns | Mechanical refactor, not a correctness fix. Touching every route invites regressions. Will only be done where a specific bug requires it. |
| I-31 | Replace `looksLikePromptLeak` denylist with allowlist | Defense-in-depth feature only; not a correctness boundary. User explicitly declined. |
| I-32 | Token-budget enforcement on AI context | Hasn't manifested as a real bug in this single-user workspace. User explicitly declined. |
| I-33 | Replace heuristic follow-up detection with structured intent | Works for the dominant cases; rewriting risks regressing Telegram UX. User explicitly declined. |
| I-34 | Unify soft-delete vs hard-delete across domains | Both reviews call this "probably fine for a single-user app". Treat the current state as intentional and document it where it bites (T-201 covers the one place it actually leaks). |
| I-35 | Extract `<TerminalPanel>`/`<DataLabel>` primitives | Visual polish, not a bug. Plan does targeted page splits only; full refactor was explicitly declined. |
| I-36 | Dependabot config | Useful but explicitly declined by user. Plan addresses the active CVE directly (T-101, T-1002). |
| I-37 | Docker build job in CI | Plan does build verification once (T-803). User declined a permanent CI job. |
| I-38 | iOS CI build (Xcode on macOS runner) | Slow + expensive. User declined. iOS docs honesty (T-905) covers the auth posture. |
| I-39 | Replace `window.prompt` in Finance budget editing | Out of scope; UI debt unrelated to the reviewed issues. |
| I-40 | Express 4 → 5 migration | Both reviews say not a real problem. |
| I-41 | better-sqlite3 9.x → 12.x | Working fine. `RETURNING` adoption would also be required; both declined. |
| — | Hono / Bun / Drizzle migrations from Option A/B of the reviews | These are "rewrite, not fix". Out of scope by user instruction. |
| — | Migrating iOS to API-key + Keychain | User explicitly chose "defer iOS auth + document dev-only". Re-evaluate when iOS is intended for production use. |
| — | Wiring `@yenedesk/schemas` as real contract | Replaced by "delete the package" decision. Re-evaluate if contract drift becomes a measurable problem. |
| — | OpenAPI / generated clients | Same as above. Out of scope. |
| — | Bundle analyzer / framer-motion / recharts trims | Defer; cosmetic. |
| — | Sentry / GlitchTip integration | Out of scope; plan keeps existing pino logger. |

---

## Appendix A: file inventory cited by the plan

For the agent's session-start ritual, a quick file-presence sanity check.
Every path below must exist before Milestone 1 begins. Missing paths = the
agent is in the wrong worktree or branch.

```text
backend/server.js
backend/database.js
backend/schema.sql
backend/package.json
backend/lib/auth.js
backend/lib/session.js
backend/lib/sanitize.js
backend/lib/dates.js
backend/lib/scheduler.js
backend/lib/ai/client.js
backend/lib/integrations/fireworks.js       # renamed in T-704
backend/lib/integrations/query-executor.js
backend/lib/integrations/telegram-api.js
backend/lib/integrations/telegram-service.js
backend/lib/integrations/message-ingestions.js
backend/routes/auth.js
backend/routes/notes.js
backend/routes/finance.js
backend/routes/fitness.js
backend/routes/meals.js
backend/routes/tasks.js
backend/routes/dashboard.js
backend/routes/settings.js
backend/routes/backup.js
backend/validators/finance.js
backend/validators/notes.js
backend/validators/tasks.js
backend/validators/meals.js
backend/tests/*.test.js
frontend/package.json
frontend/src/lib/api.js
frontend/src/lib/query.js
frontend/src/lib/sanitize.js
frontend/src/hooks/useDashboardData.js
frontend/src/hooks/useFinanceData.js
frontend/src/hooks/useMealsData.js
frontend/src/hooks/useReviewData.js
frontend/src/hooks/useInboxData.js
frontend/src/pages/Home.jsx
frontend/src/pages/Settings.jsx
frontend/src/pages/Inbox.jsx
frontend/src/modules/Notes.jsx
frontend/src/modules/Finance.jsx
frontend/src/modules/Meals.jsx
frontend/src/modules/Tasks.jsx
ops-dashboard/server/app.js
ops-dashboard/server/auth.js
ops-dashboard/tests/*.test.js
ios/YeneDeskNative/Networking/APIClient.swift
ios/README.md
ios/Packages/YeneDeskKit/                   # deleted in T-802
shared/schemas/                             # deleted in T-801
Dockerfile.backend
Dockerfile.frontend
Dockerfile.ops-dashboard
docker-compose.yml
.github/workflows/ci.yml
.github/workflows/deploy-production.yml
package.json
```
