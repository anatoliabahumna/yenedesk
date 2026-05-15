# YeneDesk Remediation Review Plan — Repo State Review

Reviews the work executed against `IMPLEMENTATION_PLAN.md`. **State-based,
not diff-based.** This review treats the current repo as the only source of
truth: what's on disk now, what the tests do now, what `npm audit` says
now. Git history, commit count, branch comparison, and task→commit mapping
are irrelevant.

The remediation may have been delivered as one commit, 47 commits, a
squash, a rebase, or by hand; the review does not care. It only asks:
*does the current repo match the state `IMPLEMENTATION_PLAN.md` says it
should reach?*

## Scope

In:

- The 47 tasks `T-001`..`T-1002` across milestones `M0..M10` in
  `IMPLEMENTATION_PLAN.md`.
- The plan-level success criteria in §1 (the grep / curl / test invariants
  the final state must satisfy).
- The traceability matrix in §2 (every `I-xx` issue maps to a task that
  is now satisfied, or is listed in §7).
- The `PROGRESS.md` ledger and any `BLOCKED-*.md` files at the repo root —
  read as informational claims to be checked against actual state.

Out:

- `AI_OVERHAUL_PLAN.md` and any `T-A0xx` tasks.
- `IMPLEMENTATION_PLAN.md` §7 items.
- Design re-litigation.
- Git history and commit-level review.

## Hard rules — non-negotiable

- **State on disk is ground truth.** If a file matches what the plan
  prescribes, the task is satisfied regardless of how or when it landed.
- **`PROGRESS.md` is hearsay.** A task marked DONE may not be; a task
  marked TODO may already be. Every claim is verified against the actual
  files, tests, and command outputs.
- **`BLOCKED-*.md` files are claims, not verdicts.** Read each one, but
  verify the underlying state — sometimes the blocker resolved itself,
  sometimes the file documents a real gap.
- **Read-only.** The reviewer does not fix issues, does not run
  destructive commands, does not modify `IMPLEMENTATION_PLAN.md`. It
  records findings.
- **Every finding cites file:line, command output, or test result.**
- **Passing the plan's Verification command is necessary, not sufficient.**
  Every task also gets a code-level spot check (Phase 2.2).
- **No git-history checks.** No `git log`, no `git diff main..HEAD`, no
  commit grep. If you find yourself reaching for git history, you're
  doing the wrong review.

## Process — execute phases in order

### PHASE 1 — Baseline state

No halt conditions. Capture the current state of the repo and the
plan-level invariants. Findings here feed Phase 2 and Phase 3; they do
not stop the review.

1. **Worktree state.**
   - `pwd` confirms the working directory is the repo under review.
   - `git status --short` — record dirty / clean. Dirty is not a halt;
     it's a flag noted in the report.
   - `wc -l PROGRESS.md` — exists.
   - `find . -maxdepth 1 -name 'BLOCKED-*.md' -print` — list any blocked
     markers. Read each. These become Phase 3 cross-checks.

2. **Plan-level success criteria from `IMPLEMENTATION_PLAN.md` §1.** Run
   every checkbox verbatim. Record pass / fail / unverifiable for each:
   - `npm test` per workspace (backend, frontend, ops-dashboard) — record
     pass counts. Compare against ≥195 / ≥35 / ≥16.
   - `npm audit --omit=dev` — record critical/high counts.
   - `npm run lint` per workspace — exit codes.
   - `node -e "require('./backend/lib/integrations/ai-workspace')"` — must
     resolve. `grep -rn "require.*fireworks" backend/` — only `tests/`.
   - `grep -rn "@yenedesk/schemas" .` — zero outside `node_modules`;
     `shared/schemas/` absent; root `package.json` workspaces clean.
   - `ls ios/Packages/YeneDeskKit 2>/dev/null` — empty.
   - `docker build -f Dockerfile.backend .` and `-f Dockerfile.frontend .`
     — skip with UNVERIFIABLE if docker isn't available; otherwise both
     succeed.
   - Auth + CSRF `curl` round-trip — UNVERIFIABLE if no running backend.
   - `grep -rn "COALESCE(?" backend/routes/` — only `tasks.js`
     `recurrence_group_id` line.
   - `grep -n "Promise.allSettled" frontend/src/hooks/useDashboardData.js`
     — zero.
   - `grep -rn "useState\|useEffect" frontend/src/hooks/use{Finance,Meals,Review,Inbox}Data*`
     — no ad-hoc fetch state.
   - `grep -rn "actionConfirmation" ops-dashboard/server/app.js` — only
     inside `requireMutationConfirmation` / audit log calls.
   - `grep -rn "ALL_MUTATING_ROUTES" ops-dashboard/tests/` — at least one
     hit.
   - `grep -n "fetchWithTimeout" backend/routes/dashboard.js
     backend/lib/ai/client.js backend/lib/integrations/telegram-api.js` —
     all three covered.
   - `find . -maxdepth 1 -name 'BLOCKED-*.md'` — list; each is a finding
     for Phase 3.
   - `PROGRESS.md` — every task marked DONE or DEFERRED. Anything else is
     a finding.

3. **Initialize `REVIEW_REPORT.md`.** Overwrite any prior halted report.
   Populate the baseline block:

   ```markdown
   # YeneDesk Remediation Review — Report

   ## Phase 1 — Baseline state
   - Working dir: <path>
   - Tree clean: yes / no
   - PROGRESS.md tasks: DONE <n> / DEFERRED <n> / TODO <n> / BLOCKED <n>
   - BLOCKED-*.md files at root: <list, or none>
   - Backend tests: <n> passing
   - Frontend tests: <n> passing
   - Ops tests: <n> passing
   - npm audit (critical / high): <n> / <n>
   - Lint (backend / frontend / ops): <0|1> / <0|1> / <0|1>
   - Plan §1 invariants passing: <X of Y>
   - Docker builds: verified / skipped / fail
   - Auth+CSRF round-trip: verified / skipped / fail
   ```

### PHASE 2 — Per-task state verification

For every task in `IMPLEMENTATION_PLAN.md` §3, in order. Three steps each.

#### 2.1 Run the task's Verification command verbatim

Each task has a Verification block. Run it exactly. Capture stdout +
exit code.

Manual verification items ("opening README shows the section", "browser
has both cookies") — inspect the file directly or mark UNVERIFIABLE.

#### 2.2 Code-level spot check (state-based)

The Verification command can be green while the code drifted. For each
task, also confirm the current state matches the plan's intent. Read the
named files; verify the pattern is present.

| Task | State check (in addition to Verification) |
|------|--------------------------------------------|
| T-001 | `backend/.eslintrc.cjs` exists; `npm run lint` (backend) exits 0. |
| T-002 | `.github/workflows/ci.yml` runs `npm run lint` for backend. |
| T-003 | `PROGRESS.md` exists; `scripts/verify-plan.sh` exists and is executable. |
| T-101 | `backend/package.json` shows `"sanitize-html": "^2.18.0"` or later; critical audit count is 0. |
| T-102 | `grep -n "actionConfirmation" ops-dashboard/server/app.js` — no hits inside `publicConfig`; regression test present. |
| T-103 | Every mutating `/admin-api/*` route has `requireMutationConfirmation` or is in `READ_ONLY_OR_AUTH_ROUTES`; enumeration test exists. |
| T-104 | `ops-dashboard/README.md` has "Mutation policy" section; `READ_ONLY_OR_AUTH_ROUTES` exported. |
| T-105 | `backend/validators/finance.js` — `file_id` is `z.string().uuid(...)`. |
| T-106 | `backend/routes/finance.js` — `path.resolve` containment guard on both read and `rmSync` paths. |
| T-107 | `normalizeAmount` returns `-45` for `(45.00)`, `1234.56` for `$1,234.56`, `null` for `abc`/`0`. |
| T-201 | `backend/lib/integrations/query-executor.js queryFinance` SQL has `AND t.deleted_at IS NULL`. |
| T-202 | `backend/routes/notes.js` PATCH uses dynamic builder; `{content: null}` → SQL NULL. |
| T-203..T-206 | Each PATCH handler iterates whitelisted fields, pushes only `!== undefined`; nullable columns accept null, NOT NULL columns reject it. |
| T-207 | `routes/tasks.js` `/order` and `/reorder` filter `WHERE deleted_at IS NULL` and validate input against the open-task set. |
| T-208 | `routes/tasks.js` PATCH — self-parent, deleted-parent, cycle each rejected with 400. |
| T-209 | `lib/scheduler.js` — `generated` counter declared inside the per-row try block; `last_generated_at` writes per-row value. |
| T-210 | `lib/settings-store.js saveSettings` DELETEs the row when value is null; GET reflects null. |
| T-301 | `lib/dates.js` exports `getUserTimezone()` with the documented fallback chain and a 1-minute cache. |
| T-302 | `query-executor.js resolveDateRange` no longer uses `new Date()` getters; TZ-aware. |
| T-303 | `routes/dashboard.js` summary uses `getUserTimezone()` for date math; weather URL still uses location TZ. |
| T-304 | `frontend/src/hooks/useDashboardData.js` — `getLocalDateString`/`getWeekStart` absent. |
| T-401 | Summary response includes `dailySpend`, `dailyWorkouts`, `dailyMealCount`, `dailyTaskCounts`, each length 7; finance includes deleted-filter. |
| T-402 | iOS — `swiftc -parse` succeeds, or UNVERIFIABLE. |
| T-403 | `useDashboardData.js` — two `useQuery` calls, no `Promise.allSettled`; `Home.test.jsx` exists. |
| T-501..T-504 | Each `useXxxData.js` uses `useQuery`/`useMutation`; no `useEffect+fetch` data loading. |
| T-505 | `grep -rn "fetch(\|apiJson(" frontend/src/pages frontend/src/modules \| grep -v "useQuery\|useMutation"` returns 0. |
| T-601 | `admin_credentials` storage exists; PBKDF2 with iterations=210000, keylen=64, sha512; `/api/auth/change-password` route present. |
| T-602 | Session payload includes `csrf` claim; `yenedesk_csrf` cookie set on login. |
| T-603 | `lib/auth.js` enforces `X-CSRF-Token` on session-auth non-GET; API-key bypass; frontend `lib/api.js` sets the header. |
| T-701 | `backend/lib/http-client.js` exports `fetchWithTimeout`; no raw `await fetch(` remains in `backend/routes` or `backend/lib`. |
| T-702 | `lib/scheduler.js` honors `backup.schedule`; `last_backup_at` and `last_backup_status` persisted; `lib/backup.js` shared module exists. |
| T-703 | `ai-workspace.js parseToolResponse` returns an array; ingestion stores all parsed actions; transaction iterates. |
| T-704 | `lib/integrations/ai-workspace.js` exists; `fireworks.js` removed or is a thin re-export; `require.*fireworks` only in tests. |
| T-801 | `shared/schemas/` absent; no `@yenedesk/schemas` references; workspaces array clean. |
| T-802 | `ios/Packages/YeneDeskKit/` absent; no Xcode project references. |
| T-803 | Dockerfiles use root context; `docker build` succeeds for both (UNVERIFIABLE if no docker). |
| T-901 | `Notes.jsx` search uses `useQuery` against `/api/notes/search`, debounced. |
| T-902 | `wc -l frontend/src/pages/Settings.jsx` ≤ 300; per-section components under `pages/settings/`. |
| T-903 | `wc -l frontend/src/pages/Home.jsx` ≤ 300; cards under `pages/home/`. |
| T-904 | Home / Inbox / Notes test files exist. |
| T-905 | Sanitize allowlist sync tests on both sides; `ios/README.md` no longer contains "no longer mounts". |
| T-1001 | All three workspaces have `lint` scripts; CI runs all three. |
| T-1002 | `express-rate-limit` ≥8.6.0 in both workspaces; high audit count is 0. |

#### 2.3 Half-measure scan

For each task's touched files, scan for `TODO`, `FIXME`, `XXX`,
`eslint-disable`, `@ts-ignore`. Any new occurrence relative to the plan
intent is a finding.

Classify each task:

- **PASS** — Verification green, state matches plan intent, no half-measures.
- **PARTIAL** — Verification green, but at least one plan step skipped /
  done differently. Record what is missing.
- **FAIL** — Verification fails OR the prescribed state is not present.
- **REGRESSION** — Verification green, but the implementation introduced
  a new problem (broken unrelated test, new TODO/disable, leaked file,
  surprise major-version bump).
- **UNVERIFIABLE** — Needs resources the reviewer doesn't have (docker,
  Xcode, running backend). Record what is needed.
- **DEFERRED-OK** — Plan §7 lists this task as deferred with a stated
  reason. Confirm the state matches the deferral (i.e., the underlying
  code is unchanged, no half-fix snuck in).

### PHASE 3 — Cross-cutting state checks

Phase 2 reviews each task in isolation. Phase 3 catches problems that
span multiple tasks or that the plan didn't anticipate.

1. **Soft-delete consistency.** Every finance aggregate (`queryFinance`,
   dashboard summary daily series, dashboard weekly spend) includes
   `t.deleted_at IS NULL`. Grep:
   `grep -rn "finance_transactions" backend/lib backend/routes` and read
   each match.
2. **Timezone consistency.** `grep -rn "new Date()" backend/lib/integrations/query-executor.js backend/routes/dashboard.js`
   — zero hits used for "today" math.
3. **PATCH dynamic-builder consistency.** All five PATCH handlers (notes,
   finance categories, finance transactions, meal recipes, meal plans)
   share the same pattern. Drift, even when functional, is a finding.
4. **Mutation-policy enforcement.** Walk the ops-dashboard Express app's
   router stack at runtime if possible: enumerate every POST/PUT/PATCH/
   DELETE under `/admin-api`, compare against
   `requireMutationConfirmation` middleware or `READ_ONLY_OR_AUTH_ROUTES`.
5. **CSRF coverage.** `/api/*` requires the header for session-auth non-GET;
   `/admin-api/*` has its own auth (verify it's documented); Telegram
   webhook skip is method-scoped, not blanket.
6. **Test-count delta.** Phase 1 captured counts. Compare against ≥195 /
   ≥35 / ≥16. Below = finding.
7. **Dead-file presence.** `shared/schemas/` and `ios/Packages/YeneDeskKit/`
   absent (Phase 1 already greps; Phase 3 confirms no straggler imports).
8. **Lockfile hygiene.** `git diff HEAD~1 -- package-lock.json 2>/dev/null`
   or, if no useful baseline, just inspect the lockfile for unexpected
   transitive jumps. This is the one place a git command is allowed — and
   only as a courtesy diff, not as a reviewer gate.
9. **PROGRESS.md vs reality.** For every task `PROGRESS.md` marks DONE,
   the Phase 2 verdict should be PASS. Mismatch = high-severity finding
   (ledger lies). For every task marked TODO/BLOCKED, the Phase 2 verdict
   should be FAIL or UNVERIFIABLE — if it's actually PASS, ledger is
   stale (low-severity but record).
10. **`BLOCKED-*.md` reality check.** For each blocked file, read it.
    Then verify the underlying claim against the current state. Possible
    outcomes:
    - Blocker still real → high-severity finding tied to the task.
    - Blocker resolved but file not removed → low-severity (paper trail).
    - File documents a deferral that should live in §7 instead → finding
      to relocate.
11. **Out-of-scope respect.** Walk `IMPLEMENTATION_PLAN.md` §7. For each
    declined item (I-30, I-31, I-32, I-33, I-34, I-35, I-36, I-37, I-38,
    I-39, I-40, I-41, Hono/Bun/Drizzle, OpenAPI, Sentry), confirm the
    current code state does **not** silently include the declined work.
    Silent scope creep is a finding even when the change is good.
12. **AI overhaul boundary.** No `lib/ai/observer.js`, `lib/ai/retry.js`,
    `lib/ai/agent.js`, `lib/ai/tools/registry.js`, `ai_calls` table, or
    `ai_conversations`/`ai_messages` tables. If any are present, the
    remediation branch has been contaminated with overhaul work.

### PHASE 4 — Findings report

Write findings into `REVIEW_REPORT.md` (initialized in Phase 1).
Overwrite any prior halted report.

```markdown
## Phase 2 — Per-task verdicts

| Task | Verdict | Evidence | Notes |
|------|---------|----------|-------|
| T-001 | PASS | `backend/.eslintrc.cjs:1`; `npm run lint` exit 0 | — |
| T-103 | PARTIAL | `app.js:457` `/integrations/ai/test` missing `requireMutationConfirmation` | Plan step 2 lists this route as mutating |
| ... | ... | ... | ... |

## Phase 3 — Cross-cutting findings

### F-1 — <one-line title>
- Severity: high|medium|low
- Affected tasks: T-xxx, T-yyy
- Evidence: <file:line>, <command output>
- Recommended action: <one paragraph>

## Summary

- PROGRESS.md claim: <X DONE, Y DEFERRED, Z TODO, W BLOCKED>
- Phase 2 actual: PASS <n> / PARTIAL <n> / FAIL <n> / REGRESSION <n> / UNVERIFIABLE <n> / DEFERRED-OK <n>
- Ledger vs reality mismatches: <n>
- BLOCKED-*.md files at root: <list>
- Cross-cutting findings: <n> (high: <n>, medium: <n>, low: <n>)

## Recommendations
1. <ranked by severity>
2. ...
```

## Severity rubric

- **High** — Plan §1 success criterion fails in the current state, OR a
  security task's prescribed state is not present (T-101, T-103, T-104,
  T-105, T-106, T-601, T-602, T-603), OR data-loss risk (T-202..T-206,
  T-207, T-210), OR `PROGRESS.md` marks DONE for a task whose state is
  not actually present, OR a `BLOCKED-*.md` exists at the repo root
  whose blocker is real.
- **Medium** — Correctness task's prescribed state is not present
  (T-201, T-208, T-209, T-301..T-303, T-401, T-701..T-703), OR
  inter-task drift (Phase 3 #1, #2, #3, #4).
- **Low** — Style / docs / organization task incomplete (T-104 docs,
  T-901..T-905, T-1001 CI hardening), OR ledger stale in the
  "more-done-than-it-says" direction.

## Stop condition

The review is done when `REVIEW_REPORT.md` contains:

- Phase 1 baseline block populated.
- Phase 2 per-task verdict table covering all 47 tasks with one of
  PASS / PARTIAL / FAIL / REGRESSION / UNVERIFIABLE / DEFERRED-OK.
- Phase 3 cross-cutting section covering all 12 checks (some may report
  "no finding").
- Summary block with counts and ledger-vs-reality delta.
- Recommendations ranked by severity.

Print to chat:

```
REMEDIATION REVIEW COMPLETE.
Tasks reviewed: 47
PASS: <n>  PARTIAL: <n>  FAIL: <n>  REGRESSION: <n>  UNVERIFIABLE: <n>  DEFERRED-OK: <n>
Ledger mismatches: <n>
BLOCKED-*.md at root: <n>
Cross-cutting findings: <n> (high: <n>, medium: <n>, low: <n>)
Report: REVIEW_REPORT.md
```

Then stop. Do not fix code, do not open PRs, do not modify
`IMPLEMENTATION_PLAN.md`, do not propose work outside the report's
Recommendations section.
