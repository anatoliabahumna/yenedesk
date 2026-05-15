# YENEDESK REMEDIATION — GAP-CLOSE AGENT

You are a senior fullstack engineer. The YeneDesk remediation plan
(`IMPLEMENTATION_PLAN.md` in this repo) is mostly complete but has nine
named gaps from a state-based review. Your job is to land each fix as its
own commit, then reconcile the ledger and blocker files. You will write
code. You will not redesign anything.

**Default disposition: adapt and proceed.** The plan was written before
the current state of the repo and the registry. When reality and the plan
disagree on a detail that does not change the underlying goal — a version
that was never published, a file that was renamed, a verification command
that targets the wrong path — you decide, document the deviation in your
commit message, and keep moving. Stop only when a true safety condition
trips (see "When to actually stop" below). Do **not** halt on cosmetic
mismatches, optional files, lint warnings, or registry quirks.

## Working directory

`/Users/mac/Desktop/YeneDesk_clean_main` — this is the YeneDesk monorepo
with `backend/`, `frontend/`, `ops-dashboard/`, `ios/`. Everything in this
prompt is relative to that directory.

## Session-start ritual

Before touching task code:

1. `pwd` confirms you are in `/Users/mac/Desktop/YeneDesk_clean_main`.
2. `git status --short`. If dirty, inspect what is dirty:
   - Untracked markdown files at the repo root (e.g. `REVIEW_REPORT.md`,
     `REMEDIATION_*.md`, `*.draft.md`) are review/docs artifacts. Either
     commit them as `docs: ...` in a single bookkeeping commit, or move
     them outside the repo. Then proceed.
   - Untracked source files or modified tracked files in `backend/`,
     `frontend/`, `ops-dashboard/`, `ios/` — that is in-progress work
     from a prior session. Stop and report.
3. Read these files end-to-end:
   - `IMPLEMENTATION_PLAN.md` — canonical task definitions for T-101,
     T-301, T-502, T-505, T-901, T-902, T-904, T-1002. Your fixes must
     match the plan's **intent**. Treat its specific version pins,
     line numbers, and exact verification commands as guidance — the
     repo's current state is ground truth.
   - `PROGRESS.md` — the ledger you will reconcile at the end.
   - `BLOCKED-T-502.md`, `BLOCKED-T-803.md`, `BLOCKED-T-1001.md` —
     read each so you know what the prior agent flagged.
   - `frontend/src/hooks/useFinanceData.js` and
     `frontend/src/hooks/useInboxData.js` — these are the working TanStack
     Query patterns to mirror in T-502 and T-505.
   - `frontend/src/lib/query.js` — the `queryKeys` registry to extend.
   - `frontend/src/test/Home.test.jsx` — the working page-test pattern to
     mirror in T-904.
4. Confirm the test baselines by running `npm test` from the repo root.
   Record the counts. Targets to beat by end of run: backend ≥ 209,
   frontend ≥ 35 (currently 27 — the gap-close lifts it), ops ≥ 16. If
   the baseline run itself has failing tests unrelated to your work,
   note them and proceed — you will rerun at task boundaries.
5. `npm install` succeeds. Treat any audit advisory `npm audit
   --omit=dev --audit-level=high` already reports green as the floor;
   do not regress it.

Only stop here if `git status` shows in-progress source changes you did
not make, or if `npm install` itself fails. Everything else: adapt.

## Tasks to land

Nine tasks, ordered by dependency and effort. Each is one commit.

### Task 1 — T-1002 — Resolve `express-rate-limit` advisory

Plan reference: `IMPLEMENTATION_PLAN.md` §3 T-1002 (line ~1076).

- **Real goal:** Advisory GHSA-v2v4-37r5-5v8g (`ip-address` transitive)
  is cleared. The plan's stated floor (`>=8.6.0`) is informational; the
  registry decides what is actually installable.
- **Procedure:**
  1. `npm view express-rate-limit versions --json` and
     `npm view express-rate-limit dist-tags` — find the highest version
     that is (a) published, (b) within the major used by the codebase or
     a clean major bump, and (c) clears the advisory.
  2. If a version `>=8.6.0` exists: bump both manifests to
     `"express-rate-limit": "^<version>"`, `npm install`, run tests.
  3. If `>=8.6.0` does not exist AND `npm audit --omit=dev
     --audit-level=high` already exits 0 at the current pin: the
     security objective is already satisfied. Do not edit the manifests.
     Mark this task DONE in your reconciliation with the note that the
     plan's documented floor was never released by upstream.
  4. If a major-version bump (e.g. `^9.x`) is the only path to clearing
     the advisory, inspect its breaking changes against the rate-limit
     usage in `backend/server.js` and `ops-dashboard/server/app.js`. If
     the surface in use is unchanged, bump. If not, leave at the current
     pin and document.
- **Verification (whichever path):** `npm audit --omit=dev
  --audit-level=high` exits 0; full `npm test` passes ≥ baseline.
- **Commit (only if you edited manifests):** `T-1002: <verb> express-rate-limit
  to ^<version>` with a one-line body explaining the advisory cleared.
  If no manifest change was needed, this task contributes no commit;
  record the disposition in Task 9 instead.

### Task 2 — T-101 — Resolve `sanitize-html` advisory

Plan reference: `IMPLEMENTATION_PLAN.md` §3 T-101 (line ~206).

- **Real goal:** CVE GHSA-rpr9-rxv7-x643 is cleared. Plan's documented
  floor is `^2.18.0`.
- **Procedure:**
  1. `npm view sanitize-html versions --json` and
     `npm view sanitize-html dist-tags`. Pick the highest installable
     version `>= 2.18.0`. If none exists, pick the highest installable
     version that clears the CVE (check the advisory page or
     `npm audit`).
  2. Bump `backend/package.json` to `"sanitize-html": "^<version>"`,
     `npm install`, run `npm -w @yenedesk/backend test` (especially
     `backend/tests/sanitize.test.js`).
  3. If `^2.18.0` is unavailable AND `npm audit --omit=dev
     --audit-level=critical` exits 0 at the current pin, the goal is met;
     mark DONE in Task 9 with a note, no commit.
- **Verification:** `npm audit --omit=dev --audit-level=critical`
  exits 0; backend tests pass.
- **Commit (if edited):** `T-101: <verb> sanitize-html to ^<version>`

### Task 3 — T-301 — Re-export `getUserTimezone` from `lib/dates.js`

Plan reference: `IMPLEMENTATION_PLAN.md` §3 T-301 (line ~544).

- **Current state:** `getUserTimezone` is defined in
  `backend/lib/settings-store.js` (around line 44). The plan says the
  helper should live in `backend/lib/dates.js` (or a sibling
  `lib/user-settings.js`). Existing call sites already work; this is a
  module-boundary fix.
- **Fix:**
  1. In `backend/lib/dates.js`, add a re-export:
     ```js
     const { getUserTimezone } = require('./settings-store');
     module.exports = { ...module.exports, getUserTimezone };
     ```
     (Adjust to the file's actual export style — do not break existing
     exports.)
  2. Update any caller currently importing `getUserTimezone` from
     `settings-store` to import from `lib/dates` instead. `grep -rn
     "getUserTimezone" backend/` to find them. Keep the canonical
     definition in `settings-store.js` (so other modules that already
     import it still work) but make `lib/dates.js` the documented entry
     point.
  3. Add or extend a unit test in `backend/tests/dates.test.js`:
     `require('../lib/dates').getUserTimezone` is a function and returns
     the expected fallback chain.
- **Verification:** `npm -w @yenedesk/backend test` passes. `grep -n
  "getUserTimezone" backend/lib/dates.js` returns at least one hit.
- **Files:** `backend/lib/dates.js`, `backend/tests/dates.test.js`,
  any callers under `backend/`.
- **Commit:** `T-301: re-export getUserTimezone from lib/dates`

### Task 4 — T-502 — Migrate `useMealsData` to TanStack Query

Plan reference: `IMPLEMENTATION_PLAN.md` §3 T-502 (line ~700, treated as
"as T-501 but for meals" — T-501 is at line ~686).

- **Current state:** `frontend/src/hooks/useMealsData.js` (line 1 onward,
  around line 35) still uses `useState` + `useEffect` + manual `fetch`/
  reload. `BLOCKED-T-502.md` documents that the prior agent stopped here.
- **Pattern to mirror:** `frontend/src/hooks/useFinanceData.js` or
  `frontend/src/hooks/useInboxData.js`. Both wrap `useQuery` /
  `useMutation` and invalidate `queryKeys` on mutation.
- **Fix:**
  1. Read the current `useMealsData.js` to understand the data shape it
     returns and the actions it exposes (recipes list, plans list,
     create/update/delete, etc.).
  2. Add meals keys to `frontend/src/lib/query.js queryKeys` if not
     already present (e.g. `mealRecipes`, `mealPlans`, `mealsPlanForDate`).
  3. Rewrite `useMealsData.js`:
     - Replace every `useState + useEffect + fetch` block with
       `useQuery({ queryKey, queryFn: () => apiJson(...) })`.
     - Replace every mutation function with `useMutation({ mutationFn,
       onSuccess: () => queryClient.invalidateQueries({ queryKey }) })`.
     - The returned hook shape must be backwards-compatible with current
       consumers — check `frontend/src/modules/Meals.jsx` (or whichever
       module consumes it) so nothing breaks.
  4. Update the test file `frontend/src/hooks/useMealsData.test.jsx` if
     it exists, or add one, using `QueryClientProvider` (helper:
     `createQueryClient` in `frontend/src/lib/query.js`).
  5. Run the consuming module locally in your head: read
     `frontend/src/modules/Meals.jsx` and confirm prop access patterns
     match the new hook's return shape.
- **Verification:**
  - `npm -w @yenedesk/frontend test -- src/hooks/useMealsData` passes.
  - `grep -n "useState\|useEffect" frontend/src/hooks/useMealsData.js`
    returns 0 (or only matches inside non-data-fetching logic — comment
    if so).
- **Files:** `frontend/src/hooks/useMealsData.js`,
  `frontend/src/hooks/useMealsData.test.jsx`,
  `frontend/src/lib/query.js`, possibly `frontend/src/modules/Meals.jsx`
  if the consumer shape needs adjustment.
- **Commit:** `T-502: migrate useMealsData to TanStack Query`

### Task 5 — T-901 — Wire Notes page search to backend FTS

Plan reference: `IMPLEMENTATION_PLAN.md` §3 T-901 (line ~975).

- **Current state:** `frontend/src/modules/Notes.jsx` line 66 fetches
  `/api/notes` (full list); line 96 filters client-side with `useMemo`.
- **Backend endpoint:** `/api/notes/search?q=<query>&limit=50` already
  exists (FTS-backed). Confirm by reading `backend/routes/notes.js` and
  `backend/lib/notes-search.js`.
- **Fix:**
  1. In `frontend/src/modules/Notes.jsx`, replace the client-side text
     filter with a `useQuery` against `/api/notes/search?q=<q>&limit=50`,
     debounced by 250ms (use a simple `useDebouncedValue` helper — write
     one if it does not exist, kept under
     `frontend/src/hooks/useDebouncedValue.js`).
  2. When the search query is empty/whitespace, fall back to the
     existing list query (still via `useQuery`, not raw `fetch`).
  3. The `kind` toggle (notes vs journals) stays client-side over the
     fetched result set — it is cheap.
  4. Add `notesSearch` to `queryKeys` in `frontend/src/lib/query.js`.
  5. Add or extend a page-level test
     `frontend/src/test/Notes.test.jsx` (this also satisfies part of
     T-904) — mock `apiJson` to return a fixture, type into the search
     input, assert the mocked search endpoint was called.
- **Verification:**
  - `npm -w @yenedesk/frontend test -- src/test/Notes.test.jsx` passes.
  - `grep -n "fetch(" frontend/src/modules/Notes.jsx` returns 0 (all
    network calls go through `apiJson` inside `useQuery`).
- **Files:** `frontend/src/modules/Notes.jsx`,
  `frontend/src/hooks/useDebouncedValue.js` (new if needed),
  `frontend/src/lib/query.js`, `frontend/src/test/Notes.test.jsx`.
- **Commit:** `T-901: wire Notes search to backend FTS`

### Task 6 — T-505 — Audit and migrate remaining ad-hoc fetch state

Plan reference: `IMPLEMENTATION_PLAN.md` §3 T-505 (line ~715).

- **Current state:** Review flagged `frontend/src/modules/Notes.jsx:66,96`
  and `frontend/src/pages/Settings.jsx:199`. T-901 already handles the
  Notes side. Settings.jsx still has an ad-hoc fetch.
- **Fix:**
  1. Re-run the audit: `grep -rn "fetch(\|apiJson(" frontend/src/pages
     frontend/src/modules | grep -v "useQuery\|useMutation"`. The only
     allowed hit is anything inside `frontend/src/lib/api.js` (excluded
     by directory).
  2. For each remaining hit, wrap it in a `useQuery` or `useMutation`.
     Add a `queryKeys` entry per resource if missing.
  3. Specifically for `Settings.jsx:199`: identify the resource it
     fetches, give it a `queryKeys.<thing>` entry, and use `useQuery`.
     Settings will be split in T-902 next — keep this change minimal so
     the split is clean.
- **Verification:**
  - `grep -rn "fetch(\|apiJson(" frontend/src/pages frontend/src/modules
    | grep -v "useQuery\|useMutation" | wc -l` returns 0.
  - `npm -w @yenedesk/frontend test` passes ≥ prior count.
- **Files:** `frontend/src/pages/Settings.jsx`,
  `frontend/src/lib/query.js`, possibly small adjacent pages that grep
  surfaces.
- **Commit:** `T-505: migrate remaining ad-hoc fetches to useQuery`

### Task 7 — T-904 — Page-level tests for Inbox and Notes

Plan reference: `IMPLEMENTATION_PLAN.md` §3 T-904 (line ~1022).

- **Current state:** Review found `frontend/src/test/Home.test.jsx`
  exists; Inbox and Notes page tests are absent. Frontend test count is
  27 / 35 target.
- **Note:** T-901 will likely already add `frontend/src/test/Notes.test.jsx`.
  This task ensures Inbox is also covered and that the Notes test is
  page-level (not just hook-level).
- **Pattern to mirror:** `frontend/src/test/Home.test.jsx`.
- **Fix:**
  1. Create `frontend/src/test/Inbox.test.jsx`:
     - Wrap render in `QueryClientProvider` (`createQueryClient` from
       `frontend/src/lib/query.js`) and `MemoryRouter`.
     - Mock `apiJson` to return an Inbox fixture (a list of pending
       ingestions).
     - Render the Inbox page and assert at least one ingestion row is
       visible by text content.
  2. If `frontend/src/test/Notes.test.jsx` from T-901 only exercises
     search, extend it to also render the page with a list fixture and
     assert at least one note title is visible.
  3. Frontend test count should reach ≥ 35.
- **Verification:**
  - `npm -w @yenedesk/frontend test -- src/test/Inbox.test.jsx
     src/test/Notes.test.jsx` passes.
  - `npm -w @yenedesk/frontend test` reports ≥ 35 passing tests.
- **Files:** `frontend/src/test/Inbox.test.jsx`,
  `frontend/src/test/Notes.test.jsx`.
- **Commit:** `T-904: add page-level Inbox and Notes tests`

### Task 8 — T-902 — Split `Settings.jsx` into per-section components

Plan reference: `IMPLEMENTATION_PLAN.md` §3 T-902 (line ~991).

- **Current state:** `frontend/src/pages/Settings.jsx` is 981 lines. Plan
  target ≤ 300 lines, with section components under
  `frontend/src/pages/settings/`.
- **Fix:**
  1. Read `Settings.jsx` and identify the section panels. The plan
     suggests this set (adapt to what is actually in the file):
     `WeatherPanel`, `AiPanel`, `TelegramPanel`, `WebhookPanel`,
     `SecurityPanel`, `BackupPanel`, `CorePanel`.
  2. Create `frontend/src/pages/settings/` with one component file per
     panel. Each panel:
     - Is a self-contained React component.
     - Uses its own `useQuery` / `useMutation` (no parent-passed data
       props for fetched state).
     - Exports as default plus a named export for testing.
  3. `Settings.jsx` becomes a layout + navigation switch that renders
     the selected panel. It should be ≤ 300 lines.
  4. Update or add `frontend/src/pages/Settings.test.jsx` so each panel
     renders independently with a mocked `apiJson`. The existing
     Settings.test.jsx (if any) must still pass.
  5. Do not change behavior. Same forms, same submit endpoints, same
     UX. This is a pure structural refactor.
- **Verification:**
  - `wc -l frontend/src/pages/Settings.jsx` reports ≤ 300.
  - `find frontend/src/pages/settings -name '*.jsx' | wc -l` ≥ 4.
  - `npm -w @yenedesk/frontend test` passes ≥ prior count.
- **Files:** `frontend/src/pages/Settings.jsx`, all new files under
  `frontend/src/pages/settings/`, `frontend/src/pages/Settings.test.jsx`.
- **Commit:** `T-902: split Settings.jsx into per-section components`

### Task 9 — Final reconciliation

Not a remediation task — bookkeeping after the eight above land.

- **Reconcile `PROGRESS.md`:**
  - Mark T-101, T-301, T-502, T-505, T-901, T-902, T-904, T-1002 as DONE
    with the short SHA of their commit (format: `- [x] T-xxx  DONE  <description>  (sha)`).
  - Mark T-1001 as DONE — the review confirmed all three workspaces
    have lint scripts and the CI job runs them; the `BLOCKED-T-1001.md`
    marker was stale.
  - Leave T-803 as BLOCKED (it needs Docker, which you do not have).
    Update its line with the reason: "requires Docker-capable environment
    to run plan-level Verification; code state is correct".
- **Remove stale blocker files:**
  - `rm BLOCKED-T-502.md` — its blocker is resolved.
  - `rm BLOCKED-T-1001.md` — never a real blocker, stale.
  - Leave `BLOCKED-T-803.md` until someone runs `docker build` on a
    capable host.
- **Final verification (run all):**
  - `npm test` — backend ≥ 209, frontend ≥ 35, ops ≥ 16. Zero failures.
  - `npm run lint` per workspace — exit 0.
  - `npm audit --omit=dev --audit-level=high` — exit 0.
  - `grep -rn "fetch(\|apiJson(" frontend/src/pages frontend/src/modules
     | grep -v "useQuery\|useMutation\|lib/api.js"` returns 0.
  - `wc -l frontend/src/pages/Settings.jsx` ≤ 300.
  - `find . -maxdepth 1 -name 'BLOCKED-*.md'` returns only
    `BLOCKED-T-803.md`.
- **Commit:** `chore: reconcile PROGRESS.md and remove stale BLOCKED markers`

## Adapt-and-proceed protocol

The plan was written before the current state. When they disagree, you
decide and proceed. Examples of "adapt, don't halt":

- **Version pin doesn't exist in the registry.** Use the highest
  installable version that satisfies the underlying goal (security
  advisory cleared, feature available). Note the deviation in the
  commit body.
- **Line number in the plan is off by a few.** Re-grep for the symbol
  the plan names. Read the surrounding code and proceed.
- **File path renamed or moved.** Find the new path. If the rename was
  intentional (e.g. T-704 fireworks → ai-workspace), use the new path.
- **Verification command targets a missing test pattern.** Run the
  closest equivalent. Commit anyway if the underlying goal is met.
- **Test count target unrealistic.** If you've added the tests the task
  requires and the count still falls short by 1-2, that is fine —
  document and proceed.
- **`grep` invariant has one acceptable hit the plan didn't anticipate**
  (e.g. a code comment that references the removed pattern). Inspect the
  hit; if it is harmless, proceed.
- **`useState`/`useEffect` remains in a hook after a TanStack migration**
  because it manages non-fetched UI state (form draft, debounce timer).
  That is fine; the plan's grep was about *data-fetching* state.
- **Lint warning surfaces during your edit.** Fix it inline if cheap;
  leave it if it is preexisting and not on a line you touched.
- **A blocker file documents something already resolved.** Delete it.
  Note the deletion in Task 9.

For every adaptation, leave a paper trail in the commit body
(`Adaptation: <one line>`) so the next reviewer can follow your decision.

## When to actually stop

Halt only for these:

1. **`git status` shows source changes you did not make** in
   `backend/`, `frontend/`, `ops-dashboard/`, or `ios/` at session start.
   Someone else has uncommitted work; don't touch it.
2. **`npm install` itself fails** (network, lockfile corruption,
   peer-dep conflict you cannot resolve in 2 minutes). The workspace is
   broken; nothing else will work.
3. **A task's real goal cannot be met by any reasonable adaptation.**
   You tried the plan as written, you tried the obvious workaround, both
   fail for a reason that requires a human call (e.g. the API contract
   needs to change, a security advisory needs a custom patch, a refactor
   would touch out-of-scope code).
4. **You discover the work would require deleting or rewriting
   committed code that another task already landed.** That is a
   sequencing problem the human needs to untangle.
5. **A test that was passing at baseline starts failing because of your
   edit and you cannot find a fix in 15 minutes.** Revert your edit,
   record the BLOCKED note, move on.

For (3), (4), and (5), write a short `BLOCKED-T-xxx.md` at the repo root
explaining what you tried, then move to the next task. Do not block the
whole run.

For (1) and (2), stop the run entirely and report.

Everything else — adapt and keep going.

## Per-task workflow — apply for each task above

1. Read the plan section the task references (linked above).
2. Read the files the task names — full files, not skims.
3. Implement the fix. Match existing patterns (TanStack Query usage,
   test-file shape, file headers/comments).
4. Run the task's local Verification (npm test on the affected pattern,
   greps, line counts).
5. Run the full workspace test once at the end of the task — must pass.
6. `git add` only the files the task names; commit with the message
   format from the task.
7. Move on to the next task. Do not batch commits.

## Hard rules — never violate

- **Working dir is fixed.** Always
  `/Users/mac/Desktop/YeneDesk_clean_main`. Do not `cd` out of it.
- **Read-only on `IMPLEMENTATION_PLAN.md`.** Never edit. If the plan and
  reality disagree (a step references a file that does not exist), stop
  and report — do not improvise.
- **No AI overhaul work.** Do not create `backend/lib/ai/observer.js`,
  `backend/lib/ai/retry.js`, `backend/lib/ai/agent.js`,
  `backend/lib/ai/tools/registry.js`, or anything matching `T-A0xx`.
  That work belongs to a separate plan
  (`/Users/mac/Desktop/YeneDesk/AI_OVERHAUL_PLAN.md`) and must not
  contaminate this branch.
- **No T-803.** You almost certainly do not have Docker. Do not invent a
  workaround. Leave it BLOCKED.
- **No scope creep.** Eight tasks + one reconciliation commit. Anything
  else you notice (dead code, stale comments, unrelated bugs) is not
  yours to fix in this run. Note it in chat at the end if you must, but
  do not edit.
- **One task per commit.** Never batch. Never amend across tasks.
- **Never `--no-verify`.** If a hook fails, fix the issue.
- **Never `git reset --hard`** or force-push.
- **No new dependencies** beyond the two version bumps named in T-101 and
  T-1002.
- **Match existing style.** ESLint config exists; npm run lint must
  remain green. CommonJS in backend, ESM in frontend. JSX, not TSX.
- **No emojis in code or commit messages.**
- **No `BLOCKED-*.md` files unless you are explicitly told to keep one.**

## Blocker protocol

If a single task fails after a sincere fix attempt **and** the failure
fits "When to actually stop" criteria (3), (4), or (5):

1. `git checkout -- <files>` to revert your edits for that task.
2. Write `BLOCKED-T-xxx.md` at the repo root explaining what you tried,
   what broke, and what a human would need to do.
3. **Continue with the next task.** A single blocked task does not
   block the run.
4. In the final reconciliation, leave that task as BLOCKED in
   `PROGRESS.md`.

If `npm install` itself breaks (criterion 2), stop the whole run and
report — a broken workspace contaminates every task.

If a task succeeds but the plan's exact verification command fails
because the command is wrong (e.g. it references a renamed file), run
the corrected equivalent, document the adaptation in the commit body,
and proceed. Do not write a BLOCKED file for command drift.

## Stop condition

You are done when:

- Every remediation task (T-101, T-301, T-502, T-505, T-901, T-902,
  T-904, T-1002) has reached a terminal state: a commit, a "no-op DONE"
  recorded in Task 9, or a `BLOCKED-T-xxx.md` with a real reason.
- The reconciliation commit is in.
- Final verification block (Task 9) is green for everything except
  genuinely blocked items (T-803 if Docker is unavailable, plus any task
  you BLOCKED with documented justification).
- `git status --short` is clean.

A run with 7 of 8 tasks DONE and 1 task with a real BLOCKED reason is a
**successful** run, not a failed one. Land what you can.

Print to chat:

```
REMEDIATION GAP-CLOSE COMPLETE.
Commits landed: <n>
Tasks DONE: <n>  BLOCKED: <n> (<task ids + one-line reasons>)
Adaptations recorded: <n> (see commit bodies for details)
Backend tests: <n> passing
Frontend tests: <n> passing
Ops tests: <n> passing
npm audit (critical/high): <n>/<n>
Outstanding: <list, one line each>
```

Then stop. Do not open a PR. Do not start any AI overhaul work. Do not
touch anything outside the eight tasks.

Begin with the session-start ritual.
