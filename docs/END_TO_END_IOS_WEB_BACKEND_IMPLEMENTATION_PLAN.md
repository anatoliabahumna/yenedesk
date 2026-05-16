# YeneDesk End-to-End Implementation Plan

## Scope

This plan makes the iOS app, web app, and backend work end to end around the same product contracts and user flows.

Authentication is intentionally out of scope for this pass. Do not add native auth, device pairing, Keychain token storage, bearer-token flows, login screens, or auth migrations. Keep existing web/backend auth behavior intact. For iOS validation, assume the local backend is running in the current development posture where native calls are allowed.

## Exploration Status

The follow-up exploration was completed with four read-only agents:

- iOS explorer: completed; inspected SwiftUI app, backend routes, web hooks/pages, and verified `swiftc -parse` over iOS sources passed.
- Web explorer: completed; inspected React routes, command palette, API helpers, dashboard/review hooks, accessibility gaps, and iOS/backend touchpoints.
- Backend explorer: completed; inspected routes, validators, command parser/executor, ingestion schema, dashboard contracts, notes/tasks/finance support, and verification needs.
- Cross-platform contract explorer: completed; mapped capability parity, data ownership, offline/sync behavior, route/deeplink gaps, and release gates.

The shared conclusion is that the main blocker is contract drift, not visual polish. iOS expects dashboard and review contracts the backend does not currently provide, while the web app still normalizes or composes several flows client-side.

## Guiding Goals

1. Make backend contracts canonical for dashboard, review, command/capture, inbox draft actions, and route descriptors.
2. Keep existing web behavior working while adding iOS-compatible response fields.
3. Make iOS stale/cache state explicit everywhere cached data can appear.
4. Remove refresh races and duplicate request patterns in iOS.
5. Make inbox/capture review non-lossy across backend, web, and iOS.
6. Bring high-impact feature parity to iOS without chasing every web-only edge case first.
7. Improve accessibility and visual restraint after the data contracts are correct.
8. Verify every phase with tests or concrete manual QA before moving on.

## Non-Goals

- No native auth.
- No production mobile auth release.
- No redesign-first pass before contract correctness.
- No broad rewrite of the monorepo.
- No removal of existing web fields unless all consumers are migrated and tested.
- No speculative features that are not already supported by backend or visible product workflows.

## Current High-Risk Gaps

| Area | Problem | Primary Evidence |
| --- | --- | --- |
| Dashboard | iOS expects `meta`, `context`, `priority`, `inbox`, `signals`, `attention`, `nextActions`, `recentChanges`; backend returns older web-shaped fields. | `backend/routes/dashboard.js`, `ios/YeneDeskNative/Models/Models.swift`, `frontend/src/hooks/useDashboardData.js` |
| Review | iOS calls `/api/dashboard/review`; backend does not expose it. Web composes review client-side. | `ios/YeneDeskNative/Networking/APIClient.swift`, `ios/YeneDeskNative/Features/Review/ReviewViewModel.swift`, `frontend/src/hooks/useReviewData.js` |
| Cache/stale state | Some iOS screens use metadata-aware loading; Track/Settings still use plain `api.get`, so cached data can look live. | `ios/YeneDeskNative/Features/Track/LogsViewModels.swift`, `ios/YeneDeskNative/Networking/APIClient.swift` |
| Refresh orchestration | `.task`, `.refreshable`, mutation refreshes, and `DataChangeBus` can stack and race. | `ios/YeneDeskNative/Features/Today/TodayView.swift`, `ios/YeneDeskNative/App/DataChangeBus.swift` |
| Ingestion actions | Backend/web action schema is richer than iOS `DraftAction`; unknown/edit/delete/budget-style actions can become lossy. | `backend/validators/inbox.js`, `backend/lib/integrations/message-ingestions.js`, `ios/YeneDeskNative/Models/Models.swift` |
| Offline clearing | iOS “Clear Offline Cache” also clears queued user-created captures. | `ios/YeneDeskNative/Features/Settings/SettingsView.swift`, `ios/YeneDeskNative/App/WorkspaceStore.swift` |
| Numeric forms | Invalid numbers can silently coerce to `0`. | `ios/YeneDeskNative/Features/Track/LogsView.swift` |
| Routing | iOS opens only broad tabs, losing submodule intent. | `ios/YeneDeskNative/App/MainTabView.swift` |
| Accessibility | Interactive rows often combine children or use gestures where semantic controls are needed. | `ios/YeneDeskNative/Features/Today/TodayView.swift`, `ios/YeneDeskNative/Features/Desk/InboxView.swift`, `ios/YeneDeskNative/Features/Track/LogsView.swift` |
| Visual system | iOS broadly uses glass/cards/gradients; operational screens should be flatter and more native. | `ios/YeneDeskNative/SharedUI/Components.swift` |

## Phase 1: Canonical Contracts And Fixtures

### Goal

Create shared response contracts before changing clients. Backend remains the source of truth.

### Backend Tasks

- Add contract fixtures under a clear location such as `backend/tests/fixtures/contracts/`.
- Add fixtures for:
  - `dashboard-summary.json`
  - `dashboard-review.json`
  - `command-preview.json`
  - `command-execute.json`
  - `inbox-draft-actions.json`
  - `inbox-confirm.json`
  - `weather-search.json`
  - `route-descriptors.json`
- Add a small response metadata helper, for example `backend/lib/api-metadata.js`.
- Define metadata fields:
  - `schemaVersion`
  - `generatedAt`
  - `staleAfter`
  - `timezone`
  - `lastUpdatedAt`
  - `cacheable`
  - `source`
- Keep existing raw-array endpoints compatible. Use additive metadata headers or optional envelopes only where needed.

### iOS Tasks

- Add Swift fixture decode tests for dashboard summary, dashboard review, inbox draft actions, and command responses.
- Keep models tolerant of additive backend fields.
- Avoid defaulting missing required dashboard/review sections to empty without a test that proves the backend provides them.

### Web Tasks

- Extend the existing normalization tests at `frontend/src/hooks/useDashboardData.test.js` and `frontend/src/hooks/useReviewData.test.jsx` so additive backend fields do not break current consumers.
- Keep `frontend/src/lib/api.js` as the transport layer.

### Verifiable Outcomes

- Backend contract tests prove fixture shapes.
- iOS tests decode real backend fixture JSON.
- Web tests still pass against additive dashboard/review fields.
- No dashboard/review implementation proceeds without fixtures.

## Phase 2: Dashboard Summary And Review Backend Bridge

### Goal

Make Today and Review work from one server-owned contract on web and iOS.

### Backend Tasks

- Extract dashboard aggregation from `backend/routes/dashboard.js` into a service module if route size becomes hard to manage.
- Extend `GET /api/dashboard/summary` additively:
  - Preserve current web fields: `weather`, `focusTasks`, `modules`, `openInbox`, `insights`, `recentActivity`, `weekly`, `recentNotes`, and related fields.
  - Add iOS-compatible fields: `meta`, `context`, `priority`, `inbox`, `signals`, `attention`, `nextActions`, `recentChanges`. iOS also expects `recentNotes`; reuse the existing web field rather than duplicating it.
- Add `GET /api/dashboard/review`.
- Build review from the exact endpoints web currently composes in `frontend/src/hooks/useReviewData.js`:
  - `/api/tasks` (open and completed)
  - `/api/notes`
  - `/api/finance/transactions`
  - `/api/fitness/workouts`
  - `/api/meal/plans`
  - `/api/dashboard/open-loops`
  - weather/context from the summary aggregator where useful
- Include metadata on both summary and review.

### Web Tasks

- Prefer the backend review endpoint in `frontend/src/hooks/useReviewData.js`.
- Keep existing review UI behavior stable.
- Keep `frontend/src/hooks/useDashboardData.js` compatible with current web fields while optionally recognizing canonical fields.

### iOS Tasks

- Update `DashboardSummaryResponse` only if the canonical backend shape differs from current iOS expectations.
- Update `ReviewViewModel` and review models to match the new backend review fixture.

### Verifiable Outcomes

- `GET /api/dashboard/summary` returns both web-compatible and iOS-compatible data.
- `GET /api/dashboard/review` exists and returns populated data.
- iOS Today does not silently render empty dashboard sections when backend data exists.
- iOS Review does not 404.
- Web Today and Review keep passing tests.

## Phase 3: iOS Cache Metadata And Refresh Correctness

### Goal

Cached iOS data must always be labeled, and older refreshes must not overwrite newer state.

### iOS Tasks

- Extend cached response persistence:
  - endpoint key
  - payload
  - cachedAt
  - schemaVersion
  - generatedAt
  - staleAfter
  - source
  - last status/message
- Use endpoint cache policies:
  - dashboard summary: cacheable
  - review: cacheable
  - lists: cacheable
  - settings/integration status: cacheable only when UI labels stale state clearly
  - mutation responses: not cacheable
- Convert Track and Settings loading to metadata-aware APIs:
  - `FinanceViewModel.refresh`
  - `FitnessViewModel.refresh`
  - `MealsViewModel.refresh`
  - `SettingsViewModel.refresh`
- Migrate remaining call sites to the existing `APIClient.getWithMetadata` (already returns typed `APIResult<T>`) and stop reading the global `APIClient.lastMetadata` published property as the source of view truth.
- Add request generation IDs or cancellation in each view model.
- Debounce or source-scope `DataChangeBus`.
- For multi-endpoint refreshes, use `async let` or task groups where results are independent, and only commit the latest generation.

### Backend Tasks

- Ensure cacheable endpoints expose metadata consistently.
- Ensure server errors do not get mislabeled as live data.

### Verifiable Outcomes

- Killing the backend after caching Track data shows stale/cached UI explicitly.
- A mutation no longer causes redundant refresh storms.
- Slow older responses cannot overwrite newer state.
- iOS tests cover cache fallback and refresh race ordering.

## Phase 4: Non-Lossy Inbox And Command/Capture Schema

### Goal

Inbox review and command/capture actions must round-trip safely across backend, web, and iOS.

### Backend Tasks

- Extract or centralize a canonical draft-action schema used by:
  - inbox validator
  - AI capture normalization
  - ingestion apply
  - command previews where applicable
- Add schema versioning for draft actions.
- Add tests for:
  - note with tags
  - journal
  - task with recurrence
  - task with subtasks
  - reminder
  - workout
  - expense/income
  - budget
  - meal
  - edit action
  - delete action
  - unknown/future action preservation where applicable
- Update AI capture tool documentation/schema so it matches accepted payloads.
- Keep backend command preview/execute as the source of truth for command flows. Actual paths are `POST /api/commands/preview` and `POST /api/commands/execute` (plural), with request body `{ text, confirmed }`.
- Lock the `/api/commands/execute` request and response shape before any iOS UI commits to it; extend the existing `backend/tests/commands.test.js` to cover preview/execute response contracts rather than starting from zero.
- Do not add auth work.

### Web Tasks

- Keep command palette using backend preview/execute.
- Add accessible labels to Inbox draft editors instead of relying only on placeholders.
- Fix any draft editor conversion that turns blank invalid numeric values into `0`.

### iOS Tasks

- Replace lossy `DraftAction.unknown(kind:summary:)` behavior with raw-preserving storage.
- Add typed editors progressively for the full backend union.
- Ensure editing an unknown/future action preserves the original JSON if the user does not modify unsupported fields.
- Add iOS endpoints/models for command preview/execute (`/api/commands/preview`, `/api/commands/execute`) only if the iOS UI will expose command entry in this pass.

### Verifiable Outcomes

- Budget, recurring task, tagged note, edit-task, and delete actions survive iOS round-trip.
- Confirming an ingestion applies the same result from web and iOS.
- Unknown action fields are preserved or clearly marked unsupported without corrupting data.

## Phase 5: Route And Submodule Parity

### Goal

User intent should map to the correct module on both clients.

### Backend Tasks

- Formalize the existing `route` field on command execute responses (`backend/routes/commands.js`, `backend/lib/commands/executor.js`) into a platform-neutral route descriptor, and add the same shape to dashboard `nextActions`:
  - `module`
  - `submodule`
  - `action`
  - `id`
  - optional `webPath`
- Preserve existing web route/path fields where already consumed.

### Web Tasks

- Map route descriptors to current routes in `frontend/src/lib/routes.js`.
- Confirm command results and dashboard rows navigate to the expected pages.

### iOS Tasks

- Add an app route enum, for example:
  - `today`
  - `desk(.tasks)`
  - `desk(.inbox)`
  - `desk(.notes)`
  - `track(.finance)`
  - `track(.fitness)`
  - `track(.meals)`
  - `review`
  - `capture`
  - `settings`
- Bind Desk mode and Track mode to parent route state.
- Update `openModule` so module IDs open the correct subview.

### Verifiable Outcomes

- Tapping Today finance opens Track > Finance.
- Tapping movement opens Track > Fitness.
- Tapping meals opens Track > Meals.
- Tapping inbox/tasks/notes opens the correct Desk segment.
- Command route descriptors navigate correctly on web and iOS.

## Phase 6: Feature Parity Slices

### Goal

Close the highest-value backend-supported feature gaps without trying to reach perfect parity in one pass.

### Slice 6.1: Notes

- Use backend note search/tags instead of only local filtering where appropriate.
- Surface tags in iOS note list/detail/editor.
- Add revisions view or a clear unsupported state.

Done when:

- Web-created tagged notes are visible with tags in iOS.
- iOS can search notes without dropping valid server-side results.
- Backend note search/tags/revisions tests still pass.

### Slice 6.2: Tasks

- Add iOS support for recurrence display/editing.
- Add subtasks display/editing.
- Add snooze if needed for Today/Desk parity.
- Add task tags only if backend schema is added in this pass; otherwise defer tags explicitly.

Done when:

- Web-created recurring/subtask tasks are visible and editable in iOS.
- iOS task edits do not drop recurrence/subtasks.

### Slice 6.3: Finance

- Add iOS budgets.
- Add iOS recurring transactions.
- Add quick-add preview/confirm if it is stable enough.
- Validate recurring rules with existing backend recurrence logic.

Done when:

- Web-created budgets/recurring items are visible in iOS.
- iOS budget edits reflect in web Finance.
- Quick-add does not create records without confirmation where ambiguity exists.

### Slice 6.4: Weather

- Build the iOS Settings weather-search UI; the endpoint binding already exists at `ios/YeneDeskNative/Networking/APIEndpoints.swift` (`weatherSearch(_:)`), only the UI is missing.
- Validate coordinates and timezone before save.

Done when:

- Settings can search and save a weather location without manual latitude/longitude entry.

## Phase 7: iOS UX Correctness

### Goal

Prevent accidental data loss and invalid records.

### Tasks

- Split “Clear Offline Cache” from “Clear Queued Captures.”
- Show queued capture count before clearing.
- Require confirmation for clearing queued captures.
- Audit every caller of `WorkspaceStore.clearOfflineCache()` — including the implicit call from `applyWorkspaceUpdate` on backend URL switch — so workspace changes do not silently destroy queued captures.
- Scope offline cache/drafts to backend identity or base URL.
- Replace `Double(...) ?? 0` and `Int(...) ?? 0` in forms with:
  - typed field state
  - validation errors
  - disabled Save until valid
  - locale-aware parsing where appropriate
- Add latitude/longitude range checks.
- Ensure destructive actions use confirmation where loss is meaningful.

### Verifiable Outcomes

- Invalid `abc`, blank, `12,50`, negative, and oversized values are handled intentionally.
- Offline captures cannot be deleted by a generic cache clear button.
- Changing backend URL does not silently destroy queued user-created captures without confirmation.

## Phase 8: Accessibility And Native Interaction

### Goal

Make core iOS and web flows keyboard/VoiceOver friendly.

### iOS Tasks

- Replace `onTapGesture` rows with semantic `Button` or `NavigationLink`.
- Avoid `.accessibilityElement(children: .combine)` on rows that contain multiple independent actions.
- Move secondary row actions to `accessibilityAction` where appropriate.
- Confirm 44x44 pt default touch targets for core controls.
- Test Dynamic Type layouts for Today, Desk, Track, Review, and Settings.

### Web Tasks

- Add dialog semantics and focus handling for the mobile sidebar.
- Fix `SegmentedControl`: implement arrow-key tab behavior or use button-group semantics instead of tab roles.
- Add explicit labels to placeholder-heavy Inbox draft fields.
- Audit nested interactive rows.

### Verifiable Outcomes

- VoiceOver can reach task, note, ingestion, and log actions independently.
- Keyboard navigation works in web sidebar, segmented controls, dialogs, and command palette.
- No important workflow depends only on gestures.

## Phase 9: Visual Restraint Pass

### Goal

Make iOS feel like a native productivity client aligned with the web Paper + Graphite direction.

### Tasks

- Reduce broad glass/card/gradient usage in operational iOS screens.
- Keep glass/depth for high-value status or command moments only.
- Prefer native grouped lists, flat section bands, table rows, and restrained module accents.
- Keep saffron/action color semantic.
- Check light, dark, large text, and mobile/small device screenshots.

### Verifiable Outcomes

- Today, Desk, Track, Review, and Settings feel calmer and more operational.
- Core lists scan quickly without nested cards.
- Contrast remains acceptable in light/dark modes.

## Phase Sequencing Notes

- Phase 3 (iOS cache correctness) depends on the metadata helper from Phase 1 — do not start Phase 3 view-model migrations until the Phase 1 metadata fields ship.
- Phase 4 raw-preserving draft-action storage should carry the `schemaVersion` introduced in Phase 1; treat them as the same release.
- Phase 5 route descriptors should ship in the same backend release as the Phase 2 review endpoint, since both reshape dashboard/command response payloads and clients should adopt them together.
- Phase 6.4 weather UI depends on the Phase 1 metadata helper if the Settings screen should show stale/cached state for the saved location.

## Phase 10: Verification And Release Gate

### Required Commands

Run when safe in the environment:

```bash
npm -w @yenedesk/backend test
npm -w @yenedesk/frontend test
npm -w @yenedesk/frontend run build
swiftc -parse $(find ios/YeneDeskNative ios/YeneDeskNativeTests -name '*.swift' -print)
```

Run in a full Xcode environment:

```bash
xcodebuild -project ios/YeneDeskNative.xcodeproj -scheme YeneDeskNative -destination 'platform=iOS Simulator,name=iPhone 16' test
```

### Manual End-to-End Smoke

Use seeded backend data and validate:

- Web Today loads populated dashboard.
- iOS Today loads the same dashboard concepts.
- Web Review and iOS Review use the same backend review contract.
- Create note/task/finance/workout/meal in web, verify iOS.
- Create note/task/finance/workout/meal in iOS, verify web.
- Edit inbox draft actions in web and iOS without dropping fields.
- Confirm/reject inbox captures.
- Test offline cached Track state.
- Test queued capture retry.
- Test submodule routing from Today.
- Test invalid numeric forms.
- Test VoiceOver row actions.

### Release Gate

Do not call the work complete until:

- Dashboard summary contract is canonical and tested.
- Dashboard review endpoint exists and is tested.
- iOS no longer loses draft-action fields.
- iOS stale/cache states are explicit on every cacheable screen.
- Refresh races are addressed or proven harmless by tests.
- Route descriptors work across web and iOS.
- High-risk numeric and destructive-action issues are fixed.
- Frontend/backend tests and builds pass.
- iOS syntax parse passes; Xcode tests are run or explicitly documented as environment-blocked.
