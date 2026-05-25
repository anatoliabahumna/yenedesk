# Merged iOS Performance & Reliability Plan

## Summary

Goal: make YeneDeskNative reliable first, then faster, without changing backend contracts prematurely or doing repeated simulator/device validation.

Ship in this order:
1. **P0 Reliability:** fix broken dashboard/review data contracts, stop refresh storms, add test seams and cancellation safety.
2. **P1 Performance:** parallelize independent loads, reduce main-actor work, improve cache-first UX, optimize notes search.
3. **P2 Hardening:** add observability, cache eviction, ATS cleanup, and optional deeper SwiftData cache refactor.

Do not run repeated simulator/device validation. Do not resign or reinstall on a physical phone until the final validation pass.

## Key Changes

### P0: Contract Compatibility And Refresh Correctness

- Replace iOS Review’s missing `/api/dashboard/review` dependency with iOS-side composition from existing backend endpoints:
  - `/api/tasks?completed=false&limit=100`
  - `/api/tasks?completed=true&limit=100`
  - `/api/notes`
  - `/api/finance/transactions`
  - `/api/fitness/workouts`
  - `/api/meal/plans`
  - `/api/inbox`
- Add a `ReviewComposer` utility using the existing web behavior as the source of intent: current local week, carryover tasks, completed tasks, recent notes, weekly spend, workout minutes, meals planned, inbox pending, highlights/gaps derived conservatively.
- Update Today dashboard decoding to normalize the actual `/api/dashboard/summary` response shape:
  - `weather` + `quote` -> `DashboardContext`
  - `focusTasks` -> `PrioritySections.now`
  - `openInbox` -> `InboxResponse.pending`
  - `recentNotes` -> existing recent notes
  - `dailySpend`, `dailyMealCount`, `weekly`, `insights` -> `DashboardSignals`
- Keep backend routes unchanged for P0. Do not add `/api/dashboard/review` unless later web/backend product work explicitly wants it.
- Add API testability with injected `URLSessionProtocol` or `URLSession` plus protocol classes, preserving current call sites.
- Add a minimal `APIClientProtocol` only if needed for view-model tests; keep it narrow to existing methods.
- Fix refresh storms:
  - Expand `DataChange` to domain cases: `.tasks`, `.notes`, `.inbox`, `.finance`, `.fitness`, `.meals`, `.settings`, `.workspace`.
  - Mutation methods publish the specific domain and do not immediately call `refresh()` when visible subscribers already refresh that domain.
  - Views replace `.onChange { Task { ... } }` bus handling with lifecycle-managed `.task(id:)` or a retained task handle.
  - Avoid duplicate initial loads by ensuring each view has only one initial refresh path.
- Add stale-response protection:
  - Each view model increments a refresh generation before starting network work.
  - Only the latest non-canceled generation may update published UI state.
  - `CancellationError` and `URLError.cancelled` must not show user-facing error banners and must not trigger cache fallback messaging.

### P1: Performance Improvements

- Parallelize independent GETs:
  - `TasksViewModel.refresh`: open/completed tasks with `async let`.
  - `DeskView.refreshAll`: tasks/inbox/notes concurrently.
  - `FinanceViewModel.refresh`: categories/transactions concurrently.
  - `MealsViewModel.refresh`: recipes/plans concurrently.
  - `ReviewViewModel.refresh`: all review source endpoints concurrently.
- Move JSON decoding off the main actor where payloads are non-trivial:
  - Decode only after successful HTTP status.
  - Store offline cache only after decoding succeeds.
  - Use a fresh decoder inside background work to avoid Swift 6 sendability issues.
- Keep `APIClient` itself `@MainActor` for now because it publishes metadata and owns UI-observed state.
- Improve app-level offline cache behavior:
  - First paint may use a cached snapshot for safe GET-backed screens.
  - Then refresh live and update sync metadata.
  - Do not enable URLSession HTTP caching for dashboard endpoints while backend sends `Cache-Control: no-store`.
- Optimize notes:
  - Precompute plain-text note content in `NotesViewModel`.
  - Debounce search text updates around 250 ms.
  - Reuse precomputed note preview text in rows and filtering.
- Add GET-only retry:
  - One retry for transport failures and 502/503/504.
  - No automatic retry for POST/PUT/PATCH/DELETE.

### P2: Hardening And Cleanup

- Add low-noise `Logger` instrumentation for request start/end, status, duration, cache hit/fallback, cancellation, retry, and decode failure.
- Add TTL/LRU eviction to `OfflineCache`.
- Consider a proper SwiftData isolated cache actor only after P0/P1 tests pass; do not move the existing main `ModelContext` across actors.
- Align local backend configuration docs and defaults.
- Tighten ATS after confirming intended local-network behavior: remove `NSAllowsArbitraryLoads` and keep explicit local/Tailscale exceptions as needed.
- Defer URLSession HTTP cache work until backend cache headers are intentionally changed.

## Public Interfaces And Types

- `DataChange` becomes:
  ```swift
  enum DataChange: Equatable {
      case tasks
      case notes
      case inbox
      case finance
      case fitness
      case meals
      case settings
      case workspace
  }
  ```
- Add a dashboard normalization/composition utility for the current backend summary shape.
- Add `ReviewComposer` for composing Review state from existing endpoint DTOs.
- Add testable API seams without changing production call sites:
  - injectable URL loading for `APIClient`
  - optional narrow `APIClientProtocol` for view-model tests
- Keep existing DTO names where practical. Avoid backend schema churn in this phase.

## Test Plan

- `DashboardCompatibilityTests`
  - Decode real `/api/dashboard/summary` fixture.
  - Assert Today has weather/quote, focus tasks, inbox pending, recent notes, and signals populated.
- `ReviewComposerTests`
  - Compose review from task/note/finance/fitness/meal/inbox fixtures.
  - Assert weekly metrics, carryover tasks, completed tasks, and pending inbox counts.
- `APIClientTests`
  - URL construction with base URL query preservation.
  - 2xx decode.
  - non-2xx error.
  - transport fallback to offline cache.
  - decode failure does not poison cache.
  - cancellation does not show fallback/error metadata.
  - GET retry once; PUT/POST/PATCH/DELETE do not retry.
- `RefreshCoordinationTests`
  - Mutation publishes exactly one domain event.
  - Same-domain subscribers refresh once.
  - Unrelated VMs ignore scoped events.
  - Slower stale refresh cannot overwrite newer state.
- `OfflineCacheTests`
  - store/read/replace behavior.
  - failed save is logged or surfaced in tests.
  - future TTL/LRU behavior when P2 lands.
- Validation order:
  1. Static review of changed files.
  2. Targeted XCTest only.
  3. Targeted iOS build with a full Xcode developer directory.
  4. One limited simulator run only if headless tests cannot cover lifecycle/search behavior.
  5. Full build.
  6. One final physical-device install/signing validation.

## Assumptions

- P0 is iOS-only unless a test proves backend behavior is impossible to consume safely.
- Existing app features must remain available: Today, Desk, Capture, Track, Review, Settings, offline capture drafts, and offline cached snapshots.
- Backend auth remains a local-development/deployment contract for now; mobile production auth is out of scope unless separately requested.
- Docker/backend startup issues are not treated as iOS app-code problems unless static route/schema inspection proves an app/backend contract mismatch.
- URLSession HTTP caching is deferred because current dashboard responses explicitly use `no-store`.
