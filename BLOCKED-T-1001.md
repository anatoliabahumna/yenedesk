# T-1001 — Lint in CI

Goal: All three workspaces have `npm run lint` and CI fails on lint errors.

What was tried:
- Confirmed `backend/package.json`, `frontend/package.json`, and `ops-dashboard/package.json` each define a `lint` script.
- Confirmed `.github/workflows/ci.yml` has a `lint` job that runs backend, frontend, and ops-dashboard lint commands.
- No task commit was created because the required verification needs a PR with a deliberate lint error.

Exact verification blocker:

```text
Verification requires: A PR with a deliberate lint error fails CI.
This environment/task instruction does not authorize creating and pushing an intentionally broken branch/PR.
```

Question: Should I create and push a temporary branch/PR with a deliberate lint error solely to verify T-1001, then clean it up after CI fails as expected?
