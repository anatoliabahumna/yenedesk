# YeneDesk UI / UX Overhaul Plan

Companion to `IMPLEMENTATION_PLAN.md` and `AI_OVERHAUL_PLAN.md`. This document
covers the **web frontend surface only**: every page under
`frontend/src/pages/`, every module under `frontend/src/modules/`, the shared
components under `frontend/src/components/`, the design tokens in
`frontend/src/index.css` and `frontend/tailwind.config.js`, and every
user-facing string the web app renders.

Features are preserved. No feature is removed. The point is the same product
with a coherent, fast, good-looking surface.

The native iOS surface (`ios/`) is **out of scope for implementation** but **in
scope for consistency notes**: where the web design diverges from iOS in a
way that matters, the divergence is flagged so iOS can adopt the same
vocabulary later. Backend, auth, AI flow, and business logic are untouched.

Inspiration sources, distilled into principles in §2.7:
- `yenedesk-inspos/DESIGN1.md` (Monad — softly lit control panel, mono + serif)
- `yenedesk-inspos/DESIGN2.md` (Seline — compact analytics, single accent blue)
- `yenedesk-inspos/DESIGN3.md` (Column — architectural light, precise data labels)

---

# PHASE 1 — AUDIT FINDINGS

Grouped by theme. Every finding is a single concrete thing in the codebase,
not an opinion in the abstract. Tasks in Phase 3 reference these by F-number.

## 1.1 Identity drift — the app does not know what it is

The app's chrome (Layout, Sidebar, Settings) reads as a calm productivity tool.
The Home dashboard and its components read as a sci-fi tactical console. They
were written by two different people pretending to be the same person.

- **F-101** Home loading state. `frontend/src/pages/Home.jsx:181` renders
  `"Initializing System..."` in monospace, uppercase, `tracking-widest`,
  pulsing. This is for a personal task list.
- **F-102** Status pill on the command surface.
  `frontend/src/components/dashboard/CommandSurface.jsx:93` renders
  `"SYS.ONLINE"` with a pulsing dot.
- **F-103** Empty-state copy across the dashboard speaks in HUD voice:
  - `CommandSurface.jsx:149` — `"Awaiting directive."`
  - `TriageQueue.jsx:119` — `"Zero items detected. Queue nominal."`
  - `NotesTimeline.jsx:104` — `"Memory Bank empty. Awaiting input."`
  - `ActionStrip.jsx:47` — `"NO ACTIVE OPERATIONS. RUNWAY CLEAR."`
  - `SignalsPanel.jsx:100` — `"// NO TELEMETRY DATA"` (code-comment syntax
    rendered as user copy).
  - `FocusList.jsx:92,99` — `"Zero deferred tasks."`, `"Zero completed tasks
    logged."`
- **F-104** Section titles named after surveillance, not workflow:
  `NotesTimeline.jsx:75` calls the notes list `"Memory Bank"` with
  `"Access Records"` as the CTA. `SignalsPanel.jsx:165` labels real personal
  metrics as `"Capital Outflow"`, `"Physical Telemetry"`, `"Nutritional Grid"`,
  `"Ingestion Queue"`.
- **F-105** Status words from a mission console. `SignalsPanel.jsx:223` shows
  `"CRITICAL"` when the user has more than 5 pending inbox items. Five Telegram
  messages is not a critical event.
- **F-106** Form button labels in the quick-capture dialog read as commands
  fired at a system: `QuickActions.jsx:74,98,115,130,144,155` —
  `"Execute direct input sequence"`, `"Execute Data Block"`,
  `"JOURNAL_TITLE"`, `"NOTE_TITLE"`, `"INPUT QUERY PARAMETERS"`,
  `"Process Query"`, `"Execute Save"`, `"Abort"`.
- **F-107** Ambient chrome that earns nothing. `GridOverlay`, `ScanLine`,
  `OrbitalRing` are decorative-only sci-fi flourishes. `index.css:178–183`
  defines `@keyframes scan-down` running 12s linear infinite on top of the
  background. The user's eye is repeatedly drawn to a line moving down the
  page that conveys no information.

## 1.2 Filler, dismissive, and reviewer-leftover copy

Strings that were written for the reviewer or as scaffolding and never
replaced with product copy.

- **F-201** `WeatherPanel.jsx:252` —
  `"Kept as a lightweight workspace signal rather than a main product feature."`
  Apologises for the feature instead of describing it.
- **F-202** `routes.js:50` — Logs route description:
  `"Fitness and meals as supporting records."` The word `"supporting"`
  pre-emptively diminishes two whole modules.
- **F-203** `SecurityPanel.jsx:46–54` — entire `"Operational Guardrails"`
  block reads as engineer-facing design rationale, not a settings panel.
  Strings include `"What should stay server-managed instead of becoming
  user-facing configuration."` and
  `"Keep this app single-user and private. The current session model matches
  that scope and should not be generalized into multi-user auth without a
  product-level change."`
- **F-204** `TelegramPanel.jsx:145–146` — footer hint says
  `"Use the CLI scripts for webhook set/delete operations in deployed HTTPS
  environments."` That is a TODO disguised as documentation. Either the UI
  does this, or the section should not promise it.
- **F-205** `WeatherPanel.jsx:147–151` — theme description prose
  (`"Switch between light and dark without affecting any synced workspace
  data."`) accompanies a section that contains zero theme controls. The actual
  toggle lives in the page header.
- **F-206** `WeatherPanel.jsx:154–165` — Shortcuts section lists `⌘K` and
  `Esc` as read-only chips. It looks like a settings panel for keybindings.
  It is not.
- **F-207** `Home.jsx:191` — error banner: `"Telemetry connection unstable.
  Some data signals may be inaccurate."` The user's app is not telemetry. The
  query failed. Say so.
- **F-208** `Tasks.jsx:545` — capture input placeholder
  `"Add a task. Try: pay rent on the 1st"` mixes the empty-state hint with
  the prompt; "Try:" reads like training-mode microcopy.

## 1.3 Dead or read-only UI dressed as settings

Sections that promise configurability but only display text.

- **F-301** Settings → Themes (`WeatherPanel.jsx:140–151`). The only theme
  control in the app is the icon button in the page header. The Workspace
  panel devotes an entire labelled section to describing the theme without
  containing a control.
- **F-302** Settings → Shortcuts (`WeatherPanel.jsx:153–165`). Read-only
  chip table of two shortcuts. Cannot be rebound. Cannot be extended. Has
  no business being a "settings" subsection.
- **F-303** Settings → Operational Guardrails (`SecurityPanel.jsx:45–57`).
  Two paragraphs of policy text. No action.
- **F-304** Settings → AI panel (`AiPanel.jsx`). Every input is `disabled`.
  The panel is a read-only readout of the backend config. The UI shape says
  "edit your AI provider"; reality says "we will tell you what the backend
  decided".
- **F-305** Settings → Telegram panel (`TelegramPanel.jsx`). Same pattern:
  four disabled fields, a read-only webhook URL, a "Check Webhook" button
  that only refetches status. Looks like a configuration form. Behaves like
  a status page.
- **F-306** Home backlog card (`FocusList.jsx`) collapses to two read-only
  "Zero …" lines when empty, with no action to add a task or pull from
  backlog. The empty state is a terminus.
- **F-307** `BuildDialog.jsx` is imported nowhere. Dead component.

## 1.4 Component drift — every page reinvents the card

There is exactly one shared card-shaped primitive, `SectionCard`. The shadcn
`<Card>` family is imported zero times. Pages that should be using
`SectionCard` hand-roll panels instead, often inconsistently within the same
file.

- **F-401** `frontend/src/components/ui/card.jsx` (Card, CardHeader,
  CardTitle, CardDescription, CardContent) — zero call sites. Dead vocabulary.
- **F-402** Hand-rolled card containers in core pages:
  - `Inbox.jsx:234` — `rounded-2xl border border-border/60 bg-background/80
    px-5 py-4`
  - `Inbox.jsx:285` — `rounded-xl border border-border/60 bg-background/70
    px-4 py-3`
  - `Review.jsx:126,147,185,210` — repeats of `rounded-xl bg-background/70
    border border-border/60`
- **F-403** Dashboard components define their own outer panel each:
  `CommandSurface`, `TriageQueue`, `NotesTimeline`, `SignalsPanel`,
  `ActionStrip` all roll their own border/background/shadow combinations.
- **F-404** `pages/home/InboxCard.jsx`, `WeeklySpendCard.jsx`,
  `WorkoutsCard.jsx` are pass-through `{children}` wrappers. They are not
  cards. The name lies.
- **F-405** Radii are arbitrary across modules — `rounded-xl` (30
  occurrences), `rounded-md` (25), `rounded-2xl` (11), `rounded-lg` (10),
  `rounded-sm` (6), `rounded-none` (16). For the same role (a card) the
  codebase picks `rounded-xl`, `rounded-2xl`, and `rounded-none`
  interchangeably.
- **F-406** Shadow values are ad hoc. `dialog.jsx:27`, `SectionCard.jsx`
  ship custom rgba shadows hard-coded outside the token system. `index.css`
  exposes `surface-panel` with `shadow-sm` but most callers do not use it.
- **F-407** Around 23 hand-rolled buttons exist in modules (Notes, Tasks,
  Finance, Fitness) using `inline-flex h-10 items-center justify-center
  rounded-md border…` instead of importing the `<Button>` primitive that
  already covers this exact role.
- **F-408** `select.jsx` ships `rounded-2xl` while `input.jsx` ships
  `rounded-md`. Adjacent fields in the same form get different corner radii.
- **F-409** Badge / chip patterns are reinvented at the call site at least
  eight times (Finance, Fitness, MealPlanList, settings StatusChip in
  `shared.jsx`, dashboard pills). No `<Badge>` primitive exists.
- **F-410** Repeated "table header" pattern (`h-11 px-4 border-b-2
  border-border/80 font-medium text-muted-foreground`) appears across Tasks,
  Finance, Fitness, Meals tables. No `<TableHeader>` primitive.
- **F-411** Repeated "date-group header" pattern
  (`border-b border-border/50 bg-muted/30 text-xs font-semibold uppercase
  tracking-[0.12em]`) in `TransactionList.jsx:68–71`, `Fitness.jsx:299–302`,
  `MealPlanList.jsx:91–96`.
- **F-412** Repeated "hover-reveal row actions" pattern (`opacity-0
  group-hover:opacity-100`) in `Notes.jsx:342–381`, `Fitness.jsx:326`,
  `TransactionList.jsx:97`, `MealPlanList.jsx:76`. Each call site has its
  own variant.

## 1.5 Token leakage — values that should come from the theme

The CSS variables in `index.css` define a coherent palette
(`--background`, `--foreground`, `--primary`, `--accent`, etc.). Many call
sites bypass them.

- **F-501** Hard-coded Tailwind palette colors (~15 hits):
  `bg-slate-950/35` (Sidebar.jsx:131), `bg-red-50`, `bg-red-900/20`,
  `bg-emerald-500/10`, `bg-amber-500`, `bg-blue-100`, `bg-orange-100`,
  `bg-amber-100` — Fitness, MealPlanList, toast.jsx, others.
- **F-502** Arbitrary text sizes via `text-[Npx]` (51 occurrences),
  concentrated in the dashboard HUD. `text-[9px]`, `text-[10px]`,
  `text-[11px]` exist outside the type scale.
- **F-503** Arbitrary `tracking-[…]` values (79 occurrences) — a mix of
  named (`tracking-widest`, `tracking-wide`) and arbitrary
  (`tracking-[0.12em]`, `tracking-[0.14em]`, `tracking-[0.16em]`,
  `tracking-[0.2em]`).
- **F-504** Custom shadows in dialog.jsx, SectionCard, Sidebar.jsx that
  bake rgba constants into class names — no token references.
- **F-505** `font-data`, `font-display`, `font-mono` referenced 52 times.
  `font-data` (uppercase mono variant) dominates the dashboard and leaks
  outside it (e.g. settings StatusChip implies it).
- **F-506** 52 uses of `uppercase`. The HUD pattern (`font-data
  uppercase tracking-widest text-primary/70`) is the most common label
  style on Home. It is also wrong for a productivity app.

## 1.6 Inconsistent interactions — the same action, two ways

- **F-601** Delete confirmation: Tasks uses `DeleteConfirmDialog`
  (`Tasks.jsx`). Notes uses `DeleteConfirmDialog`. Finance uses
  `DeleteConfirmDialog`. Fitness uses a `window.confirm()` browser modal
  (`Fitness.jsx`, see `handleDelete`). Three of four use the dialog, one
  doesn't.
- **F-602** Mutation strategy: Tasks does full optimistic snapshot/rollback
  (`Tasks.jsx:318–336`). Finance refetches via `fetchData()` after every
  save (`Finance.jsx:263`). Notes refetches via `invalidateNotes`
  (`Notes.jsx:162`). Fitness does raw `apiFetch` then `fetchWorkouts()`
  without React Query (`Fitness.jsx:170`). Four pages, four conventions.
- **F-603** Capture entry points: Home has a `CaptureStrip`, a
  `CommandSurface` button, a `UniversalCaptureDialog`, and the global
  `CommandPalette`. Tasks has its own inline capture input
  (`Tasks.jsx:545`). Notes has its own create-note button. There is no
  single "capture" gesture; there are five.
- **F-604** Loading states split between `<Loader2 spin>` (Notes:414,
  Tasks:588, Home:179, Inbox:195) and inline skeletons (Finance:437,
  Meals:229, Fitness:236). Same app, two patterns, no rule for which to
  use.
- **F-605** Empty states split between centered `<EmptyState>` (Notes,
  Tasks, Finance, Meals, Fitness lists) and bespoke dashed-border boxes
  (TriageQueue:115, NotesTimeline:101, ActionStrip:44). Identical purpose,
  different look.
- **F-606** Settings tabs: `SETTINGS_SECTIONS` is `[Workspace, Core,
  Backups, Integrations, Security]` (`settings/constants.js:20`). The
  "Workspace" tab is actually the WeatherPanel. A user looking for theme
  or shortcuts will find them under Workspace, not Core.
- **F-607** `Settings.jsx:18` puts the segmented section selector and a
  "Toggle Theme" button in the same `actions` slot of the page header. The
  segmented control is page navigation; the button is a global control.
  Mixed responsibilities in one strip.

## 1.7 Information architecture — the wrong thing is loud

- **F-701** Home wastes the most prominent slot on `CommandSurface`, which
  is mostly a clock plus a "SYS.ONLINE" badge plus four icon buttons. The
  user's actual three priorities (priorityTask, dueToday count, signal
  bar) live below the fold of the hero.
- **F-702** Sidebar order is `Today / Inbox / Tasks / Notes / Review /
  Finance / Logs / Settings` (`routes.js`). Inbox sits above Tasks
  although Tasks is the daily-driver page. Review sits between Notes and
  Finance although it is a weekly action, not a daily one.
- **F-703** "Logs" combines Fitness and Meals via two `Navigate` redirects
  (`App.jsx:33–34`) and a `?tab=` query parameter. Two unrelated modules
  sharing one route entry hides Meals behind Fitness.
- **F-704** Settings → Integrations renders AI + Telegram as side-by-side
  cards in a 0.95fr/1.05fr grid (`Settings.jsx:24`). Both panels are
  read-only status displays; granting them equal real estate to the
  Backups panel (which is actually interactive) misleads the user.
- **F-705** Finance overview, transactions, categories, and recurring are
  one page with internal `SegmentedControl`. The recurring-transactions
  form sits inline in the same scroll as the transactions list, and its
  rule field placeholder `"monthly:1@09:00"` (`Finance.jsx:467`) is the
  only documentation of the syntax. A power user would not know it
  existed; a casual user cannot use it.
- **F-706** Tasks tabs (`Today / Upcoming / Done / All`) are first-class.
  But the page also has a "backlog archive" disclosure
  (`FocusList.jsx:73`) on Home that shows none of those tabs and only a
  read-only count. The same data exists in three IA shapes.

## 1.8 Perceived performance — TanStack is fine, the page isn't

- **F-801** Home renders a full-page centered `Loader2` spinner with
  `"Initializing System..."` until the entire dashboard payload arrives
  (`Home.jsx:178–184`). No skeleton, no progressive render. The page
  looks broken for the entire round-trip.
- **F-802** Notes (`Notes.jsx:414`) and Tasks (`Tasks.jsx:588`) do the
  same — a centered spinner blocks the whole page until first paint.
- **F-803** Notes and Finance both `invalidateQueries` / refetch after
  every mutation. Notes shows a brief empty list between the mutation
  and the refetch.
- **F-804** Fitness does not use React Query at all (`Fitness.jsx`); it
  manages state with `useState` + raw fetch. The page flashes the empty
  state on every save, since the optimistic write isn't there.
- **F-805** Code splitting is route-level only (`App.jsx:7–15` `lazy()`).
  No further splitting on heavy modules: the rich editor (TipTap with
  StarterKit, Underline, Placeholder) is imported eagerly inside
  `ui/rich-editor.jsx`, pulled in on the Notes route, Home route (via
  `UniversalCaptureDialog`), and any other route that opens the
  capture dialog.
- **F-806** Recharts is loaded eagerly from Finance overview. There is
  no route-level data prefetch — the user lands on Finance, sees the
  skeleton, then waits for Recharts + the data.
- **F-807** `framer-motion` runs `AnimatePresence` on every route
  transition (`Layout.jsx:90–101`) with a 150ms `opacity/y` animation.
  On cold loads this animates an empty container before content paints.
- **F-808** `index.css:178–217` declares always-on animations
  (`scan-down 12s linear infinite`, `orbital-rotate 60s linear infinite`,
  `glow-pulse 4s infinite`). They wake the GPU compositor permanently
  while the user is reading their tasks.

## 1.9 Accessibility floor (non-exhaustive)

- **F-901** Dashboard status uses color-only signalling: bar fill
  switches between `bg-destructive` and `bg-primary` for CRITICAL /
  NOMINAL in `SignalsPanel.jsx:228–231` with no `aria-live`, no text-only
  fallback alongside the colored bar.
- **F-902** Buttons inside `CommandSurface`, `CaptureStrip`,
  `TriageQueue`, `NotesTimeline` rely on hover styles only — no
  `focus-visible:ring` modifier classes. Keyboard users see no focus.
- **F-903** `NotesTimeline.jsx:77–84` "Access Records" link has no
  `aria-label`; the inner `<ArrowRight aria-hidden>` is the only icon
  and the link text is just a heading word.
- **F-904** The decorative `GridOverlay`, `ScanLine`, `OrbitalRing` are
  correctly `aria-hidden`, but `animate-pulse` is used on multiple
  status dots without respecting `prefers-reduced-motion` at the call
  site (only `index.css` global keyframes are gated).
- **F-905** `dialog.jsx` close button is icon-only; in some dialog
  usages no visible heading is paired with `DialogTitle`, causing
  screen-reader confusion. Audit on a per-call basis during MU1.

## 1.10 Adjacent observations (not in scope, recorded)

- **A-1** `BuildDialog.jsx` is dead code. Delete only after milestone
  MU6 since it sits next to live Finance dialogs.
- **A-2** `useAuth().logout` is invoked from the header logout button
  with no confirmation. Misclick risk on touch. Minor.
- **A-3** The native `window.confirm` in `Fitness.jsx` is a
  non-UI inconsistency that overlaps with F-601 — the fix is the same.
- **A-4** The CommandPalette routes to features by data attributes
  (`data-command-route`, `data-command-action`) parsed at runtime — not
  a UI issue, but a fragile coupling worth a follow-up plan.

---

# PHASE 2 — TARGET-STATE DESIGN

## 2.1 What we are designing for

YeneDesk is a single-user, dense, daily-driver productivity app: tasks,
notes, finance, fitness, meals, journaling, weekly review. The interface
should feel like a workshop, not a marketing site and not a tactical
console. The target is:

- **Calm.** No constantly animating chrome. No scan-lines, orbitals, glow
  pulses on idle.
- **Compact.** 4px base unit, comfortable line-heights, dense tables. A
  user with 60 tasks should see them, not be invited to "Awaiting
  directive".
- **Confident.** One accent, one type pair, one card vocabulary. Cards do
  not change radius across modules. Headings do not change font across
  pages.
- **Honest.** Settings panels only exist where the user can change
  something. Read-only readouts go in a status strip. Status copy says
  what failed, not "telemetry unstable".

## 2.2 Token system (`frontend/src/index.css` + `tailwind.config.js`)

The token shape that exists today is correct: HSL CSS variables consumed
by Tailwind through `colors`, `borderRadius`, etc. We keep the shape,
narrow the values, name them honestly, and remove the HUD palette.

### Color tokens (light theme; dark mirrors)

```css
:root {
  /* Surfaces */
  --background:        42 22% 97%;     /* paper, slightly warm */
  --surface:           0  0% 100%;     /* card */
  --surface-muted:     36 14% 94%;     /* secondary surface */
  --surface-sunken:    36 14% 90%;     /* inputs, sunken regions */

  /* Text */
  --foreground:        220 28% 12%;
  --foreground-muted:  220 12% 38%;
  --foreground-subtle: 220 10% 56%;

  /* Lines */
  --border:            32 14% 86%;
  --border-strong:     32 14% 74%;
  --ring:              190 70% 38%;

  /* Single brand accent — keep the existing teal */
  --accent:            190 70% 38%;
  --accent-foreground: 0 0% 100%;
  --accent-soft:       190 70% 94%;    /* hover / selected bg */

  /* Semantic */
  --success:           150 55% 35%;
  --warning:           36 90% 45%;
  --danger:            0 65% 48%;
}
```

Removed: `--accent-cyan`, `--accent-glow`, `--command-surface`,
`--grid-line`, `--surface-elevated`. The dashboard's HUD doesn't need a
private palette.

### Type scale

One UI sans (Inter), one display sans (Geist or system fallback), one
mono (JetBrains Mono) reserved for **numeric / date / shortcut tokens
only**. No more `font-data` everywhere.

```
--text-caption:    11px / 1.40 / +0em
--text-label:      12px / 1.40 / +0em
--text-body-sm:    13px / 1.45 / -0.005em
--text-body:       14px / 1.50 / -0.005em
--text-subhead:    16px / 1.35 / -0.01em
--text-heading-sm: 20px / 1.25 / -0.015em
--text-heading:    24px / 1.20 / -0.02em
--text-heading-lg: 32px / 1.15 / -0.022em
--text-display:    44px / 1.08 / -0.025em
```

Numeric / data uses the same `--text-body` size but with
`font-variant-numeric: tabular-nums` and mono family.

### Spacing & shape

```
--space-1:  4px
--space-2:  8px
--space-3:  12px
--space-4:  16px
--space-5:  20px
--space-6:  24px
--space-8:  32px
--space-10: 40px
--space-12: 48px

--radius-sm:   6px   /* chips, status dots */
--radius-md:   8px   /* inputs, buttons */
--radius-lg:   12px  /* cards, dialogs */
--radius-pill: 9999px /* segmented controls, status pills */
```

One card radius (12px). One button radius (8px). One pill (9999px).
Everything else collapses to those three.

### Shadows

Two shadows. The Column-inspired hairline + tiny drop is the default;
the deeper drop is reserved for dialogs and floating popovers.

```
--shadow-card:   0 1px 2px hsl(220 20% 10% / 0.04),
                 inset 0 0 0 1px hsl(var(--border));
--shadow-pop:    0 12px 32px -16px hsl(220 30% 10% / 0.18),
                 0 2px 4px hsl(220 20% 10% / 0.04);
```

### Motion

`120ms ease-out` for state changes. `180ms ease-out` for dialog enter.
`prefers-reduced-motion` zeroes all transitions. No infinite animations
on idle chrome.

## 2.3 Component vocabulary

Twelve primitives. Every page imports from this set; no page hand-rolls
a card. Inspirations: density and primitives from DESIGN2 (Seline),
hairline + inset shadow from DESIGN3 (Column), button shape and
restraint from DESIGN1 (Monad) — but **not** Monad's pill buttons, since
this app needs dense data cards, not marketing CTAs.

| Primitive             | Path                                          | Replaces                                                |
| --------------------- | --------------------------------------------- | ------------------------------------------------------- |
| `Surface`             | `components/ui/surface.jsx`                   | the `surface-panel` CSS class + ad-hoc wrappers (F-403) |
| `Card`                | `components/ui/card.jsx` (rewritten)          | hand-rolled `rounded-xl border bg-...` (F-402)          |
| `SectionHeader`       | `components/ui/section-header.jsx`            | inline title+description+actions rows                   |
| `PageHeader`          | `components/app/PageHeader.jsx` (kept)        | —                                                       |
| `Button`              | `components/ui/button.jsx` (variants pruned)  | 23 hand-rolled buttons (F-407)                          |
| `IconButton`          | `components/ui/icon-button.jsx`               | ad-hoc `<button><Icon/></button>` patterns              |
| `Field` + `Label`     | `components/ui/field.jsx`                     | ad-hoc `<Label/><Input/><hint/>` stacks                 |
| `Input` / `Textarea` / `Select` (radii unified) | existing files | F-408                                                   |
| `Dialog` / `Drawer`   | `components/ui/dialog.jsx` (kept) + new Drawer | side-panel use cases (Finance recurring, Notes editor)  |
| `ListRow`             | `components/ui/list-row.jsx`                  | row patterns in Notes/Tasks/Finance/Fitness (F-412)     |
| `TableShell` + `TableHeader` + `DateGroupHeader` | `components/ui/table.jsx` | F-410, F-411                                            |
| `Badge`               | `components/ui/badge.jsx`                     | 8+ chip patterns + `StatusChip` (F-409)                 |
| `StatusDot`           | `components/ui/status-dot.jsx`                | pulsing HUD dots                                        |
| `EmptyState`          | `components/app/EmptyState.jsx` (kept, copy-rewrites) | bespoke dashed boxes (F-605)                            |
| `Skeleton`            | `components/ui/skeleton.jsx`                  | `animate-pulse div` ad-hoc skeletons (F-604)            |
| `Toolbar`             | `components/ui/toolbar.jsx`                   | mixed page-header actions strips (F-607)                |
| `CommandPalette`      | existing (kept)                               | —                                                       |

API sketches:

```jsx
// Card — the only way to render a card-shaped block in the app.
<Card>
  <Card.Header>
    <Card.Title>Today</Card.Title>
    <Card.Description>Due before midnight.</Card.Description>
    <Card.Actions>
      <Button variant="ghost" size="sm">View all</Button>
    </Card.Actions>
  </Card.Header>
  <Card.Body>{children}</Card.Body>
</Card>

// ListRow — for every row in every list.
<ListRow
  leading={<StatusDot tone="accent" />}
  title="Pay rent"
  meta="Due Friday · Recurring"
  trailing={<IconButton icon={MoreHorizontal} aria-label="Row actions" />}
  onClick={openTask}
/>

// Badge tones: accent, neutral, success, warning, danger.
<Badge tone="warning">Pending</Badge>

// EmptyState — never dashed. Subtle title + product copy.
<EmptyState
  title="Nothing in your inbox."
  description="Telegram captures appear here for confirmation."
  action={<Button>Send a test message</Button>}
/>
```

Removed entirely: `GridOverlay`, `ScanLine`, `OrbitalRing`,
`SignalReadout` (the HUD half — its data role is absorbed into
`StatStrip`), the `InboxCard`/`WeeklySpendCard`/`WorkoutsCard`
pass-through wrappers (F-404).

Kept and re-used: `SegmentedControl`, `StatStrip`,
`DeleteConfirmDialog`, `DiscardChangesDialog`, `CommandPalette`,
`PageHeader`.

## 2.4 Page-by-page redesigns

### Today (`pages/Home.jsx`)

Replace the `CommandSurface` HUD hero with a three-band layout:

1. **Greeting + day band** — single line, `text-heading`. Date, weather
   chip, weekly review CTA on the right. No clock-by-the-second timer.
2. **Three priority cards** — `Card` x3 in a 12-col grid: Today's tasks,
   Inbox to review, Recent journal/notes. Each card has its own
   `Card.Header` and a `ListRow` body.
3. **Signal strip** — `StatStrip` with four metrics: tasks due today,
   inbox pending, spend this week, last workout. Plain numbers, mono
   for the number itself, label in body sans. No "CRITICAL" / "NOMINAL".

Capture lives in a single floating button bottom-right that opens the
`UniversalCaptureDialog`. Remove `CaptureStrip`. Remove
`ActionStrip`. Remove `ScanLine`, `GridOverlay`, `OrbitalRing` from
the page render tree.

Loading state: render the three cards as `<Skeleton>` rows immediately
on mount; fill in as data arrives. No "Initializing System".

Inspiration mapping: card grid + signal strip from DESIGN2 (Seline
dashboard band). Card hairline + inset shadow from DESIGN3 (Column
feature card).

### Inbox (`pages/Inbox.jsx`)

Two-column shell on desktop, stacked on mobile. Left: `SectionHeader` +
`ListRow` list of pending ingestions (current `Inbox.jsx:234`-style
divs collapsed to `ListRow`). Right: detail pane for the selected
ingestion (today this is the inline preview at `Inbox.jsx:279`,
extracted). Recent activity (`Inbox.jsx:285`) becomes a collapsible
`Card` below the list. Empty state copy: see §2.5.

### Tasks (`pages/Tasks.jsx` → `modules/Tasks.jsx`)

Keep the four-tab `SegmentedControl`. Replace each section's hand-rolled
article cards with `ListRow`. Move the inline capture input into the
page `Toolbar` (one row above the segmented control). Keep optimistic
mutations — they are the gold standard the rest of the app should
follow.

### Notes (`modules/Notes.jsx`)

Two-pane: list on the left, editor on the right (mobile collapses to
list-only with a drawer for the editor). Replace the per-note hand-roll
card (`Notes.jsx:342–381`) with a vertical `ListRow` variant. The
RichEditor stays as-is but is lazy-imported by route (see F-805 fix).
Empty state per filter (no notes / no journal / no matches) keeps the
three current variants with rewritten copy.

### Review (`pages/Review.jsx`)

Stays as a single scrollable page of five `SectionCard` blocks. Replace
the inline `rounded-xl bg-background/70 border border-border/60` rows
(`Review.jsx:126,147,185,210`) with `ListRow`. Empty-state copy per
block rewritten (F-201..F-208 sweep).

### Finance (`modules/Finance.jsx`)

Keep the four-tab structure. Pull the recurring-transactions form out of
the inline scroll and into a `Drawer` opened from a "+ Recurring" button
in the Recurring tab toolbar. Replace the cryptic placeholder
`"monthly:1@09:00"` (F-705) with a structured form: frequency select +
day-of-month / day-of-week select + time picker. The string is built on
submit, not typed. `FinanceOverview` charts (Recharts) lazy-imported.

### Logs (`pages/Logs.jsx`) — Fitness + Meals

Split. The `?tab=` redirect (F-703) is replaced by two top-level routes,
`/fitness` and `/meals`, both in the sidebar. Logs becomes a redirect
back to whichever the user last visited. Each gets its own page with
its own `PageHeader`. Fitness adopts React Query (close F-602/F-804)
and adopts `DeleteConfirmDialog` (close F-601).

### Settings (`pages/Settings.jsx`)

Five tabs become four: `Workspace / Core / Backups / Integrations`. The
old `Security` tab collapses into `Workspace` as a "Session" subsection
(`SecurityPanel.jsx:11–43` keep, the "Operational Guardrails" block is
deleted — F-303).

The `Workspace` tab is restructured:

- **Appearance** — one row, theme toggle (light / dark / system), no
  prose. The page-header `Toggle Theme` button is removed (F-607); the
  control lives in Settings only.
- **Location** — weather city search + saved coordinates. Keep
  `WeatherPanel`'s working form. Drop the footer line F-201.
- **Shortcuts** — moved out of Settings entirely. Becomes a help dialog
  triggered from `?` in the global command palette. (F-302 fix.)
- **Session** — the working contents of `SecurityPanel`. Status pill +
  "Sign out everywhere" action.

`AI` and `Telegram` panels stop pretending to be forms. They become
**read-only Status pages** with one CTA each ("Refresh status",
"Re-check webhook"). All disabled inputs are removed and replaced by
labeled status rows in a `<dl>` (description list). The page header
makes it explicit: "Configured via environment. Refresh to re-check."
F-204's CLI-script footer is removed; if the user needs the CLI, the
docs link goes in the empty-state.

`Backups` keeps its current form; no change beyond primitive swaps.

### Login (`pages/Login.jsx`)

Restyle with new tokens. Keep the layout. Replace `"Checking session…"`
with the page-level `<Skeleton>` shell instead of plain text.

### Logs page after split

Delete. The redirect routes in `App.jsx:33–34` are removed.

## 2.5 Microcopy rewrite

Every flagged string, old → new. Rationale only where the swap is not
self-evident.

| File:Line | Old | New |
| --- | --- | --- |
| `Home.jsx:181` | `Initializing System...` | (removed — replaced by `<Skeleton>` shell, no text) |
| `Home.jsx:191` (error banner) | `Telemetry connection unstable. Some data signals may be inaccurate.` | `Couldn't load your dashboard. Showing the last good copy.` |
| `CommandSurface.jsx:93` | `SYS.ONLINE` | (removed — status pill deleted) |
| `CommandSurface.jsx:149` | `Awaiting directive.` | `Nothing on the schedule yet. Add a task to get started.` |
| `CommandSurface.jsx:133,169` | `Primary Target`, `Active Operations` | `Next up`, `Today` |
| `SignalsPanel.jsx:165` | `Capital Outflow`, `Physical Telemetry`, `Nutritional Grid`, `Ingestion Queue` | `Spend (7d)`, `Workouts (7d)`, `Meals (7d)`, `Inbox` |
| `SignalsPanel.jsx:223` | `CRITICAL` / `NOMINAL` | `Behind` / `On track` (and add a non-color label always) |
| `SignalsPanel.jsx:100` | `// NO TELEMETRY DATA` | `No data yet.` |
| `TriageQueue.jsx:119` | `Zero items detected. Queue nominal.` | `Inbox is clear.` |
| `NotesTimeline.jsx:75` | `Memory Bank` | `Recent notes` |
| `NotesTimeline.jsx:82` | `Access Records` | `View all notes` |
| `NotesTimeline.jsx:104` | `Memory Bank empty. Awaiting input.` | `No notes yet. Capture one from anywhere with ⌘K.` |
| `ActionStrip.jsx:47` | `NO ACTIVE OPERATIONS. RUNWAY CLEAR.` | (component removed) |
| `FocusList.jsx:92` | `Zero deferred tasks.` | `Nothing in the backlog.` |
| `FocusList.jsx:99` | `Zero completed tasks logged.` | `Nothing completed yet today.` |
| `QuickActions.jsx:74` | `Execute direct input sequence` | `Add` |
| `QuickActions.jsx:98` | `Execute Data Block` | `Save note` |
| `QuickActions.jsx:115` | `JOURNAL_TITLE`, `NOTE_TITLE` | `Title (optional)` |
| `QuickActions.jsx:130` | `Execute Save` | `Save` |
| `QuickActions.jsx:144` | `INPUT QUERY PARAMETERS` | `Ask your desk` |
| `QuickActions.jsx:155` | `Process Query` | `Ask` (verb), `Cancel` for the abort button |
| `QuickActions.jsx:Abort` | `Abort` | `Cancel` |
| `WeatherPanel.jsx:252` | `Kept as a lightweight workspace signal rather than a main product feature.` | (removed) |
| `WeatherPanel.jsx:147–151` (theme description) | `Switch between light and dark without affecting any synced workspace data.` | (removed — replaced by a one-line label "Theme" + control) |
| `WeatherPanel.jsx:154–165` (Shortcuts) | (entire block) | (removed — moved to the global `?` help dialog) |
| `routes.js:50` | `Fitness and meals as supporting records.` | `Workouts and meals you log.` |
| `routes.js:50` title | `Logs` | (route removed; split into `Fitness` and `Meals` with one-line descriptions) |
| `SecurityPanel.jsx:45–57` (Operational Guardrails) | (entire section) | (removed) |
| `SecurityPanel.jsx:39` | `Browser access is protected by a server-issued admin session. Keep \`ADMIN_PASSWORD\` and \`SESSION_SECRET\` managed in the backend environment.` | `Sign-in is protected by an admin session set in the server environment.` |
| `TelegramPanel.jsx:145–146` | `Use the CLI scripts for webhook set/delete operations in deployed HTTPS environments.` | (removed; if discoverability matters, link to docs from the EmptyState) |
| `AiPanel.jsx:31` | `Configured` / `Needs setup` | `Connected` / `Not connected` |
| `AiPanel.jsx:57` | `Managed server-side only. Configure the provider key in the backend environment.` | `Set in the server environment.` |
| `AiPanel.jsx:68` | `Set AI_MODEL in the backend environment or app_settings table.` | `Model is set on the server.` |
| `AiPanel.jsx:78` | `Provider default unless AI_BASE_URL is configured.` | `Falls back to the provider default.` |
| `AiPanel.jsx:83` | `Set the missing backend environment value to enable AI parsing.` | `Set the missing value on the server to enable AI parsing.` |
| `Tasks.jsx:545` | `Add a task. Try: pay rent on the 1st` | `Add a task — e.g. "pay rent on the 1st"` |
| `Finance.jsx:467` placeholder | `monthly:1@09:00` | (placeholder removed; structured form replaces it) |
| `Notes.jsx:550` | `Short title, easy-to-scan body.` | `Title and body. The title is optional.` |
| `Finance.jsx:14` | `Transactions update the overview charts and category totals.` | `Saved transactions show up in the overview and category totals.` |
| `Meals.jsx:15` | `Use plans to anchor recipes to the days you intend to cook them.` | `Plan a recipe on a specific day.` |
| `RecipeDialog.jsx:14` | `Keep the recipe clear enough to follow without extra cleanup later.` | `Save a recipe you can follow next time.` |
| `Review.jsx:22` | `No preview available.` | `Nothing to preview here.` |
| `Review.jsx:136` | `No carryover items are waiting on you right now.` | `Nothing carried over.` |
| `Review.jsx:156` | `Nothing in the recent set is currently marked complete.` | `Nothing completed this week.` |
| `Review.jsx:173` | `No notes or journal entries were updated this week.` | `No notes this week.` |
| `Review.jsx:196` | `No workouts were logged this week.` | `No workouts this week.` |
| `Review.jsx:217` | `No transactions landed this week.` | `No transactions this week.` |
| `Review.jsx:233` | `No meal plans were scheduled for this week.` | `No meals planned this week.` |

Style rules going forward:

- No `uppercase` outside `Badge` and date-group headers.
- No HUD jargon: ban these substrings in `frontend/src/`:
  `lightweight`, `telemetry`, `nominal`, `directive`, `runway`,
  `ingestion queue`, `memory bank`, `sys.online`, `initializing system`,
  `awaiting`, `execute`, `abort` (in user-facing strings), `supporting
  record`, `kept as`.
- No code-comment syntax in user-facing strings (`// ...`, `[…]`).
- Empty states never apologise for the feature.

## 2.6 Performance posture

- **Loading rule:** every page mounts with its `<Skeleton>` shell in the
  exact shape of the final layout. Spinners only inside row-level
  actions (a button while a mutation runs). No full-page spinners.
- **Optimistic mutation rule:** every list mutation in Notes, Tasks,
  Finance, Fitness, Meals updates the cache before the network round
  trip. Errors roll back and toast.
- **Query invalidation rule:** prefer `setQueryData` to apply the
  optimistic result; reserve `invalidateQueries` for cross-list effects
  (e.g. a task confirm changes Inbox + Tasks + Home).
- **Code-split rule:** every page already lazy-loaded at the route. Two
  more split points: `RichEditor` (`ui/rich-editor.jsx`) becomes a
  `lazy()` dynamic import — only loaded when a capture or note editor
  opens; Recharts in `FinanceOverview` becomes a `lazy()` import gated
  on the Finance overview tab.
- **Animation rule:** no infinite background animations. The
  `scan-down`, `orbital-rotate`, `glow-pulse` keyframes in
  `index.css:181–217` are deleted alongside their consuming components.
  Route transitions stay (`AnimatePresence`) but drop from 150ms to
  120ms.
- **Targets (Home route, cold load on a throttled 4G profile):**
  - Time-to-first-meaningful-paint (skeleton rendered): < 600ms.
  - Time-to-interactive (cards filled, no spinner): < 1.5s.
  - JS bundle for Home route: < 220 KB gzipped (currently ~340 KB; the
    `framer-motion` keep, the HUD components and Recharts off-route).

## 2.7 Inspiration mapping

| Design choice | Source | What we take |
| --- | --- | --- |
| Compact 4px base, dense data rows | DESIGN2 (Seline) | Density, line-heights, spacing scale shape. |
| Single accent color used sparingly | DESIGN2 + DESIGN3 | One brand accent (`#3ba6f1` analogue → our teal). No glow. |
| Hairline + inset 1px card shadow | DESIGN3 (Column) | `--shadow-card` value. |
| 12px card radius, 8px button radius | midpoint of DESIGN3 (8px) + DESIGN2 (10–16px) | Three radii total, named. |
| Mono only for numbers/dates/keys | DESIGN3 (SFMono usage) | JetBrains Mono in `.font-data` is allowed for tabular data only. |
| Restrained empty-state copy | DESIGN1 (Monad's do/don'ts: avoid "dense or cluttered layouts; prioritize ample whitespace") | Product-voiced strings, no apology, no jargon. |
| Sidebar + dense data app shell | DESIGN2 (Seline) | The shell stays close to today's layout, just calmer. |
| **Rejected** from DESIGN1 (Monad): 40px radii, 80px display type, ABC Diatype Mono everywhere, Atmosphere Wash card backgrounds. | — | This is a productivity app, not a marketing page. |
| **Rejected** from DESIGN3 (Column): saturated orange CTA, blueprint dotted backgrounds, deep plum accent. | — | We already have a teal brand. One accent is enough. |

---

# PHASE 3 — TASK PLAN

Tasks numbered `T-U001..T-U054`. Each task names files, lists concrete
steps, and ends with one verifiable goal. Order leaves the app
shippable at every milestone.

## Milestone MU0 — Tokens + primitives (foundation, no visible change)

Effort: ~6 agent-hours.

- **T-U001 — Rewrite token definitions.**
  - Files: `frontend/src/index.css`, `frontend/tailwind.config.js`.
  - Replace `:root` block per §2.2. Remove `--accent-cyan`,
    `--accent-glow`, `--surface-elevated`, `--grid-line`,
    `--command-surface`. Add `--surface`, `--surface-muted`,
    `--surface-sunken`, `--foreground-muted`, `--foreground-subtle`,
    `--border-strong`, `--accent-soft`, `--success`, `--warning`,
    `--danger`.
  - Verifiable: `grep -rn "accent-cyan\|accent-glow\|grid-line\|command-surface\|surface-elevated" frontend/src` returns 0.

- **T-U002 — Add `--shadow-card` and `--shadow-pop`; delete ad-hoc shadows.**
  - Files: `index.css`, `components/ui/dialog.jsx`, `components/app/SectionCard.jsx`, `components/Sidebar.jsx`.
  - Replace inline rgba shadow values with `box-shadow: var(--shadow-card)` / `var(--shadow-pop)`.
  - Verifiable: `grep -rn "shadow-\[" frontend/src/components` returns 0.

- **T-U003 — Delete idle background animations.**
  - Files: `index.css` (remove `scan-down`, `orbital-rotate`, `glow-pulse` keyframes + utilities); `components/dashboard/ScanLine.jsx`, `GridOverlay.jsx`, `OrbitalRing.jsx` (delete).
  - Verifiable: `grep -rn "animate-scan-down\|animate-orbital\|animate-glow-pulse" frontend/src` returns 0.

- **T-U004 — Unify radii on inputs / selects / buttons.**
  - Files: `components/ui/input.jsx`, `components/ui/select.jsx`, `components/ui/textarea.jsx`, `components/ui/button.jsx`.
  - Force `rounded-md` (8px) on inputs/selects/textareas/buttons. Drop `rounded-2xl` from `select.jsx`.
  - Verifiable: `grep -rn "rounded-2xl" frontend/src/components/ui` returns 0.

- **T-U005 — Add `Surface` primitive.**
  - File: new `frontend/src/components/ui/surface.jsx`.
  - Variants: `default`, `muted`, `sunken`. Replaces the `surface-panel` / `surface-muted` CSS classes.
  - Verifiable: `Surface` exists and re-exports the three variants; lint passes.

- **T-U006 — Rewrite `Card` to compound (Card / Card.Header / Card.Title / Card.Description / Card.Actions / Card.Body).**
  - File: `components/ui/card.jsx`.
  - Verifiable: `import { Card } from '@/components/ui/card'` is callable as `<Card><Card.Header><Card.Title>…` in a unit test.

- **T-U007 — Add `Badge` primitive (tones: neutral, accent, success, warning, danger).**
  - File: new `frontend/src/components/ui/badge.jsx`.
  - Verifiable: imported from `components/ui/badge.jsx` in a smoke test.

- **T-U008 — Add `StatusDot` primitive.**
  - File: new `frontend/src/components/ui/status-dot.jsx`.
  - Verifiable: smoke test renders the three tones without errors.

- **T-U009 — Add `Skeleton` primitive.**
  - File: new `frontend/src/components/ui/skeleton.jsx`.
  - Verifiable: smoke test renders without errors.

- **T-U010 — Add `ListRow` primitive.**
  - File: new `frontend/src/components/ui/list-row.jsx`.
  - Props: `leading`, `title`, `subtitle`, `meta`, `trailing`, `onClick`, `selected`.
  - Verifiable: smoke test asserts the leading/title/meta/trailing slots render.

- **T-U011 — Add `IconButton` primitive.**
  - File: new `frontend/src/components/ui/icon-button.jsx`.
  - Verifiable: smoke test asserts `aria-label` required and focus-visible ring.

- **T-U012 — Add `Field` primitive (Label + control + hint + error).**
  - File: new `frontend/src/components/ui/field.jsx`.
  - Verifiable: smoke test renders label/input/hint in correct DOM order.

- **T-U013 — Add `TableShell` + `TableHeader` + `DateGroupHeader` primitives.**
  - File: new `frontend/src/components/ui/table.jsx`.
  - Verifiable: smoke test renders the three components composed.

- **T-U014 — Add `Toolbar` primitive.**
  - File: new `frontend/src/components/ui/toolbar.jsx`.
  - Verifiable: smoke test renders left/center/right slots.

- **T-U015 — Add `Drawer` primitive (side-panel variant of Radix Dialog).**
  - File: new `frontend/src/components/ui/drawer.jsx`.
  - Verifiable: smoke test asserts it opens to a right-edge panel and closes on `Esc`.

- **T-U016 — Rewrite `EmptyState` to drop dashed borders, use `Card` chrome.**
  - File: `components/app/EmptyState.jsx`.
  - Verifiable: existing snapshot tests updated; no `border-dashed` class remains in `components/app/EmptyState.jsx`.

## Milestone MU1 — App shell (Layout, Sidebar, header)

Effort: ~4 agent-hours.

- **T-U017 — Layout header: move theme toggle out, keep search + logout.**
  - File: `components/Layout.jsx`.
  - Verifiable: `grep -n "toggleTheme" frontend/src/components/Layout.jsx` returns 0.

- **T-U018 — Sidebar: tighten spacing, remove the `Sparkles` collapsed logo, rename `Capture • Decide • Review` footer to a quiet workspace name + version.**
  - File: `components/Sidebar.jsx`.
  - Verifiable: footer string is no longer `Capture • Decide • Review`.

- **T-U019 — Reorder sidebar routes.**
  - File: `lib/routes.js`.
  - New order: Today, Tasks, Inbox, Notes, Finance, Fitness, Meals, Review, Settings.
  - Verifiable: `appRoutes.map(r => r.title)` equals that array in `routes.test.jsx`.

- **T-U020 — Split Logs into `/fitness` and `/meals` routes.**
  - Files: `App.jsx`, `lib/routes.js`.
  - Both routes import their respective modules directly; delete the `?tab=` redirects.
  - Verifiable: `grep -n "tab=fitness\|tab=meals\|/logs" frontend/src/App.jsx` returns 0 occurrences in route definitions.

- **T-U021 — Replace route description filler.**
  - File: `lib/routes.js`.
  - `Fitness and meals as supporting records.` → split per route; copy per §2.5.
  - Verifiable: `grep -n "supporting" frontend/src/lib/routes.js` returns 0.

- **T-U022 — Route transition: drop framer-motion fade for first paint.**
  - File: `components/Layout.jsx`.
  - Keep `AnimatePresence` but use `initial={false}` on first render; reduce duration to 120ms.
  - Verifiable: `grep -n "duration: 0.15" frontend/src/components/Layout.jsx` returns 0.

## Milestone MU2 — Today (Home)

Effort: ~8 agent-hours.

- **T-U023 — Replace `CommandSurface` with greeting + day band.**
  - Files: `pages/Home.jsx`, new `pages/home/TodayBand.jsx`. Delete `components/dashboard/CommandSurface.jsx` after migration.
  - Verifiable: `grep -rn "CommandSurface" frontend/src` returns 0.

- **T-U024 — Replace `SignalsPanel` HUD with `StatStrip`.**
  - Files: `pages/Home.jsx`, `components/app/StatStrip.jsx` (reuse). Delete `components/dashboard/SignalsPanel.jsx` and `components/dashboard/SignalReadout.jsx`.
  - Verifiable: `grep -rn "SignalsPanel\|SignalReadout" frontend/src` returns 0.

- **T-U025 — Replace `TriageQueue`, `NotesTimeline`, `FocusList`, `ActionStrip`, `CaptureStrip` with three `Card` blocks driven by `ListRow`.**
  - Files: `pages/Home.jsx`, `pages/home/FocusList.jsx`. Delete `components/dashboard/TriageQueue.jsx`, `NotesTimeline.jsx`, `ActionStrip.jsx`, `CaptureStrip.jsx`.
  - Verifiable: `grep -rn "TriageQueue\|NotesTimeline\|ActionStrip\|CaptureStrip" frontend/src` returns 0.

- **T-U026 — Replace the `Loader2` "Initializing System..." block with a `<Skeleton>` shell.**
  - File: `pages/Home.jsx`.
  - Verifiable: `grep -n "Initializing System" frontend/src` returns 0.

- **T-U027 — Move capture to a floating action button + `UniversalCaptureDialog`.**
  - Files: `pages/Home.jsx`, `pages/home/QuickActions.jsx`.
  - Verifiable: visual; spec is "exactly one capture entry point on Home, opens `UniversalCaptureDialog`."

- **T-U028 — Rewrite all `QuickActions` copy per §2.5.**
  - File: `pages/home/QuickActions.jsx`.
  - Verifiable: `grep -nE "Execute Save|Execute Data|Abort|JOURNAL_TITLE|NOTE_TITLE|INPUT QUERY" frontend/src/pages/home/QuickActions.jsx` returns 0.

- **T-U029 — Delete pass-through wrapper cards.**
  - Files: `pages/home/InboxCard.jsx`, `pages/home/WeeklySpendCard.jsx`, `pages/home/WorkoutsCard.jsx`.
  - Verifiable: those three files are deleted; `grep -rn "InboxCard\|WeeklySpendCard\|WorkoutsCard" frontend/src` returns 0.

## Milestone MU3 — Inbox + Review

Effort: ~4 agent-hours.

- **T-U030 — Inbox: replace hand-rolled row containers with `ListRow`; pending preview becomes a right-side detail pane on desktop.**
  - File: `pages/Inbox.jsx`.
  - Verifiable: `grep -nE "rounded-2xl border border-border/60|rounded-xl border border-border/60" frontend/src/pages/Inbox.jsx` returns 0.

- **T-U031 — Inbox copy sweep.**
  - File: `pages/Inbox.jsx`.
  - Verifiable: no occurrences of "supporting", "telemetry", "directive" in the file.

- **T-U032 — Review: replace inline rows with `ListRow`; rewrite five empty-state copies per §2.5.**
  - File: `pages/Review.jsx`.
  - Verifiable: `grep -nE "No carryover items|currently marked complete|landed this week|No meal plans were" frontend/src/pages/Review.jsx` returns 0.

## Milestone MU4 — Tasks

Effort: ~4 agent-hours.

- **T-U033 — Tasks: migrate row articles to `ListRow`; capture moves to `Toolbar`.**
  - File: `modules/Tasks.jsx`.
  - Verifiable: `grep -n "rounded-2xl\|rounded-xl" frontend/src/modules/Tasks.jsx` returns ≤ 2 (only the dialog form).

- **T-U034 — Rewrite the "Add a task. Try: …" placeholder.**
  - File: `modules/Tasks.jsx`.
  - Verifiable: `grep -n "Try: pay rent" frontend/src/modules/Tasks.jsx` returns 0.

- **T-U035 — Tasks loading: replace centered `Loader2` with `Skeleton` rows.**
  - File: `modules/Tasks.jsx`.
  - Verifiable: `Loader2.*animate-spin` does not appear at the page-root level (still allowed inside in-flight row mutations).

## Milestone MU5 — Notes

Effort: ~5 agent-hours.

- **T-U036 — Notes: two-pane shell, `ListRow` for note cards.**
  - File: `modules/Notes.jsx`.
  - Verifiable: `grep -n "flex items-center justify-between gap-3" frontend/src/modules/Notes.jsx` returns ≤ 1 (only on the page header `Toolbar`).

- **T-U037 — Notes: optimistic save (match Tasks pattern).**
  - File: `modules/Notes.jsx`.
  - Verifiable: `saveNoteMutation` uses `onMutate`/`setQueryData` and a rollback path in `onError`.

- **T-U038 — Lazy-load `RichEditor`.**
  - Files: `components/ui/rich-editor.jsx`, every caller in Notes / Home / Inbox / capture dialogs.
  - Verifiable: the Home route bundle no longer contains the string `@tiptap/starter-kit` (measured via `vite build --mode production` then `grep`).

- **T-U039 — Notes loading: skeleton list + skeleton editor.**
  - File: `modules/Notes.jsx`.
  - Verifiable: no full-page `<Loader2 …animate-spin />` at the page root.

## Milestone MU6 — Finance

Effort: ~5 agent-hours.

- **T-U040 — Recurring form moves to a `Drawer` with a structured frequency picker.**
  - Files: `modules/Finance.jsx`, new `modules/components/RecurringDrawer.jsx`.
  - Verifiable: `grep -n "monthly:1@09:00" frontend/src/modules/Finance.jsx` returns 0.

- **T-U041 — Replace hand-rolled transaction / category / recurring rows with `ListRow`.**
  - Files: `modules/components/TransactionList.jsx`, `CategoryList.jsx`.
  - Verifiable: `grep -nE "rounded-(xl|2xl) border border-border" frontend/src/modules/components/TransactionList.jsx frontend/src/modules/components/CategoryList.jsx` returns 0.

- **T-U042 — Lazy-load Recharts via `FinanceOverview`.**
  - File: `modules/components/FinanceOverview.jsx`.
  - Verifiable: the Today route bundle does not contain `recharts`.

- **T-U043 — Finance mutations: optimistic.**
  - File: `modules/Finance.jsx` + `hooks/useFinanceData.js`.
  - Verifiable: `saveTransaction` and `saveCategory` use `onMutate` + `setQueryData`.

- **T-U044 — Delete `BuildDialog.jsx`.**
  - File: `modules/components/BuildDialog.jsx`.
  - Verifiable: the file is deleted; build succeeds.

## Milestone MU7 — Fitness + Meals

Effort: ~5 agent-hours.

- **T-U045 — Migrate Fitness to React Query; adopt `useFitnessData` hook in parallel to `useFinanceData`.**
  - Files: `modules/Fitness.jsx`, new `hooks/useFitnessData.js`.
  - Verifiable: no `useState` storing fetched workouts; no `apiFetch` outside the hook.

- **T-U046 — Fitness: replace `window.confirm` with `DeleteConfirmDialog`.**
  - File: `modules/Fitness.jsx`.
  - Verifiable: `grep -n "window.confirm\|confirm(" frontend/src/modules/Fitness.jsx` returns 0.

- **T-U047 — Fitness + Meals: `ListRow` + `TableShell` migration.**
  - Files: `modules/Fitness.jsx`, `modules/Meals.jsx`, `modules/components/MealPlanList.jsx`, `RecipeList.jsx`.
  - Verifiable: `grep -nE "h-11 px-4 font-medium text-muted-foreground" frontend/src/modules` returns 0.

- **T-U048 — Hard-coded color sweep.**
  - Files: anywhere matched by the audit grep.
  - Replace `bg-red-50 / -900/20`, `bg-blue-50 / -100`, `bg-emerald-500/10`, `bg-amber-500 / -100`, `bg-orange-100` with `Badge tone="…"` or `bg-[hsl(var(--…))]`.
  - Verifiable: `grep -rnE "bg-(slate|gray|zinc|stone|emerald|amber|red|blue|cyan|violet|orange)-[0-9]" frontend/src` returns 0.

## Milestone MU8 — Settings

Effort: ~5 agent-hours.

- **T-U049 — Restructure settings tabs to `Workspace / Core / Backups / Integrations`.**
  - Files: `pages/Settings.jsx`, `pages/settings/constants.js`.
  - Verifiable: `SETTINGS_SECTIONS.map(s => s.id)` equals `['workspace','core','backups','integrations']`.

- **T-U050 — Workspace panel: drop the Themes prose section, drop Shortcuts, drop the F-201 footer; reduce to (1) Appearance toggle, (2) Location form, (3) Session subsection.**
  - Files: `pages/settings/WeatherPanel.jsx`, fold parts of `SecurityPanel.jsx` in as a Session subsection.
  - Verifiable: `grep -n "Kept as a lightweight workspace signal\|Switch between light and dark without\|⌘K\|Esc" frontend/src/pages/settings/WeatherPanel.jsx` returns 0.

- **T-U051 — Move keyboard shortcuts to a `?` help dialog opened from CommandPalette.**
  - Files: `components/CommandPalette.jsx`, new `components/help/ShortcutsDialog.jsx`.
  - Verifiable: pressing `?` while the palette is closed opens the shortcuts dialog (smoke test).

- **T-U052 — Convert AI + Telegram panels to read-only Status pages.**
  - Files: `pages/settings/AiPanel.jsx`, `TelegramPanel.jsx`.
  - Remove every `<Input disabled>`; render labelled `<dl>` rows. Single CTA: "Refresh".
  - Verifiable: `grep -n "disabled" frontend/src/pages/settings/AiPanel.jsx frontend/src/pages/settings/TelegramPanel.jsx` returns 0.

- **T-U053 — Delete Operational Guardrails section.**
  - File: `pages/settings/SecurityPanel.jsx`.
  - Verifiable: `grep -n "Operational Guardrails\|should remain environment-only\|product-level change" frontend/src/pages/settings/SecurityPanel.jsx` returns 0.

## Milestone MU9 — Copy sweep + perf polish

Effort: ~3 agent-hours.

- **T-U054 — Global filler-string sweep.**
  - Files: `frontend/src/**/*.{js,jsx}`.
  - Replace every entry in the §2.5 table not already replaced; verify with one grep.
  - Verifiable: this command returns 0:
    ```
    grep -rnE "lightweight workspace signal|supporting record|kept as|Initializing System|SYS\.ONLINE|Awaiting directive|Memory Bank|RUNWAY CLEAR|NOMINAL|TELEMETRY|Execute Save|Execute Data|JOURNAL_TITLE|NOTE_TITLE|INPUT QUERY PARAMETERS|Queue nominal" frontend/src
    ```

- **T-U055 — Strip `uppercase` + `font-data` outside the new approved sites.**
  - Files: all under `frontend/src/`.
  - Approved sites: `Badge`, `DateGroupHeader`, `StatStrip` numeric, `kbd` shortcut chips.
  - Verifiable: `grep -rn "uppercase" frontend/src` ≤ 8 (only the approved sites above).

- **T-U056 — Add focus-visible rings to every interactive primitive.**
  - Files: `Button`, `IconButton`, `ListRow`, `Card` (when clickable).
  - Verifiable: each primitive's class list includes `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`.

- **T-U057 — Measure bundle sizes.**
  - Files: build artefacts.
  - Verifiable: Today route bundle < 220 KB gzipped; record in PR description.

- **T-U058 — Accessibility pass.**
  - Files: all `ListRow` call sites, `IconButton` call sites, color-only status indicators.
  - Verifiable: a per-page Lighthouse a11y score ≥ 95 on Home, Tasks, Notes, Finance, Settings.

---

# PHASE 4 — EFFORT SUMMARY & MILESTONE ORDER

| Milestone | Theme | Tasks | Agent-hours | Ships? |
| --- | --- | --- | --- | --- |
| MU0 | Tokens + primitives | T-U001..T-U016 | 6 | yes (no visible change) |
| MU1 | App shell | T-U017..T-U022 | 4 | yes |
| MU2 | Today / Home | T-U023..T-U029 | 8 | yes |
| MU3 | Inbox + Review | T-U030..T-U032 | 4 | yes |
| MU4 | Tasks | T-U033..T-U035 | 4 | yes |
| MU5 | Notes | T-U036..T-U039 | 5 | yes |
| MU6 | Finance | T-U040..T-U044 | 5 | yes |
| MU7 | Fitness + Meals | T-U045..T-U048 | 5 | yes |
| MU8 | Settings | T-U049..T-U053 | 5 | yes |
| MU9 | Copy + perf polish | T-U054..T-U058 | 3 | yes |
| **Total** | | **58 tasks** | **49 agent-hours** | |

Ordering rationale: MU0 lands the new tokens and primitives **without
visible change** so callers can migrate page-by-page. MU1 fixes the
shell so every page after looks correct in the frame. MU2 fixes the
loudest UX problem (Home HUD) first. MU3..MU7 migrate pages in
user-priority order; the deepest settings is dead-last so the user
sees improvement on the pages they spend time on before the
infrequently-visited Settings is touched. MU9 enforces the
no-regression bar with a single grep + a single Lighthouse pass.

---

# PHASE 5 — OUT OF SCOPE (considered and rejected)

- **Component-library framework swap (shadcn → MUI / Mantine / Radix
  Themes).** Existing primitives are fine; the issue is consistency,
  not framework choice.
- **Tailwind → CSS-in-JS / vanilla-extract migration.** The tokens
  already work in Tailwind v3; migration cost outweighs benefit.
- **Storybook or component-explorer setup.** Useful, but it ships a
  separate UI surface; punt to a follow-up plan.
- **Redesigning the iOS surface.** Flagged in `ios/` consistency notes:
  `routes.js` reorder (T-U019) and the copy sweep (T-U054) should be
  reflected in `ios/YeneDeskNative` to keep the platforms speaking the
  same words. Implementation is out of scope here.
- **Backend contract additions.** No new endpoint, no new field. The
  one near-temptation — exposing the recurring rule as structured
  data (frequency / day / time) instead of the `monthly:1@09:00`
  string — is solved on the client by parsing/serialising the existing
  string in the new Drawer (T-U040).
- **AI flow redesign.** Owned by `AI_OVERHAUL_PLAN.md`. The capture
  dialog's copy is rewritten (T-U028); the AI-decision UI it drives is
  not.
- **Auth flow redesign.** Out of scope — surface only.
- **Removing features.** Out of scope by mandate. Every feature
  reachable today is reachable after the overhaul; some moved
  (Shortcuts → `?` help dialog, Themes → Workspace appearance row,
  Operational Guardrails → deleted as it was never a user feature).
- **Removing analytics / telemetry instrumentation.** Not present in
  the codebase to begin with; nothing to remove.
- **Native dark-mode redesign beyond token mirroring.** The new tokens
  define both modes; we don't redesign dark separately.

---

# APPENDIX — ADJACENT OBSERVATIONS (not in scope, recorded)

- A-1: `BuildDialog.jsx` is dead code; deleted in T-U044.
- A-2: Header logout has no confirmation. Touch-misclick risk.
- A-3: `window.confirm` in Fitness is fixed by T-U046, but the pattern
  could exist elsewhere — re-grep after MU7.
- A-4: `CommandPalette` couples to features via `data-command-*`
  attributes parsed at runtime. Fragile, but works. Out of scope.
