# v1 to v2 changelog

This records what changed between the v1 source map in [MINDMAP.md](MINDMAP.md)
and the v2 source map in [MINDMAP-2.0.md](MINDMAP-2.0.md).

Comparison anchors:

- v1 map describes `yenedesk-latest` at commit `21cd794`.
- Current workspace is `yenedesk-latest` at commit `7e8d3d5`.
- `git diff --name-status 21cd794..HEAD` shows 66 files changed.

## Summary

The product shape is still web + iOS + Telegram on one Express/SQLite backend,
with a separate ops-dashboard. The meaningful v2 changes are:

- iOS has been refactored into a more complete local companion with a new tab
  model, module visibility state, offline capture replay, richer refresh
  coordination, and expanded XCTest coverage.
- Backend now persists finance/fitness/meal module enabled flags and uses them
  to gate dashboard payloads.
- AI/Telegram capture handling now carries module-enablement metadata after
  confirmed finance, fitness, or meal captures.
- Component READMEs, handoff notes, and iOS planning/redesign docs now exist in
  the source tree, so v1's "no docs/plans" statement is no longer true.
- Several v1 counts and caveats needed correction: migrations are now 16, iOS
  tests are now 10 files, and iOS local-network/ATS behavior changed.

## Repository and docs

Added or restored documentation:

- [MINDMAP.md](MINDMAP.md) as the v1 baseline.
- [backend/README.md](backend/README.md).
- [frontend/README.md](frontend/README.md).
- [ios/README.md](ios/README.md).
- [ops-dashboard/README.md](ops-dashboard/README.md).
- [deploy/README.md](deploy/README.md).
- [HANDOFF.md](HANDOFF.md).
- [yenedesk-ios-plan.md](yenedesk-ios-plan.md).
- [yenedesk-ios-redesign.md](yenedesk-ios-redesign.md).

This means v1's "No docs/, plans/, reviews/" caveat no longer reflects the
current branch. Generated build artifacts are still not checked in.

## Backend changes

Module settings were added:

- New helper: [backend/lib/module-settings.js](backend/lib/module-settings.js).
- New migration: `id: 16`, `module_enabled_settings`
  ([backend/lib/migrations.js](backend/lib/migrations.js)).
- `schema.sql` now seeds:
  - `modules.finance.enabled`
  - `modules.fitness.enabled`
  - `modules.meal.enabled`
- `/api/settings` validates boolean-like values for those keys
  ([backend/routes/settings.js](backend/routes/settings.js)).

Dashboard behavior changed:

- `/api/dashboard/summary` now reads module flags and conditionally runs or
  omits finance, fitness, and meal aggregations
  ([backend/routes/dashboard.js](backend/routes/dashboard.js)).
- Disabled secondary modules no longer force zeroed dashboard artifacts in the
  same way v1 implied.

Capture and ingestion behavior changed:

- AI capture schemas explicitly cover note, journal, reminder, finance,
  fitness, and meal items ([backend/lib/ai/tools/capture.js](backend/lib/ai/tools/capture.js)).
- Tool payload normalization now supplies better fallback note titles and maps
  finance income/expense, workouts, and meals into draft actions
  ([backend/lib/ai/tool-payloads.js](backend/lib/ai/tool-payloads.js)).
- Confirmed ingestions can return `enabledModule`/`enabledModules` and enable
  the corresponding module flag in `app_settings`
  ([backend/lib/integrations/message-ingestions.js](backend/lib/integrations/message-ingestions.js)).

Backend tests changed:

- Current backend test count is 31 `.test.js` files under `backend/tests/`.
- Route, migration, settings-store, and AI workspace tests were extended around
  module settings and capture behavior.

## Frontend changes

The web app remains structurally close to v1:

- Routes are still Today, Tasks, Inbox, Notes, Finance, Fitness, Meals, Review,
  Settings, and Login ([frontend/src/lib/routes.js](frontend/src/lib/routes.js),
  [frontend/src/App.jsx](frontend/src/App.jsx)).
- Settings still groups Workspace, Core, Backups, and Integrations
  ([frontend/src/pages/Settings.jsx](frontend/src/pages/Settings.jsx)).
- Dashboard normalization tolerates missing gated module payloads
  ([frontend/src/hooks/useDashboardData.js](frontend/src/hooks/useDashboardData.js)).

Important v2 clarification:

- The web route table still exposes Finance, Fitness, and Meals regardless of
  backend module flags. iOS is the client that hides those secondary modules.
- Web still has no runtime backend URL setting and no `import.meta.env.*`
  frontend config.

Frontend test count is 29 test files under `frontend/src/`.

## iOS changes

iOS is the largest v1-to-v2 change.

Architecture changed:

- `MainTabView` now has five tabs: Today, Notes, Capture, Review, and More
  ([ios/YeneDeskNative/App/MainTabView.swift](ios/YeneDeskNative/App/MainTabView.swift)).
- New `MoreView` hosts Settings and optional secondary modules
  ([ios/YeneDeskNative/Features/More/MoreView.swift](ios/YeneDeskNative/Features/More/MoreView.swift)).
- New `ModulesState` reads/writes backend module flags and drives iOS visibility
  for Finance, Movement, and Meals
  ([ios/YeneDeskNative/App/ModulesState.swift](ios/YeneDeskNative/App/ModulesState.swift)).
- `DataChangeBus` now scopes dashboard/review refreshes by enabled modules
  ([ios/YeneDeskNative/App/DataChangeBus.swift](ios/YeneDeskNative/App/DataChangeBus.swift)).

Connection and local-development posture changed:

- Code default base URL is now `http://100.121.127.46:3010`, matching the
  local Tailscale handoff, instead of the v1 localhost assumption
  ([ios/YeneDeskNative/App/AppConfiguration.swift](ios/YeneDeskNative/App/AppConfiguration.swift)).
- `APIClient` still sends no auth header and disables cookies, but now sends
  `X-YeneDesk-Client: YeneDesk-Native-Local`
  ([ios/YeneDeskNative/Networking/APIClient.swift](ios/YeneDeskNative/Networking/APIClient.swift)).
- `Info.plist` now contains `NSLocalNetworkUsageDescription`,
  `NSAllowsArbitraryLoads=true`, and an exception domain for
  `anatolis-macbook-pro.tailb8b5c1.ts.net`
  ([ios/YeneDeskNative/Info.plist](ios/YeneDeskNative/Info.plist)).

Offline and refresh behavior changed:

- GET responses can fall back to SwiftData `CachedResponse` snapshots via
  `OfflineCache` ([ios/YeneDeskNative/Persistence/OfflineCache.swift](ios/YeneDeskNative/Persistence/OfflineCache.swift)).
- Offline captures are queued in `UserDefaults` as `offlineCaptureDrafts.v3`
  and replayed after successful online paths
  ([ios/YeneDeskNative/Features/Today/TodayViewModel.swift](ios/YeneDeskNative/Features/Today/TodayViewModel.swift)).
- `WorkspaceStore` refreshes readiness/health on launch and scene activation,
  and clears caches when the connection changes
  ([ios/YeneDeskNative/App/WorkspaceStore.swift](ios/YeneDeskNative/App/WorkspaceStore.swift)).

Tests and build metadata changed:

- iOS test count is now 10 XCTest files, not the smaller v1 set.
- Added coverage includes API client, dashboard compatibility, offline cache,
  redesign flow, refresh coordination, and review composer tests.
- Build settings now show marketing version `3.0`, project version `3`,
  Swift 6.0, iOS 17.0, Universal iPhone/iPad.

## Ops dashboard and deployment changes

Ops dashboard source shape is mostly the same as v1, but packaging and docs
changed:

- [ops-dashboard/package-lock.json](ops-dashboard/package-lock.json) is now
  checked in.
- [ops-dashboard/README.md](ops-dashboard/README.md) documents auth, owner
  state, mutation gates, deploy/GitHub integration, and known gaps.
- [Dockerfile.ops-dashboard](Dockerfile.ops-dashboard) uses
  `node:22-bookworm-slim` and a two-stage build.
- [Dockerfile.backend](Dockerfile.backend) uses `node:22-bookworm-slim` so
  sqlite-vec can load glibc-linked native extensions.
- [docker-compose.yml](docker-compose.yml) documents the current local profile:
  backend `3010`, frontend `8080`, ops-dashboard `3020`, persistent
  `yenedesk-data`, and an ops bind mount of the repo at `/workspace`.
- [HANDOFF.md](HANDOFF.md) records the verified local Docker/Tailscale setup,
  Telegram webhook path, and auth-bypass caveats.

## Corrections from v1

- Latest migration count is 16, not 15.
- iOS test count is 10 files, not four.
- iOS default backend URL is `http://100.121.127.46:3010`, not
  `http://localhost:3010`.
- Current `Info.plist` does not match the v1 `NSAllowsLocalNetworking=true`
  description; it uses `NSAllowsArbitraryLoads=true` and a Tailscale host
  exception.
- The current branch does contain READMEs and planning/handoff docs.
- The product still has no shared types package, OpenAPI spec, OAuth/SSO,
  browser E2E suite, iOS UI tests, or iOS CI build.
