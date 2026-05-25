# YeneDesk Product Reorientation — Tasks/Reminders/Notes First

## Context

Today's app tries to be a life-OS dashboard: Today, Desk, Capture, Track (Finance/Fitness/Meals), Review. Every productivity tool that goes wide on day-one usage hits the same wall — users open it, feel implicated by empty modules, and churn. Apps that retain (Things, Bear, TickTick, Reminders) commit to one verb: *capture and complete*. Everything else is opt-in.

This plan reorients YeneDesk around three primary surfaces — **tasks, reminders, notes** — and demotes Finance / Fitness / Meals to **opt-in secondary modules** with their own pages, reached from "More". The AI capture (Telegram + universal) keeps working for all modules; a capture into a disabled module **silently enables the module** and shows a toast. The perf/reliability fixes from the prior plan are assumed already merged.

### Decisions already made

- New users start with **tasks + reminders + notes only**; Finance / Fitness / Meals **off** by default.
- AI capture routing into a disabled module **auto-enables it** on first valid entry (toast: *"Finance added · manage in Settings"*).
- Review shows **only enabled modules** plus the always-on sections (tasks/notes/inbox/highlights).
- Module-enabled state lives **backend-side** (in `app_settings`) so it survives reinstall.
- **Notes is its own page**, not a section on Today.

---

## 1. Current state (verified)

- **iOS tabs** ([MainTabView.swift:4-10](ios/YeneDeskNative/App/MainTabView.swift:4)): hard-coded enum `today | desk | capture | track | review`. No Settings tab — Settings is a modal sheet ([MainTabView.swift:46](ios/YeneDeskNative/App/MainTabView.swift:46)).
- **Today** ([TodayView.swift:24-35](ios/YeneDeskNative/Features/Today/TodayView.swift:24)) renders 9 sections including a "Signals" row of Spend/Movement/Meals cards ([TodayView.swift:152-194](ios/YeneDeskNative/Features/Today/TodayView.swift:152)) and "Recent Notes". All driven by `DashboardSignals` aggregated client-side by [`DashboardComposer.buildSignals`](ios/YeneDeskNative/Utilities/DashboardComposer.swift) from raw module fetches.
- **Track tab** ([LogsView.swift:4-36](ios/YeneDeskNative/Features/Track/LogsView.swift:4)) is a segmented picker over Money / Fitness / Meals.
- **Review** ([ReviewView.swift:21-29](ios/YeneDeskNative/Features/Review/ReviewView.swift:21)) renders Highlights, Gaps, Open Loops, Completed, Notes, **Money, Movement, Meals**. The view model fetches all three module endpoints in parallel unconditionally ([ReviewViewModel.swift:49-55](ios/YeneDeskNative/Features/Review/ReviewViewModel.swift:49)).
- **DataChangeBus** ([DataChangeBus.swift](ios/YeneDeskNative/App/DataChangeBus.swift)) already has granular cases (`tasks, notes, inbox, finance, fitness, meals, settings, workspace`) with `affectsDashboard` / `affectsReview` helpers — both currently return `true` for every case.
- **Settings storage** (`backend/routes/settings.js`): `app_settings` is a flat key-value table with a flexible validator ([routes/settings.js:16-29](backend/routes/settings.js:16)). Adding `modules.finance.enabled`, `modules.fitness.enabled`, `modules.meal.enabled` is a one-line schema change.
- **AI capture schema** (`backend/lib/ai/tools/capture.js`): discriminated union of `note | journal | reminder`. **No finance / fitness / meal variants today** — capture currently cannot create entries in those modules.
- **Backend stack**: Node.js + Express + SQLite (`better-sqlite3`); migrations applied via `backend/lib/migrations.js`; each module has its own route group already (`/api/finance`, `/api/fitness`, `/api/meal`).

---

## 2. Target information architecture

| Surface | Current | New |
|---|---|---|
| Tabs | Today · Desk · Capture · Track · Review | **Today · Notes · Capture · Review · More** |
| Today content | 9 sections incl. module signals, Recent Notes | Greeting · Attention · Focus Stack · Next Best Actions · Context Strip · Recently Changed · Later (no module signals, no notes) |
| Notes | Lives inside Desk tab | **Top-level tab** |
| Desk tab | Tasks + Inbox + Notes via segmented picker | **Removed.** Tasks shown on Today; Inbox folded into Today's Attention section; Notes promoted to its own tab |
| Track tab | Money/Fitness/Meals picker | **Removed.** Modules moved into More |
| More tab | — (Settings is a modal) | **New.** Lists Settings + every enabled secondary module |
| Settings | Modal sheet from Today | Pushed from More tab. Adds a **Modules** section with toggles |
| Review | All sections always | Tasks/Notes/Inbox/Highlights always; Money/Movement/Meals **only if enabled** |
| Capture (+) | Center tab | Same — central FAB-style tab; routes intelligently |

---

## 3. Backend changes

### 3.1 Settings keys
Add three keys to `settingValidators` in [backend/routes/settings.js:16-29](backend/routes/settings.js:16):

```js
'modules.finance.enabled': z.coerce.boolean(),
'modules.fitness.enabled': z.coerce.boolean(),
'modules.meal.enabled':    z.coerce.boolean(),
```

Defaults seeded in `backend/lib/migrations.js`:
- **Fresh install**: all three `false`
- **Existing install** (any historical row in `finance_transactions`, `fitness_workouts`, or `meal_plans` belonging to that module): set that module's flag `true` so existing users don't lose visibility on reinstall/migration. Idempotent (`INSERT OR IGNORE`).

### 3.2 AI capture variants
Extend the discriminated union in [backend/lib/ai/tools/capture.js](backend/lib/ai/tools/capture.js):

```js
z.discriminatedUnion('kind', [
  // existing
  z.object({ kind: z.literal('note'), … }),
  z.object({ kind: z.literal('journal'), … }),
  z.object({ kind: z.literal('reminder'), … }),
  // new
  z.object({ kind: z.literal('finance'),
             amount: z.number(), currency: z.string().optional(),
             category: z.string().optional(), note: z.string().optional(),
             occurredAt: z.string().datetime().optional() }),
  z.object({ kind: z.literal('fitness'),
             activity: z.string(), durationMin: z.number().optional(),
             distanceKm: z.number().optional(),
             occurredAt: z.string().datetime().optional() }),
  z.object({ kind: z.literal('meal'),
             title: z.string(), slot: z.enum(['breakfast','lunch','dinner','snack']).optional(),
             plannedFor: z.string().datetime().optional() }),
])
```

The system prompt for the capture tool gets a short paragraph telling the model when to pick each new kind (e.g. *"Use `finance` when the user mentions money in or out — e.g. 'spent 12 on coffee', '500 birr from salary'"*). Keep it terse; the schema does most of the disambiguation.

### 3.3 Capture dispatcher: auto-enable
After a successful capture into a secondary module, the dispatcher reads `modules.<kind>.enabled`. If `false`, it writes `true` to `app_settings` in the same transaction as the insert, then emits a single response field `enabledModule: 'finance' | 'fitness' | 'meal' | null` on the capture response payload. Client uses it to show the toast.

### 3.4 Dashboard gating (optional, recommended)
[`backend/routes/dashboard.js`](backend/routes/dashboard.js) currently queries every module unconditionally. Two paths:

- **Recommended**: read the three `modules.*.enabled` keys at the top of each dashboard handler; skip the queries and omit the keys for disabled modules. Less data over the wire, less load.
- **Acceptable fallback**: leave backend untouched; let the client drop disabled-module data. Easier to ship and reversible, but wastes RTTs.

Pick server-side gating because the perf plan already cares about RTT count on Today.

---

## 4. iOS changes

### 4.1 New: `ModulesState`
New file `ios/YeneDeskNative/App/ModulesState.swift`:

```swift
@MainActor
final class ModulesState: ObservableObject {
    @Published private(set) var finance: Bool = false
    @Published private(set) var fitness: Bool = false
    @Published private(set) var meal: Bool = false

    func refresh(api: APIClient) async { /* GET /api/settings, parse */ }
    func setEnabled(_ kind: ModuleKind, _ value: Bool, api: APIClient) async { /* PUT /api/settings */ }
}
```

Injected at the app root as an `@EnvironmentObject`. `refresh()` is awaited once on launch (parallel with the first dashboard fetch) and again after any capture response carries `enabledModule != nil`.

### 4.2 Tab restructure
[MainTabView.swift:4-10](ios/YeneDeskNative/App/MainTabView.swift:4) becomes:

```swift
enum Tab: String { case today, notes, capture, review, more }
```

Remove `desk` and `track`. The five `TabView` items render the corresponding views. The `openModule(_:)` router ([MainTabView.swift:51-64](ios/YeneDeskNative/App/MainTabView.swift:51)) is rewritten to push the appropriate module page from the `more` tab's navigation stack.

### 4.3 New: `MoreView`
New file `ios/YeneDeskNative/Features/More/MoreView.swift`. A simple `List` with:
- "Settings" row → pushes SettingsView
- Conditional rows for each enabled module → pushes the corresponding module page (`FinanceView`, `FitnessView`, `MealsView` — extracted from the current `Track` sub-screens)

Disabled modules don't appear; users enable them via Settings → Modules (or via AI capture auto-enable).

### 4.4 Settings: Modules section
Add a `Section("Modules")` near the top of [SettingsView.swift](ios/YeneDeskNative/Features/Settings/SettingsView.swift) with three `Toggle` controls bound to `ModulesState`. On change, call `modules.setEnabled(..., api:)` to PUT the new value. Disabling a module just hides UI; data is preserved.

### 4.5 Today refocus
[TodayView.swift:24-35](ios/YeneDeskNative/Features/Today/TodayView.swift:24) trims to:

```swift
heroSection
attentionSection      // includes inbox-pending count (Desk's role folded in)
focusStackSection
nextBestActionsSection
contextStrip
recentlyChangedSection // tasks & reminders only (filter notes out)
laterSection
```

Removed: `signalsSection` (the Spend / Movement / Meals cards) and `recentNotesSection`. The "context strip" can still include a "Capture" button.

`TodayViewModel` ([Features/Today/TodayViewModel.swift](ios/YeneDeskNative/Features/Today/TodayViewModel.swift)) stops calling the module endpoints used to build `DashboardSignals`. If backend gating (§3.4) is in, the dashboard response simply omits those fields.

### 4.6 Notes as its own tab
The existing `NotesView` ([Features/Desk/NotesView.swift](ios/YeneDeskNative/Features/Desk/NotesView.swift)) is moved (or re-rooted) under `Features/Notes/` and made the destination of the new `notes` tab. Its view model stays as-is. No semantic change — just elevation. The `Desk` directory's `InboxView.swift` retains `DeskView` only if any caller still references it; otherwise delete it. (The Inbox feature itself folds into Today's Attention section — same data, just inline.)

### 4.7 Review redesign
[ReviewView.swift:21-29](ios/YeneDeskNative/Features/Review/ReviewView.swift:21) renders Money/Movement/Meals sections only when `modulesState.finance` / `.fitness` / `.meal` are true:

```swift
if modules.finance { moneySection(...) }
if modules.fitness { movementSection(...) }
if modules.meal    { mealsSection(...) }
```

[ReviewViewModel.swift:49-55](ios/YeneDeskNative/Features/Review/ReviewViewModel.swift:49) becomes conditional `async let`s — only kick off the fetches for enabled modules. With backend gating, the single `/api/dashboard/review` call returns just what's needed.

### 4.8 DataChangeBus refresh gating
`DataChange.affectsDashboard` and `.affectsReview` ([DataChangeBus.swift](ios/YeneDeskNative/App/DataChangeBus.swift)) currently return `true` for every case. Update them to consult `ModulesState`:

```swift
func affectsDashboard(modules: ModulesState) -> Bool {
    switch self {
    case .tasks, .notes, .inbox, .workspace, .settings: return true
    case .finance:  return modules.finance
    case .fitness:  return modules.fitness
    case .meals:    return modules.meal
    }
}
```

Callers in TodayView / ReviewView pass `modules` in. Disabled-module changes no longer trigger unnecessary refreshes.

### 4.9 Capture auto-enable toast
After a `POST /api/capture` (or whatever the universal capture endpoint is called) returns `enabledModule != nil`, the capture screen calls `await modulesState.refresh(api:)` and displays a one-line toast:

> *Finance added · manage in Settings*

Use the existing toast/snackbar utility if there is one; otherwise a 3-second auto-dismissed banner.

### 4.10 Onboarding (small, optional in v1)
First-launch users: skip a tour. Show Today with an empty-state hint *"Capture your first task — say it, type it, or send it from Telegram."* Module enablement happens implicitly via capture or explicitly via Settings. We can add a real onboarding flow later if data shows it's needed.

---

## 5. File map

### Backend
| File | Change |
|---|---|
| `backend/routes/settings.js` | Add three `modules.*.enabled` keys to `settingValidators` |
| `backend/lib/migrations.js` | Seed defaults: false for fresh, true for users with existing data per module |
| `backend/lib/ai/tools/capture.js` | Add `finance` / `fitness` / `meal` discriminated-union variants + prompt copy |
| `backend/routes/capture.js` (or wherever the dispatcher lives — confirm path) | Auto-enable on first capture; include `enabledModule` in response |
| `backend/routes/dashboard.js` | Gate `summary` / `review` / `today` payloads by `modules.*.enabled` |
| `backend/tests/...` | Capture-with-disabled-module integration test |

### iOS
| File | Change |
|---|---|
| `ios/YeneDeskNative/App/MainTabView.swift` | New tab enum: today / notes / capture / review / more. Drop desk + track |
| `ios/YeneDeskNative/App/ModulesState.swift` | **New** — published enabled flags |
| `ios/YeneDeskNative/App/DataChangeBus.swift` | `affectsDashboard` / `affectsReview` take `ModulesState` |
| `ios/YeneDeskNative/App/YeneDeskNativeApp.swift` | Inject `ModulesState` env object; await `refresh` at root |
| `ios/YeneDeskNative/Features/Today/TodayView.swift` | Remove signals + recent notes; fold inbox into attention |
| `ios/YeneDeskNative/Features/Today/TodayViewModel.swift` | Stop fetching module data; rely on gated dashboard payload |
| `ios/YeneDeskNative/Features/Notes/NotesView.swift` | **Moved** from `Features/Desk/`; becomes top-level tab |
| `ios/YeneDeskNative/Features/Desk/` | Inbox folded into Today; remaining files deleted |
| `ios/YeneDeskNative/Features/More/MoreView.swift` | **New** — Settings + enabled-module entries |
| `ios/YeneDeskNative/Features/Settings/SettingsView.swift` | Add Modules section with three toggles |
| `ios/YeneDeskNative/Features/Track/LogsView.swift` | Delete `TrackView`; relocate `MoneyLogView`, `FitnessLogView`, `MealsLogView` to `Features/Modules/{Finance,Fitness,Meals}/` |
| `ios/YeneDeskNative/Features/Review/ReviewView.swift` | Conditional sections |
| `ios/YeneDeskNative/Features/Review/ReviewViewModel.swift` | Conditional `async let` fetches |
| `ios/YeneDeskNative/Features/Capture/...` | Show toast on `enabledModule != nil`; call `modulesState.refresh(api:)` |
| `ios/YeneDeskNative/Utilities/DashboardComposer.swift` | Make `buildSignals` tolerant of missing module fields (or skip the call entirely) |
| `ios/YeneDeskNativeTests/...` | New tests (§7) |

**Reusable utilities (no new abstractions):** existing `APIClient`, `OfflineCache`, `DataChangeBus`, `DashboardSignals`, `RichTextCodec`, `OfflineCaptureStore`, the existing capture/AI tool plumbing.

---

## 6. Habit-forming polish (small, ship as part of Today refocus)

Cheap wins that make the home loop sticky without bloating the screen:

- **Streak indicator** in the hero section: "5 days · keep going". Read `tasks_completed_at` dates; compute consecutive days client-side. Resets at local midnight.
- **Empty-state at zero**: when Today is clean (no due reminders, no carryover), show a calm celebratory hero ("Inbox zero · capture something for tomorrow") instead of an empty list.
- **"Captured something today?" micro-feedback** in the context strip — a subtle green checkmark when any item was added today.
- **Daily close ritual** ([TodayView.swift](ios/YeneDeskNative/Features/Today/TodayView.swift) already has a daily-close button): pair it with the streak to make completion feel rewarding.

Defer to v2 (don't ship in this pass): badges, weekly digest, lock-screen widget, deeper analytics.

---

## 7. Tests

### Backend (existing patterns — Jest/Mocha, whichever the repo uses)
- `POST /api/capture` with `kind: finance` while `modules.finance.enabled = false` → response carries `enabledModule: 'finance'` and `app_settings` now has the row.
- `GET /api/dashboard/review` with `modules.finance.enabled = false` → response omits finance fields entirely.
- Settings PUT roundtrip for each new key.

### iOS (XCTest, matching existing convention)
- `ModulesStateTests`: PUT then GET roundtrip via mock APIClient.
- `TodayViewModelTests`: with all modules disabled, refresh issues no finance/fitness/meal requests.
- `ReviewViewModelTests`: enabled-module set determines which `async let` branches fire.
- `DataChangeBusTests`: `.finance` published with finance disabled → `affectsReview` returns false.
- `CaptureFlowTests`: capture response with `enabledModule = "finance"` triggers `ModulesState.refresh` and shows the toast.

---

## 8. Verification plan

Order matters; stop and report at the first failing step.

1. **Backend** — `npm test` (or repo equivalent) for new capture + settings tests.
2. **iOS unit tests** — `xcodebuild test -scheme YeneDeskNative -destination 'platform=iOS Simulator,name=iPhone 15' -only-testing:YeneDeskNativeTests/...` per new test class.
3. **iOS build** — full `xcodebuild build` to catch missing imports after the file moves.
4. **Mocked integration** — drive `TodayViewModel` and `ReviewViewModel` against `MockAPIClient` with various module-state combinations.
5. **Manual smoke (one simulator run)** — fresh install, send three Telegram captures (a task, a finance entry, a fitness entry), confirm: toast appears, More tab gains Finance + Fitness rows, Review sections appear.
6. **Migration smoke** — restore a DB snapshot with existing finance rows; confirm the modules flag seeds `true` and the user sees no regression.
7. **Physical device** — last; only after all above are green.

---

## 9. Migration / rollout

- **Backwards compat**: every existing iOS build will keep working against the new backend; the `modules.*.enabled` keys read as `null` until the migration runs.
- **Existing users**: migration sets their three flags `true` based on their actual data presence (if they've never used Meals, Meals starts off — but they can re-enable from Settings).
- **Telegram channel**: no change needed at the bot layer — the bot already POSTs to the AI capture endpoint; the schema extension is server-side.
- **Single ship**: feature-flag this whole reorientation behind `APP_LAYOUT_V2` if you want a kill-switch, but given there's effectively one user (self-hosted), I'd ship straight. Cheaper to roll back via git than to maintain two layouts.

---

## 10. Relationship to the prior perf plan

These two efforts compose cleanly:

- **Perf P0-4 (granular `DataChange`)** is now mostly free — the cases already exist; only `affectsDashboard` / `affectsReview` need to consult `ModulesState` (§4.8 here).
- **Perf P1-1 (parallel sibling GETs)** stays relevant for the *module page* view models in More (Finance, Meals, Settings), but they're no longer on the hot path — lower priority.
- **Perf P0-1, P0-2, P0-3, P0-5, P0-6** remain critical and orthogonal — assumed merged before this reorientation lands.
- **Perf P1-4 (Notes debounce + memoise)** becomes *more* important now that Notes is a top-level tab and gets more daily use.

If both plans ship in sequence, do the perf plan first (1–2 days of surgical fixes), then this reorientation on top. The reorientation deletes about as much code as it adds and is mostly file moves + conditionals — manageable in a single PR per side (one backend, one iOS).
