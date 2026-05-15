# YeneDesk Clean Working Repo Plan

## Summary
Create one fresh repo at `/Users/mac/Desktop/YeneDesk` with clean active names, no nested legacy folders, no generated artifacts, and no backup material inside the working repo.

Final active layout:

```text
YeneDesk/
  package.json
  package-lock.json
  frontend/
  backend/
  ios/
    YeneDeskNative.xcodeproj
    YeneDeskNative/
    Packages/YeneDeskKit/
  deploy/digitalocean/
  docs/
  scripts/
  .github/workflows/
```

Keep the just-in-case backup outside the repo:

```text
/Users/mac/Desktop/YeneDesk_Backups/YeneDesk_Final_FE_BE
```

Archive or delete the rest only after verification.

## Key Changes
- Initialize a fresh root git repo; do not carry forward nested `.git`, runtime DB files, `node_modules`, `dist`, `build`, `DerivedData`, `.derivedData`, `.DS_Store`, or local env files.
- Promote `web/YeneDesk_Clean_Source/frontend` to `frontend/`.
- Promote `ClaudeCode/YeneDesk_Backend` to `backend/`, excluding `.git` and SQLite/runtime files.
- Remove the duplicate backend currently embedded in `web/YeneDesk_Clean_Source/backend`.
- Keep `deploy/digitalocean` and `.github/workflows` at root because current deploy scripts expect `frontend/`, `backend/`, and `deploy/`.
- Use npm workspaces for `frontend` and `backend`, with one root lockfile and root scripts:
  - `dev:web`
  - `dev:backend`
  - `test`
  - `build`
  - `ci`

## Backend/Web Integration
- Fix canonical backend before calling it stable:
  - Change `/api/ready` from the stale `fireworks` readiness check to provider-neutral `ai`.
  - Standardize env docs/tests on `AI_PROVIDER`, `AI_MODEL`, `AI_BASE_URL`, and provider keys such as `FIREWORKS_API_KEY`.
  - Filter soft-deleted records from AI query paths in `lib/integrations/query-executor.js`.
- Update frontend Settings:
  - Replace `/api/integrations/config` reads with `/api/integrations/status`.
  - Remove UI calls to integration config writes and Telegram webhook set/delete endpoints.
  - Rename “Fireworks AI” UI to provider-neutral “AI”.
  - Use backend `GET /api/dashboard/weather-search?q=...` instead of browser-side Open-Meteo fetch.
- Keep frontend API calls relative to `/api`; Vite dev proxy continues to target local backend.

## iOS Modularization
- Move selected `YeneDesk_Pro` into `ios/`.
- Add local Swift package `ios/Packages/YeneDeskKit`:
  - `YeneDeskDomain`: models, DTOs, decoding helpers.
  - `YeneDeskAPI`: transport, endpoint definitions, feature API protocols.
  - `YeneDeskPersistence`: cache, preferences, offline drafts.
  - `YeneDeskApplication`: feature services, data-change bus, view-model orchestration.
- Keep the app target thin:
  - `App/`
  - `Features/Today`
  - `Features/Desk`
  - `Features/Track`
  - `Features/Review`
  - `Features/Settings`
  - `Features/Setup`
  - `SharedUI/`
  - `Resources/`
- Replace raw endpoint strings in view models with typed API services.
- Replace global `NotificationCenter.yeneDeskDataDidChange` with a typed `DataChangeBus`.
- Split large SwiftUI views into dedicated section/editor subviews.

## Test Plan
- Backend: `npm -w @yenedesk/backend test`.
- Frontend: `npm -w @yenedesk/frontend test` and `npm -w @yenedesk/frontend run build`.
- Root: `npm run ci`.
- iOS:
  - Build app scheme with Xcode.
  - Run package tests for domain/API/persistence/application modules.
  - Run app wiring tests after package dependency updates.
- Deployment dry run:
  - Confirm CI release bundle includes `backend/package-lock.json`, `frontend/dist`, and `deploy/digitalocean/verify.sh`.
  - Run DB migration checks against a copied SQLite DB, never the live DB.

## Assumptions
- Final active repo is `/Users/mac/Desktop/YeneDesk`.
- Backup stays outside the repo at `/Users/mac/Desktop/YeneDesk_Backups/YeneDesk_Final_FE_BE`.
- Fresh git history is preferred over preserving the selected backend’s nested history.
- First pass favors correctness and working integration over deep feature rewrites.
- Official references used: [npm workspaces](https://docs.npmjs.com/cli/v10/using-npm/workspaces/), [Vite server proxy](https://vite.dev/config/server-options), [Vite env rules](https://vite.dev/guide/env-and-mode), and [Apple local Swift packages](https://developer.apple.com/documentation/xcode/organizing-your-code-with-local-packages).
