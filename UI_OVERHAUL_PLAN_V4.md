# YeneDesk UI Overhaul Plan v4 — Paper + Graphite Command Workshop

This is the execution plan selected after comparing:

- `UI_OVERHAUL_PLAN_V2_5.md` — Paper Workshop, saffron pivot, strong module identity.
- `UI_OVERHAUL_PLAN_V2.5.md` — practical workshop plan, stronger dark mode and file touch map.
- `UI_OVERHAUL_PLAN_V3.md` — Neon Zen, ActionTiles, Magic Input, strict command energy.

User-selected direction:

1. **Visual spine:** Paper + Graphite Workshop.
2. **Primary accent:** Dual accent — saffron for action/now/today, teal for command/info/search.
3. **Dark mode:** Warm graphite desk.
4. **Input strategy:** Optional command layer — add command verbs and smarter capture, keep forms/checks.
5. **Execution style:** Milestone-safe — every milestone leaves the app usable and verifiable.
6. **Backend scope:** Backend may be modified when it improves the frontend, provided existing contracts do not break.

This plan is written for a fresh AI coding agent. It is intentionally prescriptive, verifiable, and loop-safe. If a task fails, the agent must repair the task until the listed checks pass. The agent should stop only for destructive actions, missing credentials/secrets, impossible external approvals, or a blocker that has no safe fallback. Passing grep alone is never enough.

---

## 0. Executive Goal

YeneDesk should become a personal command workshop:

- **Light mode:** warm paper desk, editorial but restrained.
- **Dark mode:** warm graphite desk, designed first-class, not an inverted palette.
- **Action color:** saffron marks now/action/today.
- **Command color:** teal marks search, command, information, parser previews, and focus affordances.
- **Module identity:** every module gets a subtle bench identity through a masthead artifact, sidebar icon tint, and a thin peripheral accent.
- **Data:** numbers are large, comparable, contextual, and actionable.
- **Input:** command palette and natural-language capture speed up workflows, but conventional forms remain available and reliable.
- **Backend:** may add derived summary fields, command parsing, and insight endpoints in a backwards-compatible way.

The success test: a screenshot of any module should be identifiable as YeneDesk and as that module without reading the sidebar.

---

## 1. Reference Principles

Use these references as principles, not as pixels to copy.

| Source | Principle Imported | What YeneDesk Does With It |
| --- | --- | --- |
| [Linear UI redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) | Reduce visual noise, tighten sidebar/header alignment, use milestones and internal toggle-style testing. | Refresh app chrome first, keep density high, measure alignment and theme contrast in every milestone. |
| [Radix + Linear case study](https://www.radix-ui.com/primitives/case-studies/linear) | Accessible primitives reduce implementation complexity. | Reuse existing YeneDesk/Radix-style primitives; use Radix Dialog behavior already present; do not hand-roll overlays. |
| [Things 3](https://culturedcode.com/things/features/) | Paper-like clarity, progressive detail, fast find, natural date input, delightful but purposeful interactions. | Today becomes a paper-like work surface; forms keep advanced fields tucked away; command layer gets date parsing. |
| [Granola redesign](https://www.granola.ai/blog/a-new-look-for-granola) | Calm tool with energy underneath; identity catches up to product soul; imperfect but serious mark/type pairing. | Polished brand mark, warm surfaces, restrained editorial typography, no generic SaaS chrome. |
| [Copilot Money](https://mattstromawn.com/projects/copilotmoney/) | Design systems unlock consistency; financial data needs smart, contextual goals/insights. | Build reusable StatTile/ActionTile primitives; Finance gets burn rate and category insight. |
| [Vercel Command Menu](https://vercel.com/geist/command-menu) | Command palettes should run actions, not only navigate; `⌘K` is global; focus trapping and result announcements matter. | CommandPalette gets verbs, recent/default actions, `aria-live` result count, and visible shortcuts. |
| [Raycast shortcuts](https://manual.raycast.com/keyboard-shortcuts) | Keyboard-first apps need list navigation, action execution, discoverability, and escape behavior. | Global `G then key`, `J/K`, `Enter`, `Esc`, and action hotkeys get documented and tested. |
| [CDC sparkline guidance](https://www.cdc.gov/cove/data-visualization-types/sparkline.html) and [Tufte sparkline notes](https://www.edwardtufte.com/notebook/sparklines-history-by-tufte-1324-to-now/) | Sparklines are tiny trend graphics that need comparable windows and brief context. | StatTile uses 7-point windows, comparable scaling within tile groups, no axes/grid/fills. |
| [Apple HIG](https://developer.apple.com/design/human-interface-guidelines?lang=en) | Hierarchy, consistency, spacing, contrast, and adaptive layout are fundamentals. | Every visual milestone checks clipping, contrast, responsive behavior, and control proximity. |

---

## 2. Required Agent Skills and Workflows

The executing agent must explicitly use these workflows when relevant:

| Skill / Workflow | When to Use | Required Output |
| --- | --- | --- |
| `frontend-app-builder` | Before implementing visual milestones and app-screen redesigns. | Design-system inventory, component inventory, and visual mismatch ledger against the plan’s design language, not against any single static artifact. |
| `frontend-testing-debugging` | After any rendered UI change. | Browser or Playwright validation report with page identity, nonblank check, console health, screenshot evidence, and interaction proof. |
| `react-best-practices` | When editing React pages/components, hooks, lazy routes, or data normalization. | No obvious render waterfalls, no heavy eager imports, stable hooks/listeners, and tests for derived state. |
| `imagegen` / GPT Image | When creating the app logo/icon concept. | Simple, scalable visual concept focused on symbol, silhouette, color, and brand personality. |
| shadcn/Radix composition principles | When editing dialogs, forms, command palette, cards, buttons, fields, menus, or status rows. | Reuse existing YeneDesk primitives first; use accessible Dialog/Drawer/Field/Button patterns; avoid raw styled divs for common controls. |

Project note: `frontend` is not currently a shadcn project with `components.json`; do not run `shadcn init` as part of this plan. Apply the composition principles to the existing custom primitive system in `frontend/src/components`.

---

## 3. Non-Negotiables

1. **No feature removal.** Existing features remain reachable. A path may be relocated or accelerated, not deleted.
2. **No breaking backend contracts.** Existing response fields remain until all consumers are migrated and tests prove compatibility.
3. **No shortcuts by string deletion only.** If copy is removed, the layout must still communicate structure and action.
4. **No fake data plumbing.** Any new insight shown in production UI must come from real backend data, a deterministic derived field, or a clearly marked empty state.
5. **No app-wide neon/glow aesthetic.** v3 contributes command/action ideas, not the visual default.
6. **No forms removed for Magic Input.** Command input accelerates; forms remain reliable fallback paths.
7. **No idle motion.** Motion proves state or guides action. `prefers-reduced-motion` must disable it.
8. **No unrelated refactors.** Touch files named by each task unless a test reveals a direct dependency.
9. **No broad dependency additions.** Add dependencies only if a task names them and existing components cannot do the job.
10. **Every milestone is shippable.** If verification fails, fix before moving on.
11. **No static artifact dependency.** Do not block on opening static design files or reproducing static pixels. Validate the running app and apply the design language from this plan.
12. **Unattended execution must keep moving.** If one validation path is blocked, use a safe fallback and document it. Example: if Browser rejects `file://`, validate a running app URL; if sandbox blocks local bind and tests need it, rerun with approved escalation.

---

## 4. Design System Target

### 4.1 Palette

Retune `frontend/src/index.css`. Keep Tailwind token shape, but add semantic dual accents.

Light mode:

```css
:root {
  color-scheme: light;

  /* Paper surfaces */
  --background:        38 28% 96%;
  --surface:           38 45% 99%;
  --surface-muted:     36 20% 93%;
  --surface-sunken:    36 18% 89%;
  --surface-overlay:   38 45% 99%;

  /* Ink */
  --foreground:        220 34% 11%;
  --foreground-muted:  220 13% 36%;
  --foreground-subtle: 220 10% 54%;

  /* Lines */
  --border:            34 16% 84%;
  --border-strong:     34 15% 70%;

  /* Dual accents */
  --sun:               36 92% 50%;
  --sun-strong:        30 95% 42%;
  --sun-soft:          38 92% 92%;
  --sun-foreground:    36 100% 98%;

  --sky:               190 70% 38%;
  --sky-strong:        190 78% 32%;
  --sky-soft:          190 70% 93%;
  --sky-foreground:    0 0% 100%;

  --primary:           var(--sun);
  --primary-foreground:var(--sun-foreground);
  --accent:            var(--sky-soft);
  --accent-foreground: var(--foreground);
  --ring:              var(--sky);
}
```

Dark mode:

```css
.dark {
  color-scheme: dark;

  /* Graphite surfaces */
  --background:        30 8% 7%;
  --surface:           30 8% 11%;
  --surface-muted:     30 8% 14%;
  --surface-sunken:    30 10% 5%;
  --surface-overlay:   30 8% 16%;

  /* Warm off-white ink */
  --foreground:        36 18% 92%;
  --foreground-muted:  32 10% 68%;
  --foreground-subtle: 30 8% 48%;

  --border:            30 6% 18%;
  --border-strong:     30 6% 28%;
  --highlight:         36 20% 100% / 0.04;

  --sun:               38 94% 58%;
  --sun-strong:        36 96% 66%;
  --sun-soft:          38 60% 16%;
  --sun-foreground:    30 12% 8%;

  --sky:               190 70% 56%;
  --sky-strong:        190 80% 64%;
  --sky-soft:          190 60% 18%;
  --sky-foreground:    30 12% 8%;

  --primary:           var(--sun);
  --primary-foreground:var(--sun-foreground);
  --accent:            var(--sky-soft);
  --accent-foreground: var(--foreground);
  --ring:              var(--sky);
}
```

Module accents:

```css
--m-today:    var(--sun);
--m-tasks:    220 34% 14%;
--m-inbox:    28 78% 48%;
--m-notes:    18 32% 36%;
--m-finance:  155 40% 30%;
--m-fitness:  14 72% 48%;
--m-meals:    86 32% 34%;
--m-review:   270 32% 40%;
--m-settings: 220 8% 42%;
```

Dark-mode module values may be separate if contrast requires it. If separate values are added, name them with the same `--m-*` variables inside `.dark`.

### 4.2 Typography

Families:

- UI sans: Inter, already present.
- Display serif: Fraunces if added; otherwise keep current display fallback until MV0 confirms font loading cost.
- Mono: JetBrains Mono, already present.

Rules:

- Display serif is limited to Today editorial moments, note titles, Review pull quotes, and date/week kickers.
- Mono is only for numbers, compact dates/times, ratios, command chips, and technical values.
- Sans is default for controls, rows, tables, and forms.
- No viewport-width font scaling.
- No negative tracking below 16px.

### 4.3 Component Language

Add these primitives, using existing component patterns:

| Primitive | Path | Role |
| --- | --- | --- |
| `Masthead` | `frontend/src/components/app/Masthead.jsx` | Page identity band with module rule, title, kicker, artifact slot. |
| `BrandMark` | `frontend/src/components/brand/BrandMark.jsx` | Polished app logo mark used in sidebar, login, favicon/PWA/iOS-style app icon assets. |
| `KbdChip` | `frontend/src/components/ui/kbd-chip.jsx` | Keyboard hint token. |
| `Sparkline` | `frontend/src/components/data/Sparkline.jsx` | 7-point hairline chart. |
| `MetricTile` | `frontend/src/components/data/MetricTile.jsx` | Number + label + sparkline + insight line. |
| `Meter` | `frontend/src/components/data/Meter.jsx` | Progress/burn line with optional pace marker. |
| `WeekRibbon` | `frontend/src/components/data/WeekRibbon.jsx` | Seven-day completion state. |
| `CommandPreview` | `frontend/src/components/command/CommandPreview.jsx` | Badges for parsed command intent. |

Do not create duplicate Card/Button/ListRow variants unless the existing primitive cannot support the behavior.

### 4.4 App Logo and Icon System

The app needs a polished logo/icon, not just text initials. The final mark must be simple, scalable, memorable, and clear at small app-icon sizes.

Workflow:

1. **Concept generation:** use GPT Image / `imagegen` to create a simple visual idea or sketch. Focus on the core symbol, shape, color, and brand personality:
   - Paper + Graphite Workshop.
   - Saffron action energy.
   - Teal command/intelligence signal.
   - Calm private workspace, not generic SaaS.
   - Avoid busy detail, tiny lettering, slogans, mascot imagery, and fragile gradients.
2. **Form refinement:** pass the best concept into QuiverAI or a similar available logo-refinement tool if available. Use it to clean up the silhouette, improve proportions, simplify geometry, and make the mark recognizable at 16px, 32px, and 128px.
3. **Fallback if QuiverAI is unavailable:** do not stop. Recreate/refine the mark as SVG using local vector work, CSS/SVG geometry, or another available tool. The required output is a clean vector mark, not use of a specific vendor.
4. **App icon finish:** use Apple Icon Composer, SVG tooling, `sharp`, `sips`, `iconutil`, or a similar available workflow to produce rounded-square app icon assets with soft depth, subtle highlights, restrained shadow, and a professional iOS-style 3D finish.
5. **Integration:** use the final mark consistently across:
   - Sidebar expanded/collapsed brand area.
   - Login card.
   - Favicon.
   - PWA icon assets.
   - Any app/icon metadata already present.
6. **Verification:** inspect at 16px, 32px, 64px, 128px, and 512px sizes. It must remain recognizable and not depend on readable letters.

Deliverables:

```text
frontend/src/components/brand/BrandMark.jsx
frontend/public/favicon.svg or equivalent existing public favicon path
frontend/public/icons/icon-192.png
frontend/public/icons/icon-512.png
frontend/public/apple-touch-icon.png
docs/brand/app-icon-source.svg or equivalent source asset
```

If the project uses different public asset paths, follow the existing Vite/PWA setup instead of inventing a second asset tree.

---

## 5. Backend-Safe Data Goals

Backend modifications are allowed when they serve the UI and preserve compatibility.

### 5.1 Dashboard Summary Extension

Extend `GET /api/dashboard/summary` in `backend/routes/dashboard.js` with additive fields:

```js
{
  insights: {
    inbox: { count, oldestAgeDays, sourceBreakdown, label },
    tasks: { dueToday, overdue, backlog, completed7d, created7d, paceLabel },
    finance: { spend7d, spend7dDeltaPct, safePerDay, monthSpend, burnPct, pacePct },
    fitness: { minutes7d, sessions7d, minutesDeltaPct, goalMinutes, paceLabel },
    meals: { planned7d, ratioLabel, missingDays }
  },
  recentActivity: [
    { id, kind, title, timestamp, route, module }
  ],
  moduleArtifacts: {
    today: { dateLabel, weatherLabel },
    tasks: { week, backlog },
    finance: { month, spend, budgetCap, burnPct },
    ...
  }
}
```

Existing fields like `weather`, `quote`, `focusTasks`, `weekly`, `dailySpend`, `dailyWorkouts`, and `dailyMealCount` must remain during v4.

Quote handling:

- Frontend v4 does not render `quote` on Today.
- Backend can keep returning `quote` for compatibility.
- If quote fetching costs latency, backend may make quote lazy or remove it from the critical path only after tests prove existing consumers tolerate absence or empty values.

### 5.2 Command Layer Backend

Add deterministic command parsing and execution without removing existing AI ask.

Preferred endpoints:

- `POST /api/commands/preview`
- `POST /api/commands/execute`

Preview request:

```json
{ "text": "Buy groceries $45 Friday" }
```

Preview response:

```json
{
  "intent": "task",
  "confidence": "high",
  "badges": ["Task", "Due: Friday", "Cost: $45"],
  "draft": {
    "task": { "content": "Buy groceries", "due_date": "2026-05-22" },
    "transaction": { "amount": 45, "category": "Food", "date": "2026-05-22" }
  },
  "needsConfirmation": true
}
```

Execution rules:

- High-confidence single-action commands may execute after Enter.
- Multi-action commands require confirmation preview.
- Ambiguous amount/category/date returns `needsConfirmation: true`.
- AI fallback may be added later but deterministic parser ships first.
- Existing `/api/ai/ask` remains unchanged.

Backend implementation candidates:

- New `backend/routes/commands.js`.
- New `backend/validators/commands.js`.
- New `backend/lib/commands/parser.js`.
- New `backend/lib/commands/executor.js`.
- Wire in `backend/server.js`.

### 5.3 API Contract Tests

Every backend extension must include tests in `backend/tests/*`.

Required:

- Existing `/api/dashboard/summary` test still passes with old fields.
- New `insights` shape exists and is stable.
- Command preview parses task/date/amount/category examples.
- Command execute creates through the same task/finance/notes helpers used by current routes or shares validated logic.
- Invalid command returns 422 with useful error, not 500.

---

## 6. Page Goals

### 6.1 App Shell

Files:

- `frontend/src/index.css`
- `frontend/src/components/Layout.jsx`
- `frontend/src/components/Sidebar.jsx`
- `frontend/src/components/CommandPalette.jsx`
- `frontend/src/lib/routes.js`

Goals:

- Sidebar uses `BrandMark` and module icon tints.
- Header search trigger is teal/command-oriented, not saffron/action.
- Primary action elements use saffron.
- `CommandPalette` supports verbs, recent/default commands, and result-count `aria-live`.
- Route transitions use opacity only; no y-translation unless justified.
- Mobile sidebar remains usable.

Verification:

- `npm -w @yenedesk/frontend test -- CommandPalette Layout Sidebar`
- Desktop screenshot: sidebar active state, search trigger, and route content visible.
- Mobile screenshot: sidebar opens/closes; no horizontal overflow.
- `rg -n "Private workspace v1|Toggle Theme|Switch between light and dark workspace modes" frontend/src` returns no user-facing hits after replacement.

### 6.2 Today

Files:

- `frontend/src/pages/Home.jsx`
- `frontend/src/pages/home/TodayBand.jsx`
- `frontend/src/pages/home/QuickActions.jsx`
- `frontend/src/hooks/useDashboardData.js`

Goals:

- Replace generic dashboard grid with morning paper layout:
  - `Masthead module="today"` with date/weather artifact.
  - `NowTile` with the single highest priority item.
  - `NextList` with next 2–3 tasks.
  - `MetricTile` rail: Inbox, Spend, Workouts, Meals.
  - `RecentActivity` from backend or local normalized fields.
- No daily quote.
- No refresh/review buttons in the masthead.
- Manual capture remains available.
- Command input can be opened from `⌘K` and optionally from a Today action.

Verification:

- Test no quote rendered on Today.
- Test empty data still renders structure, not blank cards.
- Test completing a Now task refreshes data and shows `Done.` toast.
- Screenshot desktop light and dark.
- `rg -n "quote|stoic|wisdom|No priority tasks|Capture it when it matters" frontend/src/pages/Home.jsx frontend/src/hooks/useDashboardData.js` returns 0, except backend compatibility references in normalization tests if needed.

### 6.3 Tasks

Files:

- `frontend/src/modules/Tasks.jsx`
- `frontend/src/modules/Tasks.test.jsx`
- `backend/routes/tasks.js` only if derived backlog/streak data needs backend support.

Goals:

- Use `Masthead module="tasks"` with `WeekRibbon` and backlog count.
- Keep checkboxes/toggle controls.
- Add keyboard row navigation: `J/K`, `X`, `E`, `D`, `N`, `/`.
- Empty Today state shows week ribbon/backlog structure, not a hero icon.
- Rows use `ListRow` with due-date column and overdue/today left rule.

Verification:

- Keyboard tests for `J/K/X`.
- Empty state test includes backlog count and excludes large hero icon.
- No page-level spinner; skeleton rows only.
- `rg -n "Capture it when it matters|All done. Nothing due today" frontend/src/modules/Tasks.jsx` returns 0.

### 6.4 Inbox

Files:

- `frontend/src/pages/Inbox.jsx`
- `frontend/src/hooks/useInboxData.js`
- `backend/routes/inbox.js` only for source breakdown if missing.

Goals:

- Use `Masthead module="inbox"` with pending count and source breakdown.
- Desktop two-pane triage: list left, detail right.
- Keyboard triage: `J/K`, `A` apply, `R` reject, `E` edit.
- Copy uses `Apply` / `Reject` / `Edit`, not `Confirm` / `Cancel`.

Verification:

- Tests for select/apply/reject.
- Screenshot list/detail in both modes.
- `rg -nE ">Confirm<|>Cancel<|Inbox is clear\\. New captures" frontend/src/pages/Inbox.jsx` returns 0.

### 6.5 Notes

Files:

- `frontend/src/modules/Notes.jsx`
- `frontend/src/test/Notes.test.jsx`
- `backend/routes/notes.js` only if word-count or last-edit summary is missing.

Goals:

- `Masthead module="notes"` with count, word count, last-edit artifact.
- Two-pane layout on desktop.
- Note titles get display serif treatment.
- Search remains fast and URL-persisted if currently supported.
- Empty states are structural and short.

Verification:

- Test note list and editor render side-by-side at desktop width.
- Test optimistic save still works.
- Build confirms Home bundle does not eagerly include TipTap if lazy-load task is implemented.

### 6.6 Finance

Files:

- `frontend/src/modules/Finance.jsx`
- `frontend/src/modules/components/FinanceOverview.jsx`
- `frontend/src/modules/components/FinanceCharts.jsx`
- `frontend/src/modules/components/TransactionList.jsx`
- `frontend/src/modules/components/CategoryList.jsx`
- `frontend/src/modules/components/RecurringDrawer.jsx`
- `backend/routes/finance.js`

Goals:

- `Masthead module="finance"` with month, spend, budget cap, burn meter.
- Primary finance view uses:
  - 64px mono balance/spend number.
  - `Meter` for burn rate and pace.
  - Category list with compact horizontal bars.
  - Optional donut only if bundle is lazy and useful.
- Keep recurring drawer; command layer may create a draft recurring rule but form remains.
- Backend may add safe-per-day and burn insights.

Verification:

- Finance tests verify meter values and category bars from real API data.
- Build confirms Recharts is not in Today chunk if feasible.
- Negative amounts use semantic danger; positive/income does not blindly use green unless semantically positive.

### 6.7 Fitness

Files:

- `frontend/src/modules/Fitness.jsx`
- `frontend/src/hooks/useFitnessData.js`
- `backend/routes/fitness.js`

Goals:

- `Masthead module="fitness"` with minutes this week and last workout.
- Weekly small-multiple bars.
- Keep forms/logging.
- Delete confirms use `DeleteConfirmDialog`; no `window.confirm`.

Verification:

- `rg -n "window.confirm|apiFetch" frontend/src/modules/Fitness.jsx` returns 0 if the React Query migration is part of the milestone.
- Test weekly bars render seven days.
- Empty week still shows chart frame with zero days.

### 6.8 Meals

Files:

- `frontend/src/modules/Meals.jsx`
- `frontend/src/modules/components/MealPlanList.jsx`
- `frontend/src/modules/components/RecipeList.jsx`
- `backend/routes/meals.js`

Goals:

- `Masthead module="meals"` with `4 / 7 planned` and recipe count.
- Week strip with seven stable day slots.
- Recipe rows use `ListRow`.
- Recipe detail may get editorial spread treatment later; not required before week strip lands.

Verification:

- Seven day slots always render.
- Empty day is a stable icon/button cell with accessible label.
- No layout shift when adding/removing meals.

### 6.9 Review

Files:

- `frontend/src/pages/Review.jsx`
- `frontend/src/hooks/useReviewData.js`
- `backend/routes/journal.js`, `backend/routes/notes.js`, or `backend/routes/dashboard.js` only if pull quote/source summaries are added.

Goals:

- `Masthead module="review"` with ISO week artifact.
- Use weekly audit layout: Completed, Written, Spent, Trained, Ate.
- Pull quotes may come from user notes/journals only; never from generic daily quote endpoint.
- No placeholder quotes.

Verification:

- Test when zero journals exist: no pull quote placeholder appears.
- Test section labels and stats render from real summary data.
- Screenshot Review light/dark.

### 6.10 Settings

Files:

- `frontend/src/pages/Settings.jsx`
- `frontend/src/pages/settings/WorkspacePanel.jsx`
- `frontend/src/pages/settings/WeatherPanel.jsx`
- `frontend/src/pages/settings/CorePanel.jsx`
- `frontend/src/pages/settings/BackupPanel.jsx`
- `frontend/src/pages/settings/AiPanel.jsx`
- `frontend/src/pages/settings/TelegramPanel.jsx`
- `frontend/src/pages/settings/SecurityPanel.jsx`
- `backend/routes/settings.js`
- `backend/routes/dashboard.js`

Goals:

- Hide lat/lng/timezone as user-editable inputs.
- City search remains the source of coordinates/timezone.
- Backend contract can still store lat/lng/timezone.
- Add `System` theme if absent.
- Density setting persists locally or in backend settings if simple.
- Integrations use read-only status rows, not disabled inputs.

Verification:

- `rg -nE "Latitude|Longitude|City Name|Save Location" frontend/src/pages/settings` returns 0.
- Weather location tests still prove lat/lng/timezone are stored after selecting a city.
- Settings test covers Light/Dark/System if implemented.

### 6.11 Login

Files:

- `frontend/src/pages/Login.jsx`

Goals:

- Single centered card.
- BrandMark.
- Password field.
- Sign in button.
- No marketing copy, quote, or session prose.

Verification:

- `rg -nE "private workspace|capture|secure|quote|checking session" frontend/src/pages/Login.jsx` returns 0 unless text is inside test-only fixtures.
- Login test still covers wrong password and auth redirect.

---

## 7. Command Layer Specification

The command layer is optional but first-class.

### 7.1 Commands

Initial verbs:

| Input | Expected Intent | Result |
| --- | --- | --- |
| `add task buy milk Friday` | task | Creates task draft; Enter saves. |
| `buy milk Friday` | task | Same, if parser confidence high. |
| `note UI ideas` | note | Creates note draft. |
| `journal today was productive` | journal | Creates journal draft. |
| `spend 45 on groceries Friday` | finance | Creates expense draft. |
| `income 1200 salary` | finance | Creates income draft. |
| `workout run 35m yesterday` | fitness | Creates workout draft. |
| `plan pasta Wednesday` | meals | Creates meal plan draft. |
| `go finance` | navigation | Navigates. |
| `theme dark` | setting | Changes theme. |
| `density compact` | setting | Changes density. |

### 7.2 UX

- `⌘K` opens CommandPalette.
- Empty state shows recent commands and common actions.
- Typing shows parser preview badges under the input.
- Enter executes only when safe; otherwise opens confirmation row.
- Escape closes; focus returns to previous element.
- Command items use verbs, not only route labels.

### 7.3 Verification

- Unit tests for parser.
- Integration tests for command palette:
  - opens with `⌘K`
  - navigates with `go finance`
  - previews `spend 45 on groceries Friday`
  - creates task or opens confirmation
  - closes with Escape
- Accessibility:
  - dialog has title/description
  - result count is `aria-live="polite"`
  - focus is trapped while open

---

## 8. Milestone Plan

Task IDs use `V4-###`. Each task has a check. Do not continue past a failed check until the agent has either fixed it or replaced a blocked validation path with an equivalent safe fallback that passes. The agent should not stop at MV0 because of local URL, browser, sandbox, or screenshot tooling issues.

### MV0 — Baseline and Safety Harness

Goal: know current health before changing visuals.

- **V4-001:** Run baseline checks.
  - Commands: `npm -w @yenedesk/backend test`, `npm -w @yenedesk/frontend test`, `npm -w @yenedesk/frontend run build`.
  - Check: record pass/fail in PR notes or implementation log.

- **V4-002:** Establish running-app visual validation.
  - Check: agent can run or otherwise load the actual app shell route and capture a screenshot of a real app URL. Static design artifacts are not required and must not block progress.

- **V4-003:** Add a milestone checklist file if using PR workflow, or maintain a local implementation log.
  - Check: each task has status, checks run, screenshots path.

Failure loop:

1. If baseline tests fail due to pre-existing unrelated issues, record exact failing tests and continue only if unrelated.
2. If sandbox blocks a required local bind or browser action, retry with the required approval/escalation path and continue when it succeeds.
3. If Browser rejects a URL scheme such as `file://`, switch to a running `http://localhost` app route or Playwright screenshot flow. Do not stop on static-file validation.
4. If build fails in touched code later, fix before moving on.
5. Never “fix” baseline failures by deleting tests.

### MV1 — Tokens, Theme, Brand Mark

Goal: land visual foundation without page rewrites.

- **V4-010:** Retune tokens in `frontend/src/index.css` for paper + graphite + dual accents.
  - Check: `--sun`, `--sky`, `--surface-overlay`, `--highlight`, and `--m-*` tokens exist.

- **V4-011:** Add density CSS variables and `data-density` contract.
  - Check: unit test or DOM test toggles `document.body.dataset.density`.

- **V4-012:** Create the polished app logo/icon system.
  - Check: source SVG/vector asset exists; 16px, 32px, 64px, 128px, and 512px previews are generated or inspected; app icon assets are produced in the project’s public asset path.

- **V4-013:** Add `BrandMark`.
  - Check: render test verifies accessible title or `aria-hidden` usage depending context.

- **V4-014:** Update Sidebar brand and active route tint.
  - Check: Sidebar test verifies active `/finance` uses finance module token and collapsed state shows brand mark.

- **V4-015:** Update Login, favicon, and PWA/icon metadata to use the new brand mark assets.
  - Check: Login renders `BrandMark`; favicon/PWA icon files exist and are referenced by existing app metadata.

- **V4-016:** Update dark-mode shadows to graphite top-edge highlight.
  - Check: CSS contains dark `--shadow-card` with inset highlight; visual screenshot shows surfaces are distinguishable.

Failure loop:

- If contrast fails, adjust token lightness/saturation, not component-specific text colors.
- If visual regression makes controls unreadable, fix tokens before page work.

### MV2 — Data Primitives

Goal: create reusable metric language.

- **V4-020:** Add `Sparkline`.
  - Check: renders no axes/grid/fill; handles 0, 1, and 7 points.

- **V4-021:** Add `Meter`.
  - Check: renders value/cap/percent and optional pace marker; caps overflow safely.

- **V4-022:** Add `MetricTile`.
  - Check: renders label, value, sparkline/meter, insight; number uses `.font-data`.

- **V4-023:** Add `WeekRibbon`.
  - Check: renders seven labeled states and visible today marker.

- **V4-024:** Add formatters in `frontend/src/lib/formatters.js` for:
  - compact currency
  - compact duration
  - ratio labels
  - delta labels
  - short date kickers
  - Check: `frontend/src/lib/formatters.test.js` covers all cases.

Failure loop:

- If a primitive requires page-specific classes, extract a prop or variant.
- If tests need snapshots, keep snapshots small and semantic.

### MV3 — Backend Insight Contract

Goal: make metrics real and additive.

- **V4-030:** Extend dashboard summary with `insights`, `recentActivity`, and `moduleArtifacts`.
  - Check: backend route test proves old fields and new fields both exist.

- **V4-031:** Add oldest inbox age and source breakdown.
  - Check: backend test seeds pending ingestions and verifies breakdown.

- **V4-032:** Add finance burn/safe-per-day calculations.
  - Check: backend test seeds budget/transactions and verifies values.

- **V4-033:** Add task backlog/completed7d/created7d.
  - Check: backend test seeds tasks and verifies counts.

- **V4-034:** Update `useDashboardData` normalization to prefer new fields, fall back to old fields.
  - Check: frontend hook test passes with old fixture and new fixture.

Failure loop:

- If a SQL query is slow or complex, add a limited query and derive in JS; do not block UI on perfect analytics.
- If an insight cannot be calculated reliably, return `null` and render a structural empty state.

### MV4 — App Shell and Command Palette Foundation

Goal: app frame feels like the new product before page rewrites.

- **V4-040:** Update `Layout` header search trigger to teal command styling and clearer `⌘K` chip.
  - Check: Layout test verifies command trigger opens palette.

- **V4-041:** Add global `G then key` navigation hook.
  - Check: test simulates `G`, `F` and navigates to `/finance`.

- **V4-042:** CommandPalette content refresh: recent/default commands, route commands, action commands.
  - Check: `CommandPalette.test.jsx` verifies default command groups.

- **V4-043:** Add `KbdChip` and shortcut display.
  - Check: smoke test.

- **V4-044:** Add `ShortcutsDialog` coverage if missing.
  - Check: pressing `?` opens dialog when focus is not inside input.

Failure loop:

- If keyboard binding conflicts with inputs, guard on `input, textarea, select, [contenteditable]`.
- If command menu focus breaks, fix accessibility before adding verbs.

### MV5 — Command Parser and Optional Execution

Goal: v3 speed without v3 removal risk.

- **V4-050:** Add backend command preview parser.
  - Check: parser tests for task, note, spend, workout, meal, navigation.

- **V4-051:** Add backend command execute route.
  - Check: execute test creates a task and returns route/id.

- **V4-052:** Add frontend `CommandPreview`.
  - Check: typing command shows badges.

- **V4-053:** Wire safe command execution in `CommandPalette`.
  - Check: integration test creates a task via command or shows confirmation.

- **V4-054:** Add error and ambiguity states.
  - Check: invalid text shows no crash and helpful state.

Failure loop:

- If command execution is unreliable, keep preview only and defer execution; do not remove existing forms.
- If AI fallback is attempted and flaky, disable fallback and ship deterministic parser.

### MV6 — Today Redesign

Goal: highest-value visible transformation.

- **V4-060:** Add `Masthead`.
  - Check: renders module rule, kicker/title/artifact slots.

- **V4-061:** Rewrite Home layout around Masthead, NowTile, NextList, MetricTile rail, RecentActivity.
  - Check: Home test finds all regions.

- **V4-062:** Remove Today daily quote rendering.
  - Check: grep and test prove no quote visible.

- **V4-063:** Replace generic priority cards with real Today structure.
  - Check: empty state still shows Now/Next/stat rail.

- **V4-064:** Visual QA light/dark desktop and mobile.
  - Check: screenshots attached to implementation notes.

Failure loop:

- If Today becomes too sparse with no data, add structural dormant metrics, not marketing text.
- If text wraps badly on mobile, adjust layout and font size with fixed responsive breakpoints, not viewport scaling.

### MV7 — Tasks and Inbox

Goal: dense daily execution surfaces.

- **V4-070:** Tasks masthead, week ribbon, row styling, structural empty state.
  - Check: Tasks tests pass; screenshot.

- **V4-071:** Tasks keyboard actions.
  - Check: tests for `J/K/X/E/D/N`.

- **V4-072:** Inbox masthead and two-pane triage.
  - Check: Inbox tests and screenshot.

- **V4-073:** Inbox keyboard actions.
  - Check: tests for `J/K/A/R/E`.

Failure loop:

- If keyboard tests are brittle, test handlers at component boundary and one browser-level smoke.
- If two-pane mobile is cramped, mobile can be list-first with detail drawer.

### MV8 — Notes and Finance

Goal: notebook and accounts-book identities.

- **V4-080:** Notes masthead and serif title treatment.
  - Check: Notes tests and desktop screenshot.

- **V4-081:** Notes two-pane desktop layout.
  - Check: desktop width test renders list and editor together.

- **V4-082:** Finance masthead with balance/burn artifact.
  - Check: Finance test verifies values from fixture.

- **V4-083:** Finance category list and burn meter.
  - Check: visual screenshot; no hardcoded raw color classes.

- **V4-084:** Recharts lazy split if currently in main route bundle.
  - Check: build output inspected; Today chunk does not contain `recharts` when feasible.

Failure loop:

- If bundle split is hard, record chunk sizes and defer only with evidence.
- If finance chart data is absent, render list/meter empty state first.

### MV9 — Fitness, Meals, Review

Goal: finish module bench identities.

- **V4-090:** Fitness masthead and weekly bars.
  - Check: seven bars, no window confirm, screenshot.

- **V4-091:** Meals masthead and week strip.
  - Check: seven slots render; no layout shift.

- **V4-092:** Review masthead and audit sections.
  - Check: sections render even with empty data.

- **V4-093:** User-derived pull quotes only.
  - Check: no placeholder quote when no eligible notes/journals exist.

Failure loop:

- If Review quote extraction is complex, ship audit without quotes; do not use generic quote endpoint.

### MV10 — Settings and Login Cleanup

Goal: remove dead fields and prose, keep backend storage.

- **V4-100:** Settings Workspace cleanup: city search only; hide lat/lng/timezone fields.
  - Check: grep and settings tests.

- **V4-101:** Add System theme and Density controls.
  - Check: settings tests verify persistence.

- **V4-102:** Integrations as status rows.
  - Check: no disabled inputs in AI/Telegram panels.

- **V4-103:** Login visual cleanup.
  - Check: login tests and screenshot.

Failure loop:

- If backend expects lat/lng/timezone, keep them in payload after city selection; only remove them from UI.

### MV11 — Copy, Motion, Accessibility, Performance

Goal: final no-regression gate.

- **V4-110:** Master copy grep.
  - Command:
    ```bash
    rg -n "you can|feel free|simply|just|please|let'?s|we'?ll|kept as|lightweight|capture it when|nothing to see|coming soon|placeholder|TODO|TBD|WIP|telemetry|nominal|directive|runway|Memory Bank|SYS\\.ONLINE|Initializing System|Awaiting|Execute Save|Execute Data" frontend/src
    ```
  - Check: 0 user-facing hits. Legit technical/test hits must be documented.

- **V4-111:** Motion audit.
  - Check: no idle animation; `prefers-reduced-motion` respected; route transition opacity only unless justified.

- **V4-112:** Accessibility audit.
  - Check: keyboard path works for shell, command, tasks, inbox, settings; visible focus states; dialogs named.

- **V4-113:** Visual QA.
  - Check: screenshots for Today, Tasks, Inbox, Notes, Finance, Fitness, Meals, Review, Settings, Login in light/dark at desktop; at least Today/Tasks/Settings mobile.

- **V4-114:** Full test/build.
  - Commands:
    ```bash
    npm -w @yenedesk/backend test
    npm -w @yenedesk/frontend test
    npm -w @yenedesk/frontend run build
    npm run ci
    ```
  - Check: all pass or blockers documented.

Failure loop:

1. Identify failing gate.
2. Fix the smallest scope.
3. Rerun the exact failing command.
4. Rerun broader milestone command.
5. Do not proceed until green.

---

## 9. Visual QA Loop

Use Browser plugin if available. If unavailable, use Playwright with documented fallback.

Required loop per visual milestone:

1. Start backend and frontend using repo scripts.
2. Load the target route.
3. Check page title/url/content.
4. Check console errors/warnings.
5. Capture screenshot.
6. Compare against the design language in this plan:
   - Paper light mode.
   - Graphite dark mode.
   - Saffron for action/today/now.
   - Teal for command/search/info.
   - Thin module accents.
   - Warm editorial restraint.
   - Dense, scannable tool surfaces.
7. Write mismatch ledger:
   - Palette
   - Typography
   - Spacing
   - Container model
   - Icon/brand-mark treatment
   - Empty/loading states
   - Responsive behavior
8. Fix mismatches that would block design review.

Hard visual failures:

- clipped primary content
- overlapping text
- unreadable contrast
- horizontal mobile overflow
- nested cards inside cards
- generic SaaS blue/teal wash
- neon/glow decoration outside command/data states
- empty states that collapse the page
- disabled fields masquerading as status displays

---

## 10. Backend Regression Loop

When backend changes are made:

1. Add or update tests before relying on the new response in the frontend.
2. Keep existing response fields.
3. Prefer additive endpoints/fields.
4. Validate with Zod or existing validators.
5. Return 4xx for user/input problems, never 500.
6. Run `npm -w @yenedesk/backend test`.
7. If route behavior changes, update frontend tests and backend tests in the same milestone.

Breaking-change prohibition:

- Do not rename existing fields without compatibility aliases.
- Do not remove `quote` from `/api/dashboard/summary` until tests prove no consumer needs it.
- Do not require the frontend to send lat/lng manually if city selection can resolve them.
- Do not move finance/task creation into command-only flows.

---

## 11. React and Performance Rules

Use the React best-practices skill as guardrails:

- Keep lazy route splitting in `frontend/src/App.jsx`.
- Do not define components inside render loops for large lists.
- Memoize derived dashboard normalization when it is non-trivial.
- Avoid unnecessary global listeners; centralize keybindings and clean them up.
- Keep heavy charts lazy-loaded.
- Avoid barrel imports for large libraries.
- Keep command parser UI responsive; defer expensive parsing if needed.
- Use optimistic mutations only where rollback is defined.

Performance targets:

| Surface | Target |
| --- | --- |
| Today warm render | masthead visible in < 200ms after JS load |
| Frontend build | passes |
| Today route chunk | no eager Recharts/TipTap if feasible |
| Lighthouse accessibility | >= 95 target for main screens |
| No full-page spinner | use skeletons in final layout shape |

---

## 12. File Touch Map

Expected frontend changes:

```text
frontend/src/index.css
frontend/src/App.jsx
frontend/src/components/Layout.jsx
frontend/src/components/Sidebar.jsx
frontend/src/components/CommandPalette.jsx
frontend/src/components/brand/BrandMark.jsx
frontend/src/components/app/Masthead.jsx
frontend/src/components/data/Sparkline.jsx
frontend/src/components/data/MetricTile.jsx
frontend/src/components/data/Meter.jsx
frontend/src/components/data/WeekRibbon.jsx
frontend/src/components/command/CommandPreview.jsx
frontend/src/components/ui/kbd-chip.jsx
frontend/src/lib/routes.js
frontend/src/lib/formatters.js
frontend/src/hooks/useDashboardData.js
frontend/src/pages/Home.jsx
frontend/src/pages/home/TodayBand.jsx
frontend/src/pages/home/QuickActions.jsx
frontend/src/modules/Tasks.jsx
frontend/src/pages/Inbox.jsx
frontend/src/modules/Notes.jsx
frontend/src/modules/Finance.jsx
frontend/src/modules/components/FinanceOverview.jsx
frontend/src/modules/components/FinanceCharts.jsx
frontend/src/modules/components/TransactionList.jsx
frontend/src/modules/components/CategoryList.jsx
frontend/src/modules/Fitness.jsx
frontend/src/modules/Meals.jsx
frontend/src/pages/Review.jsx
frontend/src/pages/Settings.jsx
frontend/src/pages/settings/*
frontend/src/pages/Login.jsx
frontend/public/favicon.svg
frontend/public/icons/*
frontend/public/apple-touch-icon.png
frontend/src/**/*test*
```

Expected backend changes:

```text
backend/server.js
backend/routes/dashboard.js
backend/routes/commands.js
backend/validators/commands.js
backend/lib/commands/parser.js
backend/lib/commands/executor.js
backend/routes/tasks.js      (only if helper extraction is needed)
backend/routes/finance.js    (only if command execution needs shared helpers)
backend/routes/fitness.js    (only if command execution needs shared helpers)
backend/routes/meals.js      (only if command execution needs shared helpers)
backend/tests/*commands*.test.js
backend/tests/routes.test.js
backend/tests/dashboard*.test.js
```

Expected brand/logo asset changes:

```text
docs/brand/app-icon-source.svg
docs/brand/app-icon-concept.*          (if generated/exported)
frontend/src/components/brand/BrandMark.jsx
frontend/public/favicon.svg
frontend/public/icons/icon-192.png
frontend/public/icons/icon-512.png
frontend/public/apple-touch-icon.png
```

Do not edit unrelated deployment, ops dashboard, or iOS files unless a test or task explicitly requires it.

---

## 13. Definition of Done

The implementation is done only when:

1. Every milestone task has its verification recorded.
2. Backend tests pass.
3. Frontend tests pass.
4. Frontend production build passes.
5. UI screenshots exist for the main modules in light and dark.
6. No command or form path regresses existing creation/edit/delete flows.
7. The command layer is additive and optional.
8. Settings no longer exposes lat/lng/timezone as manual fields.
9. Today renders no daily quote.
10. The app has a polished logo/icon system integrated in sidebar, login, favicon, and PWA/icon metadata.
11. A reviewer can identify every module by masthead/artifact/layout without sidebar labels.

Stop phrase for executing agent:

```text
V4 PAPER + GRAPHITE COMMAND WORKSHOP COMPLETE.
All checks green or blockers documented with exact failing command, screenshot, and file scope.
```
