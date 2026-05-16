# YeneDesk UI Overhaul Plan — v2.5: "Paper Workshop"

Companion to `UI_OVERHAUL_PLAN.md` (v1, already shipped). v1 made YeneDesk
*consistent*. v2.5 makes it *itself*.

After v1, the app looks competent and anonymous. Every page looks like
every other page. There is no module character pertaining to function.
Numbers are zeros without context. Empty states are voids. Color marks
chrome instead of meaning. The greeting card holds a daily quote and a
weather chip and two buttons that don't earn their pixels. The product
is calm but characterless — a Notion clone could ship the same
screenshots.

v2.5 takes one swing: YeneDesk becomes a **paper workshop**. One warm
paper-cream surface. One saturated warm primary (a deep saffron / sun
yellow, replacing the cool teal). Nine modules with distinct *benches*
on the same workshop — Today is the morning paper, Tasks is a ledger,
Inbox is a sorting tray, Notes is a notebook, Finance is an accounts
book, Fitness is a logbook, Meals is a cookbook, Review is a weekly
column, Settings is the utility drawer. Each module owns one
distinctive editorial moment, one anchoring artifact, and one accent
hue that appears only at peripheral edges.

The visual ambition: a screenshot of any one page in YeneDesk should
be identifiable as YeneDesk *and* as the specific module, with no
chrome visible. The verbal ambition: every string in the app earns
its space; no slogans, no apologies, no padding.

This plan assumes v1 is shipped (commit f80e3d5 and remediation that
followed). It is a fresh, executable plan — not a remediation. Hand it
to a fresh agent.

---

## 1. Premise & non-goals

### 1.1 The metaphor

**Paper workshop.** A single user's quiet workbench. Paper is the
substrate — warm cream cards, ink-blue text, hairline borders. The
"workshop" framing lets each module feel like a different tool on the
same bench without forcing them to look the same.

This is not skeuomorphism. There are no torn-paper edges, no leather
textures, no fake shadows that pretend to be physical. The metaphor
informs *temperature, hierarchy, voice, restraint* — not literal
imitation. Things 3 is the reference for this discipline: a clear
white piece of paper, an editorial sidebar, animation only on user
action, signature interactions, never decoration for its own sake.

### 1.2 Non-goals

- No framework swap, no Tailwind migration, no Radix theme.
- No backend contract change beyond hiding (not deleting) the lat/lng
  columns from the UI.
- No removed features. Every feature reachable today is reachable
  after this plan, possibly relocated or relabeled.
- No motion gimmicks: time-of-day color shifts, parallax cards,
  cursor-followed glows, particle systems — all out.
- No AI redesign (owned by `AI_OVERHAUL_PLAN.md`).
- No iOS implementation. The web is in scope; iOS gets consistency
  notes in an appendix.
- No new icon family commissioned. Lucide stays. One custom mark (the
  YD monogram) and a small number of inline SVG glyphs that lucide
  doesn't cover well (folio, recipe card frame, ledger book).

### 1.3 Brand decision the agent must surface for confirmation

**Replacing the primary accent from cool teal to warm saffron.** This
is a deliberate brand pivot, justified in §4.1. The teal becomes
secondary semantic ("info / scheduled state") rather than disappearing.
If the user rejects this pivot, the agent should pause and confirm
before MV0; everything else in the plan composes around the new
primary, but the rest of the plan still works if the teal stays.

---

## 2. Inspiration map

Five concrete references, each contributing a defined principle. The
goal is *informed reuse*, not copy.

| Source | What we take | What we reject |
| --- | --- | --- |
| **Things 3** (Cultured Code) — desk: paper, warm cream, sun-yellow accent, areas-as-tinted-folders, signature animations (Magic Plus, swipe), progressive disclosure, no chrome | Paper-cream surface, sun-yellow primary, *single editorial column* on Today instead of card grid, progressive disclosure on rows (details on hover/focus), motion only on user action | Their literal skeuomorphic check animation, their iOS-only design conventions, their menu-bar primary nav |
| **Linear** (`how-we-redesigned-the-linear-ui`) — reduced chrome blue accent for "neutral and timeless," Inter Display for headings, opacity-driven elevation, obsessive alignment of icons/labels | Inter Display in headings (Inter is already shipped), opacity hierarchy instead of decorative shadows, *reducing* chrome accent footprint, alignment audit | Their dark-first palette, their command-center voice |
| **Copilot Money** (`mattstromawn.com/projects/copilotmoney`) — donut category chart with tap-to-expand, "obvious where money is going without reading a single number," big numbers, native iOS feel | Donut category breakdown on Finance, oversized currency numbers, sparklines on every stat | Their iOS-native chrome (we're web), their pastel category gradients |
| **Granola** (`granola.ai/a-new-look-for-granola`) — Quadrant (mechanical slab) + Melange UI, hand-drawn imperfect logo, "approachable, optimistic, rough around the edges, sharp enough to feel serious," single accent green | A display serif paired with the sans UI (Fraunces or PP Editorial New as free alt), one slightly imperfect monogram mark (3° forward lean), warm saturated single accent | Their conference-call-centric chrome, their dark mode aesthetic |
| **Tufte sparklines** — word-sized inline charts, no axes, color on direction, small-multiples for comparison | StatTile sparklines (32px tall, 7d window, latest-point dot, no axes), small-multiples in fitness weekly bar chart | Decorative gauges, filled area charts, grid backgrounds |

Sources:

- [Things 3 features](https://culturedcode.com/things/features/)
- [How we redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui)
- [Matt Ström-Awn — Copilot Money](https://mattstromawn.com/projects/copilotmoney/)
- [A new look for Granola](https://www.granola.ai/blog/a-new-look-for-granola)
- [Tufte: Sparklines (CDC)](https://www.cdc.gov/cove/data-visualization-types/sparkline.html)

---

## 3. Design principles

Eight lines, applied to every screen. If a design move violates one,
delete or rework.

1. **Paper before chrome.** The page is the surface; cards float on it
   sparingly. The default is one column of content on a cream surface,
   not a grid of bordered tiles.
2. **Numbers are the loudest thing on screen.** Where a number matters
   — a stat, a balance, a count — it is set in tabular-numeric mono,
   sized 28–40px, paired with a sparkline and a comparison delta. Not
   "0 / 0 this week."
3. **Each module is a different bench.** Same workshop (tokens,
   primitives, voice), distinct atmosphere (masthead artifact,
   editorial moment, peripheral hue).
4. **Color earns meaning.** Sun (primary) marks *now / today / action*.
   Module hues mark *which bench you're at*. Semantic reds, sages, and
   ambers mark *state*. Color used for decoration is debt.
5. **Empty states show structure, not feelings.** If a page is empty,
   it still tells the user what *would* go there, how many items are
   one click away, and what the structure looks like.
6. **Animation only on user action.** No idle motion. No infinite
   loops. No scroll-driven parallax. State changes get 120–180ms
   transitions; everything else is static.
7. **Typography does work.** Display serif lives in editorial moments
   only — date kickers, the single "Now" task, Note titles, weekly
   pull-quotes. UI sans (Inter) is the workhorse. Mono is for numbers,
   dates in compact form, keyboard chips, and ratios.
8. **Voice is competent, not chatty.** Present tense. No "you" where a
   noun stands alone. No slogans ("Capture it when it matters"). No
   apologies for the feature ("lightweight workspace signal"). Every
   string asks: does this earn its space?

---

## 4. Brand layer

### 4.1 Color

The single biggest move: replace the cool teal primary with a warm,
saturated saffron / sun-yellow. Rationale: teal is the most overused
SaaS accent of the 2020s and reads as generic. A deep saffron is
warmer, more energetic, and consistent with the paper-workshop
metaphor (sunlight on a desk). The teal is preserved as a *secondary
semantic* (info / scheduled).

#### Surfaces

```
--surface-paper:     38 38% 96%;     /* page background, warm cream */
--surface-card:      38 50% 99%;     /* card background, near-white cream */
--surface-sunken:    36 24% 91%;     /* inputs, code blocks, sunken */
--surface-kraft:     32 22% 88%;     /* very faint accent surface */
```

#### Ink

```
--ink:               220 38% 11%;    /* primary text, deep navy-black */
--ink-muted:         220 14% 36%;    /* secondary text */
--ink-subtle:        220 10% 54%;    /* hint text, dates */
--ink-faint:         220 8% 72%;     /* placeholder, dividers within cards */
```

#### Primary brand — Sun (replaces teal)

```
--sun:               36 92% 50%;     /* primary accent, saffron */
--sun-strong:        30 95% 42%;     /* hover / pressed */
--sun-soft:          38 92% 92%;     /* tinted background */
--sun-fg:            36 70% 18%;     /* text on sun-soft */
--sun-foreground:    36 100% 98%;    /* text on sun fill */
```

#### Secondary semantic — Sky (preserved teal)

```
--sky:               190 70% 38%;    /* info / scheduled state */
--sky-soft:          190 60% 92%;
--sky-fg:            190 70% 22%;
```

#### Semantic state colors

```
--state-overdue:     8  72% 50%;     /* warm red, used only on left-rule + chip */
--state-overdue-soft: 8 70% 94%;
--state-done:        150 32% 38%;    /* sage, only on completed faded text */
--state-warning:     32 90% 48%;     /* amber, distinct from sun */
--state-warning-soft: 36 90% 93%;
```

#### Module hues (peripheral only — <4% surface total)

Each used **only** on (a) the module's masthead 2px left rule, and
(b) the sidebar icon when the module is active. Never on cards, never
on row backgrounds.

```
--m-today:    36 92% 50%;       /* sun — Today owns the brand */
--m-tasks:    220 38% 11%;      /* ink — Tasks is the ledger, no tint */
--m-inbox:    24 80% 48%;       /* tangerine — sorting, attention */
--m-notes:    18 30% 38%;       /* clay — paper, warmth */
--m-finance:  150 38% 28%;      /* forest — accounts-book green */
--m-fitness:  14 75% 45%;       /* copper — energy */
--m-meals:    100 24% 36%;      /* sage — food, calm */
--m-review:   272 32% 36%;      /* plum — editorial */
--m-settings: 220 8%  42%;      /* graphite — utility */
```

#### Dark mode

Inverted, but the warm-cream → ink relationship is preserved:
background becomes a deep ink-blue (`220 32% 8%`), card a slightly
lighter shade, text a warm off-white (`38 30% 94%`). Sun stays the
same hue; module hues shift up 10–14% lightness.

### 4.2 Typography

Three families. One job each.

#### Display serif — Fraunces (Google Fonts, free)

Variable axes (`opsz`, `wght`, `SOFT`). Used for editorial moments
only. Targets:
- Today's greeting (`Good morning.`) — 44px, weight 500, optical size 144, slight `SOFT 50` softness.
- The "Now" tile body — 28px, weight 500.
- Note titles in Notes list and editor header — 20px, weight 500.
- Weekly Review pull quotes — 20–24px italic, weight 400.
- Date kickers in Masthead — 12px italic, small-caps, weight 500.

Why Fraunces: free, variable, optically tuned, has a quiet but
characterful italic. PP Editorial New is the paid alternative if the
user ever wants to upgrade.

#### UI sans — Inter

Already shipped. Used everywhere serif is not. Sizes per type scale
in §4.4. Variable weight 400/500/600.

#### Data mono — JetBrains Mono

Already shipped. Used **only** for:
- Numbers in `StatTile`, `Balance`, `Meter`.
- Currency amounts.
- Compact dates (`MAY 16`, `2026-05-16`, `14:32`).
- Ratios (`4 / 7`, `62%`).
- Keyboard chips (`⌘K`, `J`, `X`).
- Sparkline tick labels (rare).

`font-variant-numeric: tabular-nums` always on, anywhere mono is used.

### 4.3 Signature glyph — YD monogram

A small custom mark. Lives in:
- The sidebar header (replaces the "Yene Desk" wordmark or sits next to it).
- The login page (top of the auth card).
- The favicon.
- The 32×32 PWA icon (replaces the current Lucide placeholder).

Specification (`components/brand/Monogram.jsx`):
- 28×28 SVG.
- A 24×24 cream square with a hairline (`1px hsl(var(--ink-faint))`) border.
- The letters `Y` and `D` set inside, baseline-aligned, weight 600,
  Inter, tracked tight (`-0.04em`).
- The square is rotated 3° clockwise. The letters stay upright. The
  result is a slight forward lean — a signature of "imperfect on
  purpose."
- Hover state (sidebar only): square rotates back to 0°.

This is the cheapest, most durable identity move in the plan. It
costs ~20 lines of SVG.

### 4.4 Type scale

```
--text-micro:        11px / 1.40 / +0.05em  (caption, kicker mono labels)
--text-label:        12px / 1.40 / 0        (form labels)
--text-body-sm:      13px / 1.50 / -0.005em (meta, secondary)
--text-body:         14px / 1.55 / -0.005em (default body, list rows)
--text-body-lg:      15px / 1.55 / -0.01em  (editor body)
--text-subhead:      17px / 1.40 / -0.01em  (section title in cards)
--text-heading-sm:   20px / 1.30 / -0.015em (page title sans path)
--text-heading:      24px / 1.25 / -0.02em  (modal title)
--text-display-sm:   28px / 1.20 / -0.025em (Now tile, Note title)
--text-display:      36px / 1.15 / -0.03em  (Today greeting, page title)
--text-hero:         44px / 1.10 / -0.035em (StatTile number)
--text-massive:      64px / 1.05 / -0.04em  (Balance, Finance landing)
```

Letter-spacing convention: every size above 17px is set with the
negative tracking shown. Below 13px, positive tracking (+0.05em) is
optional and reserved for small-caps kickers.

### 4.5 Voice

A short style guide that lives in the plan and is enforced by the
copy-sweep grep in MV13.

- **Tense:** present, declarative. "Nothing planned today" not "There
  is nothing planned for today."
- **"You" is omitted** unless the alternative is awkward. "Add a
  task" not "You can add a task." Empty states are facts, not
  suggestions.
- **No slogans.** "Capture it when it matters, then move on" is a
  slogan. Banned.
- **No apologies.** "Kept as a lightweight workspace signal" was the
  worst offender in v1 — banned absolutely.
- **No daily quotes.** Productivity apps that ship fortune cookies
  are productivity apps that don't trust their own product. Banned.
- **No greeting beyond once per day.** "Good morning." once on the
  Today masthead, never anywhere else.
- **Numbers stand alone.** "$1,240" not "You've spent $1,240 this
  month." Context lives in the label, not the value.
- **Verbs over labels for actions.** Button is `Save` not
  `Save Changes`, `Add` not `Add New`. The thing being added is
  clear from the context.
- **No prepositional padding.** "tasks today" not "tasks for today".
- **Page subheadings are removed**, except for sections in Settings
  where they help orient inside a panel. The page title alone is
  enough on Tasks, Notes, Inbox, Finance, Fitness, Meals, Review.

### 4.6 Density

Two density modes, persisted per-user (`localStorage` is fine; this
isn't a backend change). Toggle lives in Settings → Workspace →
Appearance.

- **Comfortable** (default): row height 44px, card padding 20px,
  body 14px, line-height 1.55.
- **Compact** (power-user): row height 36px, card padding 16px,
  body 13px, line-height 1.45.

Implemented as a `data-density` attribute on `<body>` and a small set
of CSS custom properties that respond to it. No per-component class
gymnastics.

---

## 5. Module identity system

Every page gets three things from this system:
1. A **masthead** with a module-specific *artifact* on the right.
2. One **editorial moment** where the display serif lives.
3. A **peripheral hue** on the masthead's left 2px rule and the
   active sidebar icon.

| Module | Metaphor | Masthead artifact (right rail of masthead) | Editorial moment (where serif lives) | Hue |
| --- | --- | --- | --- | --- |
| Today | Morning paper | Date kicker (`SAT · MAY 16`), monogram, single weather chip *or* empty (no quote, ever) | Greeting (`Good morning.`) + "Now" tile body | Sun |
| Tasks | Ledger | Week ribbon (`M T W T F S S` with done days filled) + backlog count | None — Tasks is intentionally non-editorial. The atmosphere is the ledger itself. | Ink |
| Inbox | Sorter | Pending count + source breakdown chip (`3 · 2 Telegram · 1 email`) | The active capture preview's heading is set in serif | Tangerine |
| Notes | Notebook | Folio block (`128 notes · 41,302 words · last edit 14:32`) | Note titles in the list and editor header | Clay |
| Finance | Accounts book | Month-to-date strip (`MAY · $1,240 of $2,000 · 62% burned`) with inline meter | Balance display (`$1,240` at 64px) | Forest |
| Fitness | Logbook | This-week minutes + last-workout chip (`128 min this week · 5km yesterday`) | None — same reason as Tasks; the bench is the bench | Copper |
| Meals | Cookbook | Planned ratio (`4 / 7 days planned`) | Recipe titles in serif | Sage |
| Review | Weekly column | ISO week + dates (`Week 20 · May 11 – 17`) | Three pull-quote slugs from the week's journals/notes at top, set in italic serif | Plum |
| Settings | Utility drawer | None | None | Graphite |

The masthead is the same primitive everywhere; only the *artifact* slot
varies. The user identifies the page in <200ms by the artifact alone.

---

## 6. Data design

### 6.1 The StatTile

The single most important component. Replaces the current
`StatStrip`'s four-zero row. Used on Today's stat strip, in Review,
and inside module mastheads where stats fit.

Anatomy:

```
┌──────────────────────────────┐
│ INBOX                        │   ← micro label, ink-muted, mono small-caps
│                              │
│ 3            ▁▂▂▃▄▅▇         │   ← hero number 44px mono, sparkline right
│              +2 vs last week │   ← delta in body-sm, sage if good / red if bad
│                              │
│ pending review               │   ← sub-label, ink-subtle, sentence-case
└──────────────────────────────┘
```

Specification:
- 200×112px in comfortable density, 180×96px in compact.
- Number: 44px JetBrains Mono, weight 500, `tabular-nums`, ink.
- Sparkline: 7d window, 64×28px, hairline (1px), `--ink-faint` color
  for the body, latest point a 3px dot in the module hue.
- Delta: `+2 vs last week` in 12px Inter, sage / red / muted based on
  whether the trend is good (which the StatTile defines per-stat).
- Sub-label: 13px Inter, ink-subtle.
- Hover: no movement, no shadow change. Cursor stays default unless
  the tile is clickable (some are — clicking Inbox tile navigates to
  Inbox).

If a stat has no 7d history, render the sparkline as a dotted
hairline of 0s and omit the delta. Never show "0 / 0 this week" as
text.

### 6.2 The Meter

Horizontal progress component with markers. Used for budget burn
(Finance masthead), week completion (Tasks ribbon expanded), and
ingestion processing (Inbox).

```
┌───────────────────────────────────────────────────┐
│  $1,240                            $2,000  62%    │
│                                                   │
│  ███████████▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏     ◆       │
│                                       ▲           │
│                                  today's pace     │
└───────────────────────────────────────────────────┘
```

Specification:
- 6px tall bar, full-width.
- Fill in module hue.
- Optional `pace` marker: a 12px diamond positioned at the projected
  end-of-period burn, in ink. If the diamond is past the end of the
  bar, the diamond is red and a small label says "over pace."
- Numeric values above the bar: current (left, mono, ink), goal
  (right, mono, ink-muted), percent (far right, mono, weight 600).
- Pace label below the diamond when present.

### 6.3 The Sparkline

Standalone reusable primitive (`components/data/Sparkline.jsx`).

- Hairline (1px), default ink-faint stroke.
- 7d window unless overridden.
- Latest point optionally dotted (3px) in the module hue or a
  semantic color (sage = positive trend, red = negative).
- No fills, no grid lines, no axes, no tooltips.
- If only one data point, render a single dot, not a line.
- `prefers-reduced-motion`: no animation on data update. Otherwise a
  120ms d-path morph when data changes.

### 6.4 Number formatting (`lib/formatters.js` upgrades)

- Currency: locale-aware, thousands separator, no trailing zeros
  unless the value has cents (`$1,240` not `$1,240.00`, but `$12.50`
  not `$12.5`).
- Large numbers: abbreviated above 10k (`12.4k`) only in tight
  contexts (StatTile body when number > 9999). Full elsewhere.
- Dates compact form: `MAY 16` mono small-caps in kickers,
  `2026-05-16` in technical contexts (logs), `Sat, May 16` in body
  text.
- Time: `14:32` 24h mono in StatTile / Inbox capture timestamps,
  `2:32 PM` only where end-user-facing in non-mono contexts.
- Duration: `1h 28m` not `88 min`. Mono.
- Ratio: `4 / 7` mono with hair-space around the slash.

---

## 7. Page-by-page redesigns

Each page section gives: the layout shape, an ASCII wireframe, a list
of the primitives used, and the copy that lives on the page.

### 7.1 Today

**Layout shape.** Single column, editorial. The 3-card grid from v1 is
deleted. Today is the morning paper, not a dashboard.

```
┌─────────────────────────────────────────────────────────────────┐
│ ▌ SAT · MAY 16                                       [YD] 11°  │  ← Masthead (sun rule)
│ ▌                                                                │
│ ▌ Good morning.                                                 │  ← serif 44px
└─────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────┐  ┌──────────────────────────┐
│ NOW                                │  │ INBOX                    │
│                                    │  │ 3        ▁▂▂▃▄▅▇         │
│ Pay rent on the 1st                │  │ pending review           │
│ ─                                  │  ├──────────────────────────┤
│ due in 6 days · 1 of 3 today       │  │ SPEND (7d)               │
│                                    │  │ $148      ▃▂▅▃▁▂▄        │
│ [check] [snooze] [open]            │  │ ↑ +12% vs last week      │
└────────────────────────────────────┘  ├──────────────────────────┤
                                        │ WORKOUTS (7d)            │
┌────────────────────────────────────┐  │ 128 min   ▂▄▁▃▂▅▆        │
│ NEXT                               │  ├──────────────────────────┤
│  ○  Reply to landlord         3pm  │  │ MEALS                    │
│  ○  Order groceries           tue  │  │ 4 / 7    ▁▂▃▄▄▄▄         │
│  ○  Walk after lunch          tue  │  │ days planned             │
└────────────────────────────────────┘  └──────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│ RECENT                                                          │
│ ▌ note · Rent question                                  14:32   │
│ ▌ inbox · Telegram capture pending                      13:01   │
│ ▌ note · Weekly review draft                            mon     │
│ ▌ task · Done — Pay water bill                          mon     │
│ ▌ note · Reading list                                   sun     │
└─────────────────────────────────────────────────────────────────┘

                                                            ⊕  (FAB)
```

**Primitives used.** `Masthead`, `NowTile`, `NextList` (compact
`ListRow`), `StatTile` ×4, `RecentFeed` (`ListRow` variants),
`FloatingActionButton`.

**Specifics.**
- Masthead height: 96px. Date kicker mono italic small-caps. Greeting
  in Fraunces 44px. Monogram top-right. Optional weather chip beside
  monogram (one line, `11° Partly Cloudy`). **No quote. No buttons.**
- `NowTile` (left column, ~60% width):
  - Header micro-label `NOW` in ink-muted mono small-caps.
  - Task body in Fraunces 28px ink.
  - Left edge is a 2px rule in sun (the today accent). For overdue,
    the rule and header label flip to overdue red.
  - Below body: `due in 6 days · 1 of 3 today` in body-sm ink-muted.
  - Action row: `[check] [snooze] [open]` as three icon-buttons,
    foreground ghosts, with kbd chips on hover (`X`, `S`, `⏎`).
  - If no priority task exists, the NowTile shows "Nothing planned."
    in serif and a one-line structural hint ("Backlog: 12 · oldest
    Apr 22 · pull one in") in body-sm.
- `NextList`: the next 2–3 tasks beneath NowTile, in compact
  `ListRow`. Title sans, due-date mono.
- Stat strip (right rail, ~40% width): 4 `StatTile`s stacked
  vertically with 4px gaps. Each is clickable and routes to its
  module.
- `RecentFeed`: interleaved feed of last 5–8 notes + inbox captures +
  recent task completions. Each row has a small kind-tag chip
  (`note`, `inbox`, `task`) in mono micro, an event line, and a
  timestamp on the right.
- `FloatingActionButton`: 56×56 circle, fixed bottom-right, **neutral
  background** (`bg-card` + 1px ink border), ink `+` icon. The sun
  primary is for editorial *moments*, not for chrome.

**Copy.**
- Greeting: `Good morning.` / `Good afternoon.` / `Good evening.`
  (one line, no trailing punctuation if user is logged in past
  midnight — just `Hello.`).
- Weather chip (optional): `11° Partly Cloudy` — temperature only,
  condition no longer than two words, no humidity / pressure /
  wind nonsense.
- Stat tile labels: `INBOX` / `SPEND (7d)` / `WORKOUTS (7d)` /
  `MEALS`. Sub-labels in sentence case beneath.
- Empty NowTile: `Nothing planned.` and a structural hint.
- `RECENT` micro-label only — no "Recent activity" subheading.
- **No `Refresh` button anywhere on Today. No `Review` button —
  Review is reached from the sidebar.**

### 7.2 Tasks (ledger)

**Layout shape.** Top: masthead with week ribbon. Below: a one-line
capture input with parser. Below: filter chips. Below: a dense list of
`ListRow`s with mono check, mono due date, accent left-rule for
overdue. No big check-circle empty-state icon.

```
┌─────────────────────────────────────────────────────────────────┐
│ ▌ TASKS                                       M T W T F S S    │  ← week ribbon (●●○○○○○)
│ ▌                                              12 backlog · 0 today  │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│  + Add a task — e.g. pay rent on the 1st           [⏎ Add]      │
└─────────────────────────────────────────────────────────────────┘

  Today · Upcoming · Done · All           Focus only ▢          ▦ density

┌─────────────────────────────────────────────────────────────────┐
│ ▌ 9:00   ○  Pay rent on the 1st                   due in 6d   │  ← sun rule (today)
│   ─                                                              │
│   12:30  ○  Reply to landlord                          3pm     │
│   tue    ○  Order groceries                                    │
│   tue    ○  Walk after lunch                                   │
│ ───────────────────────────────────────────────────────────────  │
│   wed    ○  Prep weekly review                                 │
│   ───  ✓  Pay water bill                                       │  ← done, faded
└─────────────────────────────────────────────────────────────────┘
```

**Primitives.** `Masthead` (ink rule), `WeekRibbon`, `CaptureInput`,
`FilterChips`, `ListRow` (Tasks variant), `DateGroupHeader`.

**Specifics.**
- Week ribbon: 7 dots, filled for days where at least one task was
  completed, sun-tinted for today, ink-faint for upcoming days,
  ink-muted hairline for empty past days. Tooltip on hover shows the
  count per day.
- Capture input: full width, 44px tall, with the parsed metadata
  appearing inline beneath as the user types ("due Friday · focus
  type" etc.). No separate "Due date" / "Recurrence" fields next to
  the input.
- Filter chips: `Today` · `Upcoming` · `Done` · `All` as a segmented
  control; `Focus only` checkbox; density toggle iconified far right.
- `ListRow` (Tasks):
  - Left: mono due-date / time (8 chars wide, right-aligned).
  - Then: 14px circle checkbox.
  - Then: task title in body sans.
  - Then: meta on the right (type, tags) in body-sm muted.
  - Left edge 2px rule: sun if due today, overdue-red if overdue,
    nothing otherwise.
  - Done: title struck through, ink-subtle, sage check.
- Empty states:
  - `Today` empty: week ribbon stays in masthead. Body shows
    `Nothing today.` in body-sm ink-muted and a one-line
    `Backlog: 12 · oldest Apr 22` plus a `Pull in one →` link.
  - `Upcoming` empty: `Nothing scheduled.` + count of backlog.
  - `Done` empty: `Nothing completed yet.` + structural hint of
    streak (`Last completed: 2d ago`).
  - `All` never empty in practice; if it is, `Empty workspace.` and
    no further copy.
- **No giant CheckCircle2 hero icon. No `Capture it when it matters,
  then move on.` line.**

**Copy.**
- Capture placeholder: `Add a task — e.g. pay rent on the 1st`
  (the em-dash and lowercase example are deliberate).
- Filter labels: one word each.
- Page title: `Tasks`. No subhead.

### 7.3 Inbox (sorter)

**Layout shape.** Two-pane on ≥1024px. Left: list of pending
captures. Right: the selected capture full-height, with draft actions
to apply/reject/edit. On mobile, list-only with a sheet that slides
up for the active capture.

```
┌─────────────────────────────────────────────────────────────────┐
│ ▌ INBOX                                    3 · 2 TG · 1 email   │  ← tangerine rule
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────┬───────────────────────────────────────┐
│ pending                 │ ▎ Rent question                       │  ← serif 24
│ ──────                  │                                       │
│ ○ Rent question         │ from Telegram · 14:32                 │
│ ○ Order groceries       │ ─                                     │
│ ○ Reply about meeting   │ Could you remind me to pay rent      │
│                         │ on the first of next month?           │
│ recent                  │                                       │
│ ─────                   │ ─ DRAFTED ACTIONS ─                   │
│ ✓ Walk after lunch      │ ▎ task · Pay rent on Jun 1            │
│ ✗ Email about taxes     │ ▎ tag  · recurring                    │
│                         │                                       │
│                         │ [Apply]  [Edit]  [Reject]             │
└─────────────────────────┴───────────────────────────────────────┘
```

**Primitives.** `Masthead` (tangerine), two-pane shell, `ListRow`
(Inbox variant — small dot, raw_text, source chip, time),
`InboxDetail`, `DraftedActions` (a vertical list of `ActionRow`).

**Specifics.**
- The three hand-rolled `rounded-2xl` containers from v1's leftover
  finally die. All three migrate to `ListRow` + `InboxDetail`.
- Apply / Edit / Reject are the three primary actions. Apply is a
  sun-filled button (the only sun-filled button on the page).
- Reject is a ghost destructive — not a red filled button. Red
  filled is reserved for explicitly destructive confirmations in
  modals.
- Active row left-rule: tangerine 2px.

**Copy.**
- Masthead artifact: `3 · 2 TG · 1 email`. No "pending review" — the
  word "Inbox" plus the count is sufficient.
- Detail page heading: the capture's first line, truncated to 60
  chars, set in serif 24px.
- `DRAFTED ACTIONS` micro-label only.
- Action buttons: `Apply` / `Edit` / `Reject`. Not `Confirm capture` /
  `Cancel capture`.

### 7.4 Notes (notebook)

**Layout shape.** Two-pane on ≥1024px. Left: list, serif titles.
Right: editor with generous reading width (`max-w-prose`,
~70ch). On mobile: list, tap to enter editor drawer.

```
┌─────────────────────────────────────────────────────────────────┐
│ ▌ NOTES               128 notes · 41,302 words · edited 14:32   │  ← clay rule
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────┬───────────────────────────────────────┐
│ ⌕ search                │  Rent question                        │  ← serif 28
│  ────                   │  ─ note · 14:32 · 24 words            │
│                         │                                       │
│ Rent question      14:32│  Could you remind me to pay rent     │
│ Weekly review      mon  │  on the first of next month? Yes.    │
│ Reading list       sun  │                                       │
│ Friday journal     fri  │                                       │
│                         │                                       │
│ journals                │                                       │
│ ─────                   │                                       │
│ Fri · grateful for…     │                                       │
│ Thu · today I…          │                                       │
└─────────────────────────┴───────────────────────────────────────┘
```

**Primitives.** `Masthead` (clay), `NotesSearch`, `NotesList`
(`ListRow` with serif title), `NotesEditor` (lazy-loaded TipTap),
`NoteHeader` (serif title + folio meta).

**Specifics.**
- Note titles set in Fraunces 17px in the list, 28px in the editor
  header.
- Section dividers in the list (notes / journals) are sans micro
  labels on a thin top-border.
- The editor body keeps its current TipTap setup; reading width
  capped at `prose` for journals and longer notes. Code blocks stay
  as-is.
- `last edited` timestamp in the editor header, mono.
- Empty state list: `No notes.` and a `Press ⌘K to start one` hint.

**Copy.**
- Note kind labels: `note`, `journal` — lowercase, no prefix.
- Folio meta: `128 notes · 41,302 words · edited 14:32`. Mono
  numerals, sans words.
- Editor placeholder: `Title` for the title, no placeholder for the
  body (TipTap shows a faint placeholder paragraph).

### 7.5 Finance (accounts book)

**Layout shape.** Top: masthead with month + balance + budget meter.
Below: a row of `StatTile`s (this-month spend, top category, monthly
budget %, recurring this month). Below: a donut chart with a category
list to its right (Copilot-inspired). Below: tabs (Transactions,
Categories, Recurring) with `ListRow` migrations.

```
┌─────────────────────────────────────────────────────────────────┐
│ ▌ MAY                                       $1,240 / $2,000 62%  │  ← forest rule
│ ▌                                           ████████▌▏▏▏▏▏▏     │  (meter)
│ ▌  $1,240                                                       │
│ ▌  spent this month                                             │
└─────────────────────────────────────────────────────────────────┘

┌───────────┬───────────┬───────────┬───────────┐
│ SPEND     │ TOP       │ BUDGET    │ RECURRING │
│ $148      │ Food      │ 62%       │ $420      │
│ this wk   │ $384      │ on track  │ 7 active  │
└───────────┴───────────┴───────────┴───────────┘

  Overview · Transactions · Categories · Recurring

┌─────────────────────────┬───────────────────────────────────────┐
│      Donut chart        │  Food            $384    31%          │
│    (categories)         │  Transport       $210    17%          │
│         ___             │  Rent            $200    16%          │
│       /     \           │  Utilities       $128    10%          │
│      |   ●   |          │  Subscriptions   $ 92     7%          │
│       \ ___ /           │  Other           $226    19%          │
└─────────────────────────┴───────────────────────────────────────┘
```

**Primitives.** `Masthead` (forest), `Meter`, `Balance` (64px mono),
`StatTile` ×4, `DonutChart` (Recharts lazy), `CategoryList`
(`ListRow`), tabs via `SegmentedControl`.

**Specifics.**
- The masthead's left rail is the only place the forest hue appears.
- Balance number: 64px JetBrains Mono, weight 500, tabular-nums,
  ink. The most important number on the page.
- Donut: hairline strokes between segments (1px in cream), labels on
  tap. Latest segment dotted in the active category's tint (from a
  small set of 8 category tints — distinct from module accents).
- Recurring: form moves from inline to a `Drawer`, the v1 task
  T-U040 finally lands.
- Charts: hairline single-line, no grid, no fill. Recharts lazy
  loaded.
- Hardcoded palette colors (the v1 T-U048 leftover) finally sweep:
  category tints become `--cat-food`, `--cat-transport`, etc.

**Copy.**
- Page title: `Finance`. No subhead.
- StatTile sub-labels: lowercase, terse — `this wk`, `on track`,
  `active`.
- Empty transactions: `No transactions this month.` plus a
  one-line `Import or add manually.`
- Recurring drawer title: `Recurring`. Body fields labeled `Every`,
  `Day`, `Time`. No `recurrence_rule` string anywhere user-facing.

### 7.6 Fitness (logbook)

**Layout shape.** Top: masthead with this-week minutes + last-workout
chip. Below: a weekly bar chart (small-multiples: 4 weeks × 7 days).
Below: `ListRow` log of recent workouts.

```
┌─────────────────────────────────────────────────────────────────┐
│ ▌ FITNESS                            128 min this week · 5km yest │  ← copper rule
└─────────────────────────────────────────────────────────────────┘

  This week  ·  Last 4 weeks  ·  All

┌─────────────────────────────────────────────────────────────────┐
│  Mon  Tue  Wed  Thu  Fri  Sat  Sun                              │
│   ▆    ▃    ▁    ▅    ▂    ▇    ▁     ← bars in copper          │
│   45m  20m  —    35m  15m  —    —                                │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│ ▌  yest    5km run · 28:42                                       │
│    sun     gym · upper body · 1h 12m                             │
│    fri     5km run · 27:55                                       │
└─────────────────────────────────────────────────────────────────┘
```

**Primitives.** `Masthead` (copper), `SegmentedControl` (tabs),
`WeeklyBars` (small-multiples bar chart), `ListRow` (Fitness variant).

**Specifics.**
- React Query migration (the v1 leftover task T-U045) finally lands.
- Workout type chips on rows: small tinted pills in soft copper /
  sage / amber based on type — but these are *category tints*, not
  the module hue, and they appear only on the workout row, not
  background.
- Delete confirms via `DeleteConfirmDialog` (the v1 leftover T-U046).
- Bars colored copper for completed days, hairline ink-faint for
  zero days.

**Copy.**
- Masthead artifact: `128 min this week · 5km yest`. Comma-free,
  terse.
- Types: lowercase (`run`, `gym`, `cycling`, `swim`). No
  abbreviation gymnastics.
- Empty: `No workouts logged.` plus `Add one above.`

### 7.7 Meals (cookbook)

**Layout shape.** Top: masthead with planned ratio. Below: a 7-day
week strip with meals as small cards (or empty slots). Below: tabs
for Plans / Recipes. Recipe view is a full editorial spread.

```
┌─────────────────────────────────────────────────────────────────┐
│ ▌ MEALS                                          4 / 7 planned   │  ← sage rule
└─────────────────────────────────────────────────────────────────┘

  Plans · Recipes

┌────────┬────────┬────────┬────────┬────────┬────────┬────────┐
│ MON    │ TUE    │ WED    │ THU    │ FRI    │ SAT    │ SUN    │
│        │        │        │        │        │        │        │
│ shak-  │        │ stir   │        │ pasta  │        │ omelet │
│ shuka  │   —    │ fry    │   —    │  bol.  │   —    │   —    │
│        │        │        │        │        │        │        │
│  +     │  +     │  +     │  +     │  +     │  +     │  +     │
└────────┴────────┴────────┴────────┴────────┴────────┴────────┘
```

**Primitives.** `Masthead` (sage), `WeekStrip` (7 day cards),
`MealCard`, `RecipeView` (the editorial spread, serif title +
ingredient list left + steps right).

**Specifics.**
- Recipe titles set in Fraunces 28px italic. Ingredients in body
  sans, left column. Steps in body-lg sans, right column.
- Quantities in mono (`2 tbsp`, `400g`). Tabular-nums.
- Saving a recipe inline with optimistic mutation.

**Copy.**
- Empty plan slot: just a `+` icon. No "Add meal" label — the icon
  is enough on hover.
- Recipe placeholder: `Recipe title` for title, no body placeholder.

### 7.8 Review (weekly column)

**Layout shape.** Editorial. Top: masthead with ISO week. Below: three
pull-quote slugs from the week's journals or notes, set in serif
italic. Below: five sections (Tasks completed, Notes written,
Transactions, Workouts, Meals) each a card with a tiny stat and a
list.

```
┌─────────────────────────────────────────────────────────────────┐
│ ▌ WEEK 20                                       MAY 11 – 17     │  ← plum rule
│ ▌                                                                │
│ ▌  Three things from this week                                  │
└─────────────────────────────────────────────────────────────────┘

  "Decide what you think is right and stick to it."
  — from Thursday's journal

  "The simplest version of this is to ship it on Friday."
  — from Tuesday's note

  "Less plan, more swing."
  — from Sunday's journal

────────────────────────────────────────────────────────────────────

  COMPLETED       12 tasks   ████████░░  80%   [list]

  WRITTEN          4 notes · 1,420 words      [list]

  SPENT          $148 across 9 transactions   [list]

  TRAINED        128 min over 4 sessions      [list]

  ATE             4 of 7 days planned         [list]
```

**Primitives.** `Masthead` (plum), `PullQuote` (serif italic),
`SectionStat` (label + number + meter + collapsible list),
`ListRow` migrations finally land for the inner rows.

**Specifics.**
- Three pull-quotes are pulled automatically from the week's
  longest-form journals or notes. If fewer than three exist,
  fewer render — never a placeholder quote.
- Each section card has a single primary stat in mono, a small meter
  if a target exists (Tasks completed vs Tasks created, Meals
  planned vs days), and a collapsible list.
- The "Carry forward" action — explicitly named, primary on each
  Tasks-completed row — is the single Review-specific verb.

**Copy.**
- Section titles: `COMPLETED` / `WRITTEN` / `SPENT` / `TRAINED` /
  `ATE`. Mono small-caps micro-labels. The action verb leads.
- Empty section: `Nothing.` in body-sm muted. No further apology.

### 7.9 Settings (utility drawer)

**Layout shape.** Calm, compact. Five tabs: `Workspace · Core ·
Backups · Integrations · Density`. Each tab is a `<SectionCard>`
list of clearly-labelled controls. No prose paragraphs.

```
┌─────────────────────────────────────────────────────────────────┐
│ Settings                                                        │
└─────────────────────────────────────────────────────────────────┘

  Workspace · Core · Backups · Integrations · Density

┌─────────────────────────────────────────────────────────────────┐
│  Appearance                                                     │
│  Theme              [○ Light  ● Dark  ○ System]                 │
│                                                                 │
│  Location                                                       │
│  City               [⌕  Warsaw, PL                            ] │
│                     Europe/Warsaw — used on Today               │
│                                                                 │
│  Session                                                        │
│  Status             ● Authenticated until Sat 16 May 18:00      │
│                     [Sign out everywhere]                        │
└─────────────────────────────────────────────────────────────────┘
```

**Specifics — what's removed.**
- **Longitude + Latitude inputs: deleted.** The user picks a city by
  search; the backend resolves coords. The UI never shows or
  collects them.
- **Timezone input: deleted as user-editable.** Derived from the
  resolved city. Shown as a meta-line beneath the city pill.
- **"Workspace preferences, capture infrastructure, and security
  controls." subheading: deleted.** Page title is enough.
- **"Toggle Theme" button in page header: confirmed removed** (v1
  did this; reaffirm).
- **Operational Guardrails block in SecurityPanel: confirmed
  removed** (v1 did this; the lingering separate file gets fully
  deleted in this plan).
- **AI panel's read-only inputs: confirmed removed** (v1 did this;
  reaffirm).
- **"Density" becomes a real tab** (not just a hidden setting): the
  fifth tab toggles comfortable / compact and is persisted per-user
  in localStorage.

**Copy.**
- Tab labels one word each.
- Form labels in sentence case, one to two words: `Theme`, `City`,
  `Currency`, `Timezone`, `Schedule`, `Status`.
- Status descriptions are facts, not advice. `Authenticated until
  Sat 16 May 18:00` not `Your session is currently active.`
- "Sign out everywhere" — one button, no description prose around it.

### 7.10 Login

**Layout shape.** A single centered card. Monogram top, password
field, primary button. No marketing copy. No quote.

```
                          ┌──────────────┐
                          │   [YD mark]  │
                          │              │
                          │   YeneDesk   │
                          │              │
                          │  ┌────────┐  │
                          │  │ ······ │  │
                          │  └────────┘  │
                          │              │
                          │  [ Sign in ] │
                          └──────────────┘
```

**Copy.**
- Heading: `YeneDesk`. No tagline.
- Password label: `Password`. No "Enter your password."
- Button: `Sign in`. No "Sign in to your workspace."
- Error: `Wrong password.` or `Server unreachable.` — three words
  max.

---

## 8. Component additions

Components added or substantially rebuilt for v2.5. Existing v1
primitives (`Button`, `Field`, `Input`, `Select`, `Badge`,
`StatusDot`, `Skeleton`, `Drawer`, `Dialog`, `ListRow`, `Table`,
`Toolbar`, `Card`, `Surface`, `IconButton`) are kept and re-used
unchanged unless noted.

| Primitive | Path | Role |
| --- | --- | --- |
| `Masthead` | `components/app/Masthead.jsx` | Page top band; props: `module` (sets hue), `kicker`, `title`, `subtitle`, `artifact` slot, `monogram` boolean |
| `Monogram` | `components/brand/Monogram.jsx` | YD mark; sizes `sm` (20px), `md` (28px), `lg` (40px) |
| `NowTile` | `pages/home/NowTile.jsx` | Today's "Now" editorial tile |
| `StatTile` | `components/data/StatTile.jsx` | Number + sparkline + delta + sub-label |
| `Sparkline` | `components/data/Sparkline.jsx` | Standalone hairline trend |
| `Meter` | `components/data/Meter.jsx` | Horizontal progress with pace marker |
| `WeekRibbon` | `components/data/WeekRibbon.jsx` | 7-day completion dots |
| `WeeklyBars` | `components/data/WeeklyBars.jsx` | 7-bar week chart |
| `DonutChart` | `components/data/DonutChart.jsx` | Recharts wrapper, lazy-loaded |
| `Balance` | `components/data/Balance.jsx` | Oversized mono currency display |
| `PullQuote` | `components/app/PullQuote.jsx` | Serif italic block with attribution line |
| `FloatingActionButton` | `components/app/FloatingActionButton.jsx` | Neutral ghost FAB |
| `KbdChip` | `components/ui/kbd-chip.jsx` | Keyboard hint pill, mono micro |
| `WeekStrip` | `pages/meals/WeekStrip.jsx` | 7-day meal plan strip |
| `MealCard` | `pages/meals/MealCard.jsx` | Single meal slot card |
| `RecipeView` | `modules/meals/RecipeView.jsx` | Editorial recipe spread |
| `RecurringDrawer` | `modules/finance/RecurringDrawer.jsx` | Recurring transaction form drawer (the v1 leftover) |
| `ShortcutsDialog` | `components/help/ShortcutsDialog.jsx` | The `?` help dialog (the v1 leftover) |

Each primitive has a unit smoke test covering its core slots and an
`aria-label` requirement where icon-only.

---

## 9. Removed non-functional elements

Concrete list, file:line where the removal lands.

| What | Where | Why |
| --- | --- | --- |
| Longitude input | `pages/settings/WeatherPanel.jsx` (current Latitude/Longitude fields) | Implementation detail; user picks a city, server resolves coords |
| Latitude input | same | same |
| Coordinates label | same | same |
| Timezone text input | same | Derived from resolved city; shown as meta-line, not editable |
| `Refresh` button on Today greeting | `pages/Home.jsx` masthead | React Query handles staleness; a manual refresh is admission that the auto-fetch can't be trusted |
| `Review` button on Today greeting | `pages/Home.jsx` masthead | Sidebar has Review; the button duplicates navigation |
| Daily quote ("Keep true. Never be ashamed...") | `pages/Home.jsx` masthead and any backend feed | Productivity apps that ship fortune cookies don't trust their own product |
| `Settings` subheading "Workspace preferences, capture infrastructure, and security controls." | `pages/Settings.jsx` `<PageHeader description>` | Paraphrases the title |
| `Tasks` subheading "Today, upcoming, done, and all tasks." | `modules/Tasks.jsx` `<PageHeader description>` | Same |
| `Inbox` subheading "Review, confirm, or cancel pending captures." | `pages/Inbox.jsx` `<PageHeader description>` | Same |
| `Notes` subheading "Capture notes and journals in one place." | `modules/Notes.jsx` | Same |
| `Finance` subheading "Budgets, recurring transactions, imports, and cash flow." | `modules/Finance.jsx` | Same |
| `Fitness` subheading "Workouts you log." | `modules/Fitness.jsx` | Same |
| `Meals` subheading "Meals you plan and recipes you save." | `modules/Meals.jsx` | Same |
| `Review` subheading "Look back at the week and decide what carries forward." | `pages/Review.jsx` | Same |
| Big check-circle hero icon on Tasks empty state | `modules/Tasks.jsx` | Hero icons are wasted space; the week ribbon and backlog count carry the page |
| "Capture it when it matters, then move on." | wherever it ships in v1 | Slogan |
| "All done. Nothing due today." | `modules/Tasks.jsx` empty state | Replaced by structural `Nothing today. · Backlog: 12 · Pull in one →` |
| `Private workspace v1` sidebar footer | `components/Sidebar.jsx` | Replaced by `Monogram` |
| "Inbox is clear. New captures will appear here." | `pages/Home.jsx` priority card | Replaced by `Inbox empty.` and a structural hint |
| "No notes yet. Capture one from anywhere with Command-K." | `pages/Home.jsx` priority card | Replaced by `No notes yet.` and a kbd hint chip |
| `SecurityPanel` as a separate exported component | `pages/settings/SecurityPanel.jsx` | Confirm v1 intent: Session controls live as a `Workspace` subsection; this file deletes |
| `BackupPanel` schedule input being a free-text field | `pages/settings/BackupPanel.jsx` | Becomes a `Select` with `off / daily / weekly` options |
| Static page-wide `Loader2` on Tasks / Notes / Finance / Fitness / Meals first-mount | listed files | Replaced by skeleton shells (v1 partially did this; reaffirm + extend) |
| The `font-data` class on the QuickActions title input | `pages/home/QuickActions.jsx:106` | Mono is for numbers, not titles |
| All uppercase tracking outside approved sites (Badge, DateGroupHeader, StatTile micro-label, KbdChip) | repo-wide | Final sweep |
| Static import of Recharts | `modules/components/FinanceOverview.jsx` | Becomes lazy |
| `routes.js` description strings | `lib/routes.js` | All shortened to ≤6 words each |

---

## 10. Copy rewrite (round 2)

Specific old → new pairs. The v1 sweep handled the worst offenders;
this round trims further. The agent runs the master grep in MV13 to
enforce.

| File:Line context | Old | New |
| --- | --- | --- |
| Today greeting card | `Good morning. 11°C · Partly Cloudy · Keep true. Never be ashamed of doing right. Decide what you think is right and stick to it.` | `Good morning.` (greeting); weather chip `11° Partly Cloudy` in masthead artifact; **no quote** |
| Today error banner | `Couldn't load your dashboard. Showing the last good copy.` | `Showing the last good data.` |
| Today, signal labels | `INBOX / pending review` | `INBOX / pending` |
| Today, signal labels | `SPEND / 0 this week` | `SPEND (7d)` with `↑ +12% vs last week` as live delta |
| Today, signal labels | `WORKOUTS / 0 min` | `WORKOUTS (7d)` with delta |
| Today, signal labels | `MEALS / 0 planned` | `MEALS / days planned` (with ratio number) |
| Today, priority card | `No priority tasks for today.` | (gone — NowTile owns this) `Nothing planned.` + structural hint |
| Today, priority card | `Inbox is clear. New captures will appear here.` | `Inbox empty.` |
| Today, priority card | `No notes yet. Capture one from anywhere with Command-K.` | `No notes yet.` + `⌘K` kbd chip |
| Tasks placeholder | `Add a task - e.g. "pay rent on the 1st"` | `Add a task — e.g. pay rent on the 1st` (em-dash, no smart quotes) |
| Tasks empty state | `All done. Nothing due today.` | `Nothing today.` |
| Tasks empty state | `Capture it when it matters, then move on.` | (deleted) |
| Tasks empty state structural hint | (none today) | `Backlog: 12 · oldest Apr 22 · Pull in one →` (link) |
| Tasks done section | `No recent completed tasks.` | `Nothing completed yet.` |
| Settings page | `Workspace preferences, capture infrastructure, and security controls.` | (deleted) |
| Settings → Workspace | `Local appearance preferences and the weather location used on the dashboard.` | (deleted) |
| Settings → Workspace → Appearance | `Theme` label | `Theme` |
| Settings → Workspace → Location | `Find City` placeholder `Berlin, Paris, Amsterdam` | `Search a city` |
| Settings → Workspace → Location | `City Name` label | `City` |
| Settings → Workspace → Session | `This browser session is active until [date].` | `Authenticated until {date}.` |
| Settings → Workspace → Session | `Browser access is protected by a server-issued admin session. Keep ADMIN_PASSWORD and SESSION_SECRET managed in the backend environment.` | (deleted) |
| Settings → Backups | `Encrypted snapshots include the local workspace tables and can be restored later.` | `Encrypted snapshots, restorable via the backup API.` |
| Settings → Backups | `Download a snapshot for offline storage or restore through the backup API.` | (deleted — duplicates) |
| Settings → AI | `Set the missing backend environment value to enable AI parsing.` | `Set the missing value on the server.` |
| Settings → AI status pill | `Connected / Not connected` | `Connected / Not connected` (keep — v1 fix) |
| Settings → Telegram | `Messages stay in preview mode until you confirm them. Use the CLI scripts for webhook set/delete operations in deployed HTTPS environments.` | (deleted) |
| Sidebar footer | `Private workspace v1` | (deleted — replaced by Monogram) |
| Login | (any marketing or session-explanation copy) | (deleted) |
| Inbox empty | `Inbox is clear.` | `Inbox empty.` |
| Notes search placeholder | `Search notes…` | `Search` |
| Notes empty | `No notes yet` | `No notes.` |
| Finance recurring placeholder | `monthly:1@09:00` | (deleted — structured form) |
| Finance recurring drawer | (any prose) | Field labels only: `Every`, `Day`, `Time` |
| Fitness empty | `No activities yet` | `No workouts logged.` |
| Meals empty | `No meal plans yet` | `Nothing planned this week.` |
| Review section labels | `Tasks completed`, etc. | `COMPLETED`, `WRITTEN`, `SPENT`, `TRAINED`, `ATE` (mono micro) |
| Review empty section | `No transactions this week.` | `Nothing.` |
| Toast: capture saved | `Capture saved` | `Saved.` |
| Toast: task updated | `Task updated` | `Done.` (only on completion) / `Saved.` (on edit) |
| Routes descriptions | each | Trim to ≤6 words: `Today / Inbox / Tasks today and upcoming / Notes and journals / Money in and out / Workouts / Meals and recipes / Weekly review / Workspace and integrations` |
| Logout aria-label | `Sign out` | `Sign out` (keep) |
| Sidebar collapsed mark | `YD` text | (replaced by `Monogram size="sm"`) |

Voice-rule grep added to MV13:

```
grep -rnE "you can|feel free|simply|just|please|let's|we'll|kept as|lightweight|capture it when|nothing to see" frontend/src
```

Target: 0 in any user-facing string.

---

## 11. Keyboard layer & command palette upgrade

YeneDesk should feel as fast as Linear. Every primary action gets a
binding; every page shows hints; every binding works without the
mouse.

### 11.1 Global bindings

| Key | Action |
| --- | --- |
| `⌘K` | Open command palette |
| `?` | Open shortcuts dialog |
| `G T` | Go to Today |
| `G K` | Go to Tasks |
| `G I` | Go to Inbox |
| `G N` | Go to Notes |
| `G F` | Go to Finance |
| `G M` | Go to Meals |
| `G W` | Go to Fitness (W for workout — T is taken by Today) |
| `G R` | Go to Review |
| `G S` | Go to Settings |
| `⌘.` | Toggle density |
| `⌘\` | Toggle sidebar |
| `Esc` | Close drawer / dialog / clear focus |

### 11.2 Per-page bindings

**Tasks:** `J / K` row nav · `X` complete · `E` edit · `D` delete ·
`N` new task (focus capture) · `/` search filter · `Z` undo last
completion.

**Notes:** `J / K` row nav · `⏎` open · `E` edit title · `D` delete ·
`N` new note · `/` search.

**Inbox:** `J / K` row nav · `A` apply · `E` edit · `R` reject ·
`/` search.

**Finance:** `J / K` row nav inside transactions · `N` new
transaction · `R` reconcile (future) · `/` search.

### 11.3 Command palette upgrade

Today the palette is navigation-only. v2.5 adds verbs:

- `add task <text>` — creates a task without leaving the palette.
- `add note <text>` — same for notes.
- `find <text>` — searches across notes, tasks, inbox.
- `spend <amount> on <category>` — adds a transaction.
- `go <module>` — navigation (alias for `G _`).
- `theme light` / `theme dark` / `theme system`.
- `density comfortable` / `density compact`.

Verbs are parsed as a small registry of command entries; each gets a
`run(args)` handler. The cmdk library already supports this pattern.

### 11.4 Tooltips show bindings

Every `IconButton` and primary action gets a tooltip
`{label} · {kbd}` showing the binding. Use the existing tooltip
pattern (Radix Tooltip if not already shipped — add as a dep if so).

---

## 12. Animation policy

Three permitted animations. Everything else is static.

1. **Route transition.** 120ms fade-in (`opacity 0 → 1`), no Y
   translation. `AnimatePresence` with `initial={false}`.
2. **Row state change.** When a task is checked, the row crosses
   through its title, dims to ink-subtle, and (after 400ms hold) the
   row collapses with a 180ms height transition. When a row is
   inserted, it expands from height 0 over 180ms.
3. **Drawer / dialog.** 180ms ease-out enter, 120ms ease-in exit.

Forbidden:
- Idle background animations (already gone in v1).
- Hover lift on rows or cards.
- Spring physics on chrome (only on Sidebar `layoutId` active
  indicator, which already exists).
- Cursor-followed glows, parallax, particle effects.

`prefers-reduced-motion`: zeroes all of the above. Already global in
v1; reaffirmed.

---

## 13. Task plan T-V001..T-V0xx

Tasks are numbered V-series to distinguish from v1's U-series.
Milestones MV0..MV13. Each task has a single verifiable check.

### MV0 — Brand layer (foundation)

Effort: ~5 agent-hours.

- **T-V001** — Rewrite color tokens to paper-workshop palette in
  `frontend/src/index.css` and `tailwind.config.js` per §4.1.
  Verifiable: `grep -nE "accent-cyan|primary|teal" frontend/src/index.css` returns 0 matches inside `:root`; `--sun` and `--sky` both defined; module hues `--m-{today,tasks,inbox,notes,finance,fitness,meals,review,settings}` all present.

- **T-V002** — Add Fraunces variable font via Google Fonts CSS import
  in `index.html`. Update `--font-display` to `'Fraunces', serif`.
  Verifiable: `grep -n "Fraunces" frontend/index.html frontend/src/index.css` returns ≥ 2 hits; rendered headings use the new family in a smoke test.

- **T-V003** — Build `Monogram` primitive at
  `components/brand/Monogram.jsx` per §4.3.
  Verifiable: unit test renders the SVG with rotated outer square and upright letters; size variants `sm | md | lg` all render.

- **T-V004** — Wire `Monogram` into sidebar header and login.
  Verifiable: `grep -rn "Monogram" frontend/src/components/Sidebar.jsx frontend/src/pages/Login.jsx` returns 2.

- **T-V005** — Add `data-density` attribute to `<body>` driven by a
  new `useDensity` hook persisted to `localStorage`. Update token
  CSS to respond.
  Verifiable: a unit test toggles density and asserts that `:root[data-density="compact"] --row-height` reads `36px`.

- **T-V006** — Sweep voice prose: delete all `<PageHeader description>`
  strings except on Settings sub-sections.
  Verifiable: `grep -rn "description=" frontend/src/pages frontend/src/modules` returns ≤ 6 (the Settings sub-sections only).

### MV1 — Primitives

Effort: ~8 agent-hours.

- **T-V007** — Build `Masthead` primitive at `components/app/Masthead.jsx`.
  Props: `module`, `title`, `kicker`, `artifact`, `monogram`.
  Verifiable: smoke test composes a masthead with kicker + title + artifact slot and asserts the left 2px rule's CSS var is `var(--m-{module})`.

- **T-V008** — Build `Sparkline` at `components/data/Sparkline.jsx` per §6.3.
  Verifiable: smoke test renders a polyline for 7 points; asserts no `axis`, `grid`, or `fill` props; latest-point dot is in the configured color.

- **T-V009** — Build `StatTile` at `components/data/StatTile.jsx` per §6.1.
  Verifiable: smoke test renders label, hero number, sparkline, delta, sub-label; asserts `tabular-nums` is on the number's class.

- **T-V010** — Build `Meter` at `components/data/Meter.jsx` per §6.2.
  Verifiable: smoke test renders bar, current/goal/percent values, and a pace marker when prop supplied.

- **T-V011** — Build `WeekRibbon` at `components/data/WeekRibbon.jsx`.
  Verifiable: smoke test renders 7 dots; asserts the today index dot has `--m-today` color.

- **T-V012** — Build `WeeklyBars` at `components/data/WeeklyBars.jsx`.
  Verifiable: smoke test renders 7 bar elements with heights proportional to data.

- **T-V013** — Build `Balance` at `components/data/Balance.jsx`.
  Verifiable: smoke test renders 64px mono number with `tabular-nums`.

- **T-V014** — Build `PullQuote` at `components/app/PullQuote.jsx`.
  Verifiable: smoke test renders serif italic body + attribution line.

- **T-V015** — Build `FloatingActionButton` (neutral, not sun).
  Verifiable: smoke test asserts background is `var(--surface-card)`, border is `var(--ink-faint)`, NOT `--sun`.

- **T-V016** — Build `KbdChip` at `components/ui/kbd-chip.jsx`.
  Verifiable: smoke test renders mono micro key text.

- **T-V017** — Lazy-load Recharts via a `DonutChart` wrapper at `components/data/DonutChart.jsx`.
  Verifiable: built Today route bundle does not contain `recharts`.

### MV2 — Today

Effort: ~6 agent-hours.

- **T-V018** — Replace `Home.jsx` body with the editorial layout per §7.1.
  Verifiable: rendered tree has exactly one `Masthead` with `module="today"`; one `NowTile`; one `StatTile` ×4 stack; one `RecentFeed`; zero `grid-cols-3` in the file.

- **T-V019** — Build `NowTile` at `pages/home/NowTile.jsx`.
  Verifiable: renders serif task body, sun left-rule, three icon-buttons with kbd-chip tooltips.

- **T-V020** — Delete the Today error banner copy "Couldn't load your dashboard. Showing the last good copy." and replace with "Showing the last good data."
  Verifiable: `grep -n "last good copy" frontend/src/pages/Home.jsx` returns 0.

- **T-V021** — Remove the `Refresh` and `Review` buttons from the masthead.
  Verifiable: `grep -nE "Refresh|onRefresh" frontend/src/pages/Home.jsx` returns 0; `grep -nE "Review.*onClick" frontend/src/pages/Home.jsx` returns 0.

- **T-V022** — Remove the daily quote from `Home.jsx` and from `useDashboardData`'s consumed fields.
  Verifiable: `grep -nE "quote|stoic|wisdom" frontend/src/pages/Home.jsx frontend/src/hooks/useDashboardData.js` returns 0.

### MV3 — Tasks (ledger)

Effort: ~6 agent-hours.

- **T-V023** — Replace Tasks page chrome with `Masthead module="tasks"` + `WeekRibbon` artifact + backlog count subtitle.
  Verifiable: rendered tree has `Masthead` with `kicker="TASKS"` (or no kicker), `artifact={<WeekRibbon ...>}`.

- **T-V024** — Migrate all task rows to `ListRow` (Tasks variant) with mono due-date column and accent left-rule for overdue/today.
  Verifiable: `grep -nE "article|rounded-xl border|rounded-2xl border" frontend/src/modules/Tasks.jsx` returns 0 outside the dialog form.

- **T-V025** — Remove the centered `Loader2` page-level spinner on Tasks; render `Skeleton` rows instead.
  Verifiable: no top-level `<Loader2 .*animate-spin />` in `Tasks.jsx`'s render tree (still allowed inside mutation buttons).

- **T-V026** — Remove the empty-state CheckCircle2 hero icon and the line `Capture it when it matters, then move on.`
  Verifiable: `grep -nE "Capture it when it matters" frontend/src/modules/Tasks.jsx` returns 0; the empty-state branch contains no `<CheckCircle2 className="h-1[0-9]"` or larger.

- **T-V027** — Replace the Tasks empty state with the structural copy: `Nothing today.` + `Backlog: N · oldest {date} · Pull in one →`.
  Verifiable: the empty branch renders three elements with the expected text patterns; backlog count is wired to live data.

- **T-V028** — Add keyboard bindings J/K/X/E/D/N to Tasks (uses the v2.5 keyboard layer scaffolded in MV12).
  Verifiable: jsdom keyboard tests assert each binding triggers the corresponding handler.

### MV4 — Inbox (sorter)

Effort: ~5 agent-hours.

- **T-V029** — Replace Inbox chrome with `Masthead module="inbox"` + count-and-sources artifact.
  Verifiable: rendered tree has the artifact slot populated with `3 · 2 TG · 1 email`-style chip.

- **T-V030** — Migrate the three hand-rolled `rounded-2xl/rounded-xl border-border/60` containers to `ListRow` + a two-pane shell.
  Verifiable: `grep -nE "rounded-2xl border border-border/60|rounded-xl border border-border/60" frontend/src/pages/Inbox.jsx` returns 0 (this is the v1 leftover finally fixed).

- **T-V031** — Replace `Confirm` / `Cancel` / `Edit` button labels with `Apply` / `Reject` / `Edit`. Apply is sun-filled; Reject is ghost destructive (border, no fill).
  Verifiable: `grep -nE ">Confirm</|>Cancel</" frontend/src/pages/Inbox.jsx` returns 0; `>Apply</` appears.

- **T-V032** — Active capture detail heading set in Fraunces 24px.
  Verifiable: rendered detail heading has `font-display` class or equivalent.

### MV5 — Notes (notebook)

Effort: ~6 agent-hours.

- **T-V033** — Replace Notes chrome with `Masthead module="notes"` + folio artifact.
  Verifiable: folio artifact renders count, words, last-edit timestamp.

- **T-V034** — Migrate the per-note card to `ListRow` with serif title; titles use `font-display` weight 500 17px.
  Verifiable: a snapshot test asserts the rendered title element carries the display class.

- **T-V035** — Adopt the two-pane layout (list left, editor right) on ≥1024px; mobile keeps list-only with drawer.
  Verifiable: rendered tree on a 1280×800 viewport contains both a `NotesList` and a `NotesEditor` side-by-side.

- **T-V036** — Notes mutations optimistic.
  Verifiable: `saveNoteMutation` uses `onMutate` + `setQueryData` and `onError` rollback.

- **T-V037** — Empty-state copy: `No notes.` + `Press ⌘K to start one.` kbd chip.
  Verifiable: rendered empty branch shows the kbd chip and not the v1 "No notes yet. Capture one from anywhere with Command-K."

### MV6 — Finance (accounts book)

Effort: ~8 agent-hours.

- **T-V038** — Replace Finance chrome with `Masthead module="finance"` + month/balance/burn artifact (`Balance` + `Meter`).
  Verifiable: rendered masthead contains a `Balance` element with 64px mono and a `Meter` element with the live burn data.

- **T-V039** — Build the donut + category list block per §7.5. Donut via lazy `DonutChart`.
  Verifiable: built Finance route bundle no longer contains `recharts` in the Today bundle but does in the Finance bundle.

- **T-V040** — Move recurring form into `RecurringDrawer` with structured fields `Every / Day / Time`. The string `monthly:1@09:00` is constructed on save, never typed.
  Verifiable: `grep -nE "monthly:1@09:00|recurrence_rule.*placeholder" frontend/src/modules/Finance.jsx` returns 0; `RecurringDrawer.jsx` exists.

- **T-V041** — Migrate `TransactionList`, `CategoryList`, `MealPlanList`, `RecipeList` to `ListRow`.
  Verifiable: `grep -nE "rounded-xl border border-border|rounded-2xl border border-border" frontend/src/modules/components/TransactionList.jsx frontend/src/modules/components/CategoryList.jsx frontend/src/modules/components/MealPlanList.jsx frontend/src/modules/components/RecipeList.jsx` returns 0.

- **T-V042** — Sweep hardcoded palette colors (the v1 T-U048 leftover):
  - `Fitness.jsx:19-24` workout type tints → category-tint tokens.
  - `Finance.jsx:51` `bg-amber-500 / bg-emerald-500` → semantic tokens.
  - `toast.jsx`, `dialog.jsx` `bg-slate-950`, `bg-red-50`, etc. → token references.
  - `CategoryList`, `TransactionList`, `MealPlanList`, `shared.jsx` `bg-emerald-500/10` etc. → tokens.
  Verifiable: `grep -rnE "bg-(slate|gray|zinc|stone|emerald|amber|red|blue|cyan|violet|orange)-[0-9]" frontend/src` returns 0.

- **T-V043** — Finance optimistic mutations.
  Verifiable: `saveTransaction` and `saveCategory` use `onMutate` + `setQueryData`.

### MV7 — Fitness (logbook)

Effort: ~4 agent-hours.

- **T-V044** — Replace Fitness chrome with `Masthead module="fitness"` + minutes/last-workout artifact.
  Verifiable: artifact renders both values.

- **T-V045** — Build `WeeklyBars` block per §7.6.
  Verifiable: rendered chart has 7 bars colored copper; zero-day rendered as hairline.

- **T-V046** — Migrate Fitness to React Query via `useFitnessData` (the v1 leftover T-U045).
  Verifiable: `Fitness.jsx` imports no raw `apiFetch` for workouts; `useFitnessData.js` exists.

- **T-V047** — Replace `window.confirm` with `DeleteConfirmDialog` (the v1 leftover T-U046).
  Verifiable: `grep -n "window.confirm" frontend/src/modules/Fitness.jsx` returns 0.

### MV8 — Meals (cookbook)

Effort: ~5 agent-hours.

- **T-V048** — Replace Meals chrome with `Masthead module="meals"` + planned-ratio artifact.
  Verifiable: artifact renders `4 / 7 planned` mono.

- **T-V049** — Build `WeekStrip` + `MealCard` per §7.7.
  Verifiable: rendered Plans tab has 7 `MealCard` slots in a flex row.

- **T-V050** — Build `RecipeView` editorial spread (serif title + ingredients left + steps right).
  Verifiable: viewing a recipe renders `font-display` title and two columns.

### MV9 — Review (weekly column)

Effort: ~4 agent-hours.

- **T-V051** — Replace Review chrome with `Masthead module="review"` + ISO week artifact.
  Verifiable: artifact renders `Week 20 · May 11 – 17` mono.

- **T-V052** — Add three `PullQuote` slots at the top of Review, fed from week's longest-form notes/journals.
  Verifiable: when ≥3 long-form entries exist, three pull quotes render; when fewer, fewer render (no placeholders).

- **T-V053** — Rebuild section blocks per §7.8 (mono micro-label section titles, `Meter` where a target exists).
  Verifiable: rendered Review has 5 sections each labelled `COMPLETED / WRITTEN / SPENT / TRAINED / ATE`.

### MV10 — Settings (utility drawer)

Effort: ~5 agent-hours.

- **T-V054** — Remove Latitude, Longitude, and Timezone (as editable) inputs from WeatherPanel. The location is a single search box; coords and TZ are derived server-side, shown read-only as a meta-line beneath the city pill.
  Verifiable: `grep -nE "latitude|longitude|Latitude|Longitude" frontend/src/pages/settings/WeatherPanel.jsx` returns 0.

- **T-V055** — Restructure tabs to `Workspace · Core · Backups · Integrations · Density`. The v1 4-tab structure adds Density as a fifth tab.
  Verifiable: `SETTINGS_SECTIONS.map(s => s.id)` equals `['workspace','core','backups','integrations','density']`.

- **T-V056** — Workspace tab contains exactly three subsections: Appearance, Location, Session. SecurityPanel.jsx file is deleted entirely; its contents moved inline as a Session subsection of WeatherPanel — but extracted into a `SessionStatus` component (not nested-render hack).
  Verifiable: `ls frontend/src/pages/settings/SecurityPanel.jsx 2>/dev/null` returns nothing; `SessionStatus.jsx` exists; Workspace tab renders three subsections.

- **T-V057** — Build the Density tab: a single radio of `Comfortable · Compact` that flips the `data-density` attribute.
  Verifiable: selecting Compact updates `document.body.dataset.density` to `compact` and persists to localStorage.

- **T-V058** — Convert BackupPanel's schedule input to a `Select` with `off / daily / weekly`.
  Verifiable: `grep -n 'name="backup.schedule"' frontend/src/pages/settings/BackupPanel.jsx` shows a `<Select>` not an `<Input>`.

- **T-V059** — Settings → AI and Settings → Telegram remain status pages (v1 already converted). Reaffirm no `disabled` inputs.
  Verifiable: `grep -n "disabled" frontend/src/pages/settings/AiPanel.jsx frontend/src/pages/settings/TelegramPanel.jsx` returns 0.

### MV11 — Login + brand mark

Effort: ~2 agent-hours.

- **T-V060** — Rebuild Login per §7.10. Single centered card, Monogram top, single password input, single Sign in button. No marketing copy.
  Verifiable: `grep -nE "workspace|capture|secure|private" frontend/src/pages/Login.jsx` returns 0 (no marketing words).

### MV12 — Keyboard layer & command palette upgrade

Effort: ~6 agent-hours.

- **T-V061** — Build `useKeybindings` hook with global + per-page registries.
  Verifiable: a smoke test registers a binding and asserts the handler fires on keydown.

- **T-V062** — Wire all global bindings from §11.1.
  Verifiable: `?` opens `ShortcutsDialog`; `G T` navigates to `/`; `⌘.` toggles density.

- **T-V063** — Build `ShortcutsDialog` at `components/help/ShortcutsDialog.jsx` (the v1 leftover T-U051).
  Verifiable: dialog renders sections per page with kbd chips for every binding.

- **T-V064** — Upgrade CommandPalette to support verbs (`add task X`, `find X`, `spend X on Y`, `theme light`, `density compact`).
  Verifiable: typing `add task buy milk` in the palette creates a task without leaving; integration test asserts.

- **T-V065** — Add tooltips with kbd chips to every `IconButton` and primary action.
  Verifiable: a smoke test asserts the Today FAB tooltip text matches `Add · N`.

### MV13 — Polish: copy sweep, animation, perf, a11y

Effort: ~5 agent-hours.

- **T-V066** — Master copy grep.
  Verifiable: this command returns 0:
  ```
  grep -rnE "you can|feel free|simply|just|please|let'?s|we'?ll|kept as|lightweight|capture it when|nothing to see|coming soon|placeholder|TODO|TBD|WIP|to be|for now" frontend/src
  ```

- **T-V067** — Slogan / fortune-cookie sweep.
  Verifiable: `grep -rnE "Capture it when|Decide what you think|Keep true|Never be ashamed" frontend/src` returns 0.

- **T-V068** — Uppercase audit pass two — reduce remaining `uppercase` usages to the v2.5 approved sites: Badge, DateGroupHeader, StatTile micro-label, KbdChip, MastheadArtifact micro-labels, Review section labels.
  Verifiable: `grep -rn "uppercase" frontend/src | wc -l` returns ≤ 12 and every hit is in an approved site.

- **T-V069** — Animation policy enforcement. Remove any hover-lift transforms on cards/rows. Remove framer-motion from primitives that don't list animations in §12.
  Verifiable: `grep -rnE "hover:translate-y|hover:scale|animate-pulse" frontend/src` returns 0 outside Skeleton.

- **T-V070** — Bundle size measurement. Run `vite build`. Today route < 240 KB gzipped (a 20 KB lift from v1's 220 KB target because Fraunces is added, but the Recharts split should net out). Other routes < 280 KB gzipped each.
  Verifiable: measure and paste numbers into the PR description.

- **T-V071** — Lighthouse a11y pass.
  Verifiable: a11y score ≥ 95 on Today, Tasks, Notes, Finance, Settings.

- **T-V072** — Final visual smoke: capture a screenshot of every page and verify the 3-second test — can a viewer identify the page from the masthead artifact alone? (Manual; PR description includes the screenshots.)
  Verifiable: PR description includes 9 screenshots and a one-line caption per page.

---

## 14. Effort summary & ordering

| Milestone | Theme | Tasks | Agent-hours |
| --- | --- | --- | --- |
| MV0 | Brand layer | T-V001..T-V006 | 5 |
| MV1 | Primitives | T-V007..T-V017 | 8 |
| MV2 | Today | T-V018..T-V022 | 6 |
| MV3 | Tasks | T-V023..T-V028 | 6 |
| MV4 | Inbox | T-V029..T-V032 | 5 |
| MV5 | Notes | T-V033..T-V037 | 6 |
| MV6 | Finance | T-V038..T-V043 | 8 |
| MV7 | Fitness | T-V044..T-V047 | 4 |
| MV8 | Meals | T-V048..T-V050 | 5 |
| MV9 | Review | T-V051..T-V053 | 4 |
| MV10 | Settings | T-V054..T-V059 | 5 |
| MV11 | Login + mark | T-V060 | 2 |
| MV12 | Keyboard + palette | T-V061..T-V065 | 6 |
| MV13 | Polish | T-V066..T-V072 | 5 |
| **Total** | | **72 tasks** | **75 agent-hours** |

Ordering rationale: MV0 + MV1 land the foundation invisibly. MV2
delivers the biggest visible win (Today is the page users open first
and most often). Module milestones follow user-priority order. MV12
sits late because it depends on primitives + per-page action handlers
being in place. MV13 is the no-regression gate.

Within each milestone, work in commit clusters — one commit per task
or per tight cluster of related tasks. Each commit message names the
task IDs it closes (e.g. `T-V018, T-V019: Today editorial layout`).
After each milestone, re-run that milestone's verifiable checks and
the global tests. Don't move on if a task is partial.

---

## 15. Non-negotiables for the executing agent

1. **No shortcuts on migrations.** If a task says "migrate to
   `ListRow`," the page actually uses `ListRow` for every row. Not
   "renamed a class so the grep passes."
2. **No invented architecture.** If a task says "delete SecurityPanel
   and inline as a Session subsection," do not have another panel
   import-and-render it. Read §7.9 and follow it.
3. **No feature removal.** Every feature reachable today is reachable
   after this plan. Relocated, relabeled, restyled — never deleted.
4. **No new dependencies** beyond Fraunces (Google Fonts CSS) and
   Radix Tooltip (if not already present), unless a task names one.
5. **Voice is a hard contract.** If a string violates §4.5, it gets
   rewritten. No exceptions for "but the user wanted to see…"
6. **Bundle and a11y measurements are mandatory.** Paste the numbers
   into the PR description. Don't skip MV13.
7. **The brand pivot (sun replaces teal as primary) is the most
   consequential decision.** Before MV0, the agent should post a
   one-line confirm-or-revert request to the user. If reverted, MV0
   keeps teal as primary and the rest of the plan composes around it.

---

## 16. Out of scope (considered and rejected)

- **Custom icon family.** Lucide is fine for v2.5. A bespoke icon set
  is the v3 conversation.
- **Paid display fonts (Tiempos, PP Editorial New).** Fraunces is
  free, variable, and tasteful. Upgrade if a budget appears.
- **Dark mode redesign beyond token mirroring.** The new tokens
  define both modes; this plan does not redesign dark separately.
- **Hand-drawn or signature illustrations beyond the monogram.**
  Brand work; out of scope.
- **Time-of-day surface shifts.** Gimmick at 40 opens per day.
- **Mobile-app-shaped layouts.** This plan ships responsive
  breakpoints but does not redesign for touch-first.
- **Backend changes.** None beyond hiding lat/lng/tz from the UI.
  The columns stay; the UI never reads or writes them directly.
- **Tasks reordering UX redesign.** The shipped reorder buttons stay;
  drag-and-drop is a v3 conversation.
- **Multi-currency support.** A single workspace currency is the
  current model; preserved.
- **Removing the Logs `/logs → /fitness` redirect.** v1 kept it for
  bookmark friendliness; preserved.

---

## 17. iOS consistency notes (record-only)

Where the web design diverges from `ios/YeneDeskNative` in a way that
matters, the divergence is recorded here so iOS can adopt the same
vocabulary later.

- **Color tokens.** iOS should adopt the same paper-cream / sun / module
  hue system, named identically. The `--sun` primary replaces any cool
  teal in iOS too.
- **Typography pair.** Fraunces SF Pro Rounded fallback (Fraunces is
  not bundled in iOS-system fonts); the iOS app can substitute New
  York or a SF-derived display face for editorial moments.
- **Mastheads.** Every iOS screen gets the same masthead artifact slot;
  the SwiftUI implementation is a separate task.
- **Voice rules.** All §4.5 rules apply 1:1 in iOS strings.
- **Routes order.** Match the web sidebar order (Today / Tasks /
  Inbox / Notes / Finance / Fitness / Meals / Review / Settings).

These are flagged, not implemented.

---

## 18. Stop condition

`UI_OVERHAUL_PLAN_V2_5.md` exists. The brand-pivot question is
posted to the user. Every task T-V001..T-V072 has a passing
verifiable check after its milestone. Bundle sizes and Lighthouse
scores are pasted in the PR description. Nine screenshots — one per
module — are pasted in the PR description. The 3-second identification
test passes for each: the page is identifiable from its masthead
artifact alone.

Then stop.

```
V2.5 PAPER WORKSHOP PLAN READY.
Tasks: 72 across 14 milestones
Primitives added: 17
Pages redesigned: 9
Removed elements: 24
Estimated effort: 75 agent-hours
```
