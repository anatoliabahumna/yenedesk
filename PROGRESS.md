# YeneDesk Remediation — Progress

## Status legend
TODO        not started
IN_PROGRESS started but not yet verified
DONE        verification passed, commit landed
BLOCKED     failed twice; see BLOCKED-<id>.md
DEFERRED    intentionally not addressed; see §7 of IMPLEMENTATION_PLAN.md

## Last verification
Timestamp: 2026-05-15T16:14:26Z
Command:   grep -n "no longer mounts" ios/README.md; npm test; npm -w @yenedesk/backend run lint; npm -w @yenedesk/frontend run lint
Result:    PASS for T-905 verification, full regression, backend lint, and frontend lint; grep produced no hits
Tests:     backend 209/209, frontend 27/27, ops 16/16
Audit:     0 critical/high for T-101 audit scope; moderate advisories deferred to T-1002

## Tasks

### Milestone 0 — Verification harness
- [x] T-001 DONE (commit 1544748) Add backend ESLint config
- [x] T-002 DONE (commit 73f8d9c) Wire ESLint into CI
- [x] T-003 DONE (commit 1cd2c6c) Initialise PROGRESS.md and verification scripts

### Milestone 1 — Critical security
- [x] T-101 DONE (commit 2b7b5a4) Bump sanitize-html (I-01)
- [x] T-102 DONE (commit 2619ed5) Stop leaking actionConfirmation (I-02)
- [x] T-103 DONE (commit 9e99d88) Audit mutating ops-dashboard routes (I-03)
- [x] T-104 DONE (commit c4d6861) Document mutation policy (I-03)
- [x] T-105 DONE (commit 08f2f5f) CSV file_id UUID validation (I-06)
- [x] T-106 DONE (commit 9b611f0) CSV path containment guard (I-06)
- [x] T-107 DONE (commit 6883c66) Fix normalizeAmount parens (I-06)

### Milestone 2 — Backend correctness
- [x] T-201 DONE (commit 0362721) queryFinance soft-delete (I-05)
- [x] T-202 DONE (commit b38515f) Notes PATCH dynamic UPDATE (I-09)
- [x] T-203 DONE (commit 71f1960) Finance categories PATCH (I-09)
- [x] T-204 DONE (commit fb802f4) Finance transactions PATCH (I-09)
- [x] T-205 DONE (commit 85958a6) Meal recipes PATCH (I-09)
- [x] T-206 DONE (commit 5a17764) Meal plans PATCH (I-09)
- [x] T-207 DONE (commit 790c578) Task reorder safety (I-11)
- [x] T-208 DONE (commit 51c6a13) Task parent cycle check (I-12)
- [x] T-209 DONE (commit 385399b) Scheduler per-row counter (I-13)
- [x] T-210 DONE (commit 63447c6) Settings null preservation (I-15)

### Milestone 3 — Timezone
- [x] T-301 DONE (commit feb674f) getUserTimezone helper (I-14)
- [x] T-302 DONE (commit 569c34e) query-executor uses user TZ (I-14)
- [x] T-303 DONE (commit 5f29fea) Dashboard uses user TZ (I-14)
- [x] T-304 DONE (commit dbc3625) Frontend drops local dates (I-14)

### Milestone 4 — Dashboard summary
- [x] T-401 DONE (commit 091bd97) Extend summary with daily series (I-10)
- [x] T-402 DONE (commit cdc9100) iOS summary compatibility (I-10)
- [x] T-403 DONE (commit 064cd21) useDashboardData → query+summary (I-10)

### Milestone 5 — TanStack Query rollout
- [x] T-501 DONE (commit 50aa21d) useFinanceData (I-24)
- [ ] T-502  BLOCKED  useMealsData (I-24) — see BLOCKED-T-502.md
- [x] T-503 DONE (commit b893519) useReviewData (I-24)
- [x] T-504 DONE (commit b37e897) useInboxData (I-24)
- [ ] T-505  TODO  Audit remaining ad-hoc fetches (I-24)

### Milestone 6 — Auth + CSRF
- [x] T-601 DONE (commit e9f0440) PBKDF2 admin password (I-21)
- [x] T-602 DONE (commit 11dad93) CSRF token issuance (I-22)
- [x] T-603 DONE (commit 3f136c3) CSRF header required (I-22)

### Milestone 7 — Infrastructure
- [x] T-701 DONE (commit de115ed) fetchWithTimeout helper (I-18)
- [x] T-702 DONE (commit a7fc997) Backup scheduler (I-16)
- [x] T-703 DONE (commit a7f24ff) Multi tool-call parser (I-17)
- [x] T-704 DONE (commit b9b776d) Rename fireworks.js → ai-workspace.js (I-26)

### Milestone 8 — Cleanup
- [x] T-801 DONE (commit 768d7b5) Delete shared/schemas (I-07, I-19)
- [x] T-802 DONE (commit 596ba51) Delete ios/Packages/YeneDeskKit (I-20)
- [ ] T-803  BLOCKED  Root-context Dockerfiles (I-04) — see BLOCKED-T-803.md

### Milestone 9 — UX & docs
- [ ] T-901  TODO  Notes FTS (I-27)
- [ ] T-902  TODO  Split Settings.jsx (I-23)
- [x] T-903 DONE (commit 59db1c3) Split Home.jsx (I-23)
- [ ] T-904  TODO  Page-level tests (I-29)
- [x] T-905 DONE (commit a55d255) Sanitize sync + iOS README (I-25, I-08)

### Milestone 10 — CI
- [ ] T-1001 BLOCKED  Lint in CI (I-28) — see BLOCKED-T-1001.md
- [x] T-1002 DONE (commit 96f8ab9) Bump express-rate-limit (I-29)

## Deviations from plan
- T-701 verification grep required `-R` on this environment because plain `grep -n` rejects directory operands.
- T-702 requires new `backend/lib/backup.js` per the task steps, although the task file list omits it.
- T-801 requires updating root `package-lock.json` because the task explicitly runs `npm install`, although the task file list omits it.
- T-801 literal all-repo grep still matches immutable plan/review documentation, so verification used source/manifests excluding plan/review docs.
- T-1002: `npm install` updates the root `package-lock.json`, although the task file list only names package manifests.
- T-001: root package-lock.json must be updated even though the task file list omits it, because adding backend devDependencies otherwise leaves npm ci/package-lock out of sync.
- T-101: plan requested sanitize-html ^2.18.0, but npm registry has no 2.18.0 release; used ^2.17.4, the current published patched version.
- T-102: verification requires a new ops-dashboard regression test, so ops-dashboard/tests/regressions.test.js is touched even though the task file list only names server/app.js.
- T-103: existing ops-dashboard server tests needed expectation/body updates for newly guarded mutating routes, so ops-dashboard/tests/server.test.js is touched even though the task file list omits it.
- T-104: the task requires the T-103 regression test to consume READ_ONLY_OR_AUTH_ROUTES, so ops-dashboard/tests/regressions.test.js is touched even though the task file list omits it.
- T-105: verification requires a backend route regression test, so backend/tests/routes.test.js is touched even though the task file list only names the validator.
- T-106: verification requires a backend route/unit regression test, so backend/tests/routes.test.js is touched even though the task file list only names the route.
- T-301: verification requires a dates unit test, so backend/tests/dates.test.js is touched even though the task file list omits it.
- T-303: verification requires a dashboard route test, so backend/tests/routes.test.js is touched even though the task file list only names backend/routes/dashboard.js.
