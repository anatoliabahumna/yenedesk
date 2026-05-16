# YeneDesk UI Overhaul Plan — v3.0: "Neon Zen & The Invisible Assistant"

Companion and upgrade to `UI_OVERHAUL_PLAN_V2_5.md`. v2.5 brought discipline and a "paper workshop" metaphor. It made the app calm, structured, and consistent. v3.0 makes it *energetic, premium, and relentlessly actionable*.

After v2.5, the app is a reliable ledger. But a ledger is passive. It waits for you to type. It shows you static numbers. The paper metaphor, while tasteful, limits the ceiling of digital affordances. v3.0 takes the foundation of v2.5 and injects **character, taste, and high-frequency energy** while aggressively maintaining the zero-clutter philosophy.

YeneDesk becomes an **Invisible Assistant** wrapped in a **Dark Future Glassmorphism / Neon Zen** aesthetic. We replace static forms with natural-language Magic Input. We replace raw stat tiles with ActionTiles that calculate insight. We eliminate the last vestiges of senseless copywriting, non-functional inputs (longitude/latitude), and apologies for empty states.

The visual ambition: a screenshot of any one page in YeneDesk should look like a frame from a premium sci-fi interface — dark, deep, illuminated strictly by actionable data in vibrant neon, with no noise.

This plan assumes v2.5 concepts (or v1 structure) are in place. It is a fresh, executable plan. Hand it to a fresh agent.

---

## 1. Premise & non-goals

### 1.1 The metaphor

**Neon Zen.** A single user's command deck in deep space. Obsidian is the substrate — infinite, unlit voids (`--surface-void`). Depth is achieved not by skeuomorphic shadows, but by translucent, blurred glass panels (`--surface-glass`). Energy is achieved by hyper-saturated neon gradients (Cyan, Saffron, Plasma) used *exclusively* for data trends, active states, and focus elements.

This is not a chaotic cyberpunk interface. It is "Zen". Linear's discipline combined with Copilot Money's visual dopamine. There are no decorative borders, no particle effects, no "gaming" aesthetics. The metaphor informs *contrast, focus, intelligence, and speed*.

### 1.2 Non-goals

- No framework swap, no Tailwind migration away from standard CSS vars.
- No removed core features. Every feature reachable today is reachable after this plan, but likely relocated or accelerated.
- No decorative motion gimmicks: no parallax scroll, no cursor-following ambient glows, no 3D tilting cards. Motion is reserved for data-load and state changes.
- No AI redesign (owned by `AI_OVERHAUL_PLAN.md`), *except* for the UI shell of the new Magic Input.
- No iOS implementation. The web is in scope; iOS gets consistency notes in an appendix.
- No complex multi-field forms for routine entries (Tasks, Transactions).

### 1.3 Brand decision the agent must surface for confirmation

**Pivoting to Dark-Mode First (Void + Neon).** This is a deliberate aesthetic pivot from the warm, paper-cream of v2.5. If the user rejects the Dark Future aesthetic, the agent should pause and confirm before MV0. If rejected, the agent can fall back to a "Light Glass" mode, but the Void + Neon is the intended upgrade.

---

## 2. Inspiration map

Five concrete references, each contributing a defined principle. The goal is *informed reuse*, not copy.

| Source | What we take | What we reject |
| --- | --- | --- |
| **Linear** | Dark-first discipline, opacity-driven elevation, obsessive alignment, Command-K as the center of the universe, Inter UI. | Their heavy enterprise/team-focused chrome. |
| **Copilot Money** | Neon gradients on dark backgrounds, massive numbers that mean something, "obvious where money is going without reading", highly actionable insights. | iOS-native chrome, pastel fill charts. |
| **Amie** | Joyful micro-animations, vibrant accents that pop against neutral backgrounds, natural language capture parsing as you type. | The calendar-centric layout, chatty voice. |
| **Vercel Dashboard** | Glassmorphism (`backdrop-filter`) for floating menus, absolute minimalism in data presentation, geometric sparklines. | The developer-tool dense tables. |
| **Tufte (Actionable)** | Sparklines with context. Small multiples. No axes. But we add the *insight delta* layer (what the trend implies). | Historical-only view; we look forward. |

---

## 3. Design principles

Eight lines, applied to every screen. If a design move violates one, delete or rework.

1. **Void before chrome.** The page is deep space. Cards are glass floating above it. The default is absolute darkness illuminated only by data.
2. **Numbers are the hero.** Where a number matters — a balance, a count, a trend — it is set in geometric display type (Space Grotesk), sized 28–64px. It is never "Spend: $100". It is just "$100".
3. **Data must be actionable.** A number without context is noise. Every metric must include a trend (sparkline) and an insight (e.g., "Safe: $40/day").
4. **Color is electricity.** Neon Saffron, Cyan, and Emerald are energy. They mark *now, positive trends, and focus*. Gray/Ink is inactive. Color used for a massive background fill is banned.
5. **Magic Input over forms.** The user should never click "Add", then click "Title", then click "Date", then click "Save". One input string: "Pay rent Friday".
6. **Animation proves state.** Data rising, sparklines drawing, tasks striking through and fading. No idle motion. 
7. **Typography creates hierarchy.** Display Geometric (Space Grotesk) for numbers and hero moments. UI Sans (Inter) for labels. Mono (JetBrains) for raw data/code.
8. **Absolute verbal silence.** Present tense. No quotes. No greetings beyond the absolute minimum. No apologies ("You have no tasks"). Fact only: "0 Tasks".

---

## 4. Brand layer

### 4.1 Color System (Void & Neon)

The v2.5 palette is entirely replaced. The new palette is built for OLED blacks and high-dynamic-range neons.

#### Surfaces
```css
--surface-void:       240 10% 4%;     /* Page background, deep obsidian */
--surface-glass:      240 10% 10% / 0.6; /* Card background, translucent */
--surface-glass-hover:240 10% 15% / 0.8; /* Card hover */
--surface-border:     240 10% 20% / 0.4; /* Hairline borders on glass */
```

#### Ink (Text)
```css
--ink-pure:          0 0% 100%;       /* Pure white, hero numbers only */
--ink-primary:       240 10% 90%;     /* Primary text, off-white */
--ink-muted:         240 10% 60%;     /* Secondary text, labels */
--ink-faint:         240 10% 30%;     /* Placeholders, structural lines */
```

#### Neon Energy (Accents & State)
These are 100% saturation, high-lightness hues. Used for text glows, hairline borders, and sparklines.

```css
--neon-saffron:      36 100% 55%;     /* Primary action, Today, Focus */
--neon-saffron-glow: 36 100% 55% / 0.2;
--neon-cyan:         190 100% 50%;    /* Tech, Notes, Info */
--neon-plasma:       320 100% 60%;    /* Review, Creative, Meals */
--neon-emerald:      150 100% 45%;    /* Finance, Positive trends, Done */
--neon-crimson:      348 100% 55%;    /* Overdue, Negative trends, Destructive */
```

#### Module Hues (Peripheral only)
Used on masthead artifacts and active sidebar icons.

```css
--m-today:    var(--neon-saffron);
--m-tasks:    var(--ink-primary);
--m-inbox:    var(--neon-cyan);
--m-notes:    var(--neon-plasma);
--m-finance:  var(--neon-emerald);
--m-fitness:  28 100% 55%;      /* Neon Orange */
--m-meals:    var(--neon-plasma);
--m-review:   270 100% 65%;     /* Neon Purple */
--m-settings: var(--ink-muted);
```

### 4.2 Typography

#### Display Geometric — Space Grotesk (Google Fonts, free)
Replaces Fraunces. We want futuristic, wide, and aggressive legibility.
- Balance ($1,240) — 64px, weight 600.
- ActionTile Numbers (148) — 40px, weight 500.
- NowFocus Tile — 32px, weight 500.

#### UI Sans — Inter
Already shipped. Used everywhere else.

#### Data Mono — JetBrains Mono
Already shipped. Used strictly for:
- Developer logs.
- Kbd chips (`⌘K`).
- Raw timestamps (`14:32:00`).

### 4.3 Signature glyph — The Neon Prism
Replaces the tilted YD monogram.
- A 24x24 SVG.
- An isometric wireframe prism drawn in 1px `--ink-muted`.
- On hover, the edges of the prism light up in `--neon-saffron`.
- Minimalist, silent, tech-forward.

### 4.4 Type scale

```css
--text-micro:        10px / 1.40 / +0.05em  (Caps labels, tags)
--text-label:        12px / 1.40 / 0        (Input labels)
--text-body-sm:      13px / 1.50 / 0        (Meta, secondary)
--text-body:         14px / 1.50 / 0        (Default body)
--text-subhead:      16px / 1.40 / -0.01em  (Section titles)
--text-heading:      20px / 1.30 / -0.02em  (Modal titles)
--text-display-sm:   28px / 1.20 / -0.02em  (Note titles, Space Grotesk)
--text-display:      40px / 1.15 / -0.03em  (ActionTile Numbers)
--text-massive:      64px / 1.00 / -0.04em  (Balance)
```

### 4.5 Voice: The "Silence" Rule

A strict zero-tolerance policy for conversational UI. 
- **No Greetings:** No "Good morning." The user has a clock.
- **No Apologies:** "No tasks today" becomes `0 Tasks`.
- **No Slogans:** All motivational text is instantly deleted.
- **Data Leads:** Labels follow the data. `$148 Spent` not `Spent: $148`.
- **No Subheadings:** The page title is enough.

### 4.6 Glassmorphism & Density

- **Glass Panels:** All cards use `background: var(--surface-glass); backdrop-filter: blur(12px); border: 1px solid var(--surface-border);`.
- **Density:** Compact by default. We assume a power user. Row height 36px, card padding 16px.

---

## 5. Actionable Metrics System

### 5.1 The ActionTile

Replaces the v2.5 `StatTile`. It doesn't just show data; it computes insight.

```text
┌──────────────────────────────────────────────┐
│ SPEND (7D)                                   │ ← micro label, ink-muted
│                                              │
│ $148           [Gradient Sparkline ▅▇▃▅▆]    │ ← 40px Space Grotesk, Sparkline right
│                                              │
│ ↓ 12% vs avg   •   Safe: $40/day             │ ← insight line
└──────────────────────────────────────────────┘
```

**Specification:**
- Background: `surface-glass`. Hover: subtle neon glow on border.
- Sparkline: SVG path. Uses `url(#neon-gradient)` corresponding to the metric's health (Emerald for good, Crimson for bad).
- Insight Line: Body-sm. 
  - *Finance:* "Safe: $X/day" or "Warning: High Burn".
  - *Inbox:* "Oldest: 3d ago".
  - *Tasks:* "Pace: +2/day".

### 5.2 The Burn Rate Meter

Replaces the standard progress bar. Used for Finance and Goals.

```text
┌───────────────────────────────────────────────────┐
│ $1,240                                            │
│ ███████████▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏               │
│ ▲ today's pace                                    │
└───────────────────────────────────────────────────┘
```
- The bar is a 4px tall glowing line. 
- If current burn is behind the pace arrow, the bar is Emerald. If ahead, the segment past the arrow glows Crimson.

### 5.3 Magic Input (The Central Nervous System)

Replaces all `CaptureInput` forms.
- **Location:** Floating pill bottom center, or summoned via `⌘K` command palette.
- **UI:** A glowing input with a pulsing cursor.
- **Parser UI:** As the user types, badges appear below the text.
  - User types: `Buy groceries $45`
  - Parser shows: `[Task] [Due: Today] [Cost: $45]`
  - Hit `Enter`. Handled.

---

## 6. Page-by-page redesigns

### 6.1 Today (Command Center)

**Layout shape.** Grid layout. No editorial column. Top: NowFocus. Middle: ActionTiles. Bottom: Action Queue.

```text
┌─────────────────────────────────────────────────────────────────┐
│  [YD Prism]                                          09:42 AM   │ ← Void masthead
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│ NOW FOCUS                                                       │
│                                                                 │
│ Deploy the v3.0 codebase                                        │ ← 32px Space Grotesk
│ ─                                                               │
│ [Complete] [Snooze]                                             │
└─────────────────────────────────────────────────────────────────┘

┌──────────────────────────┐  ┌──────────────────────────┐
│ INBOX                    │  │ SPEND (7D)               │
│ 3        ▁▂▂▃▄▅▇         │  │ $148      ▃▂▅▃▁▂▄        │
│ Oldest: 2d ago           │  │ Safe: $40/day            │
├──────────────────────────┤  ├──────────────────────────┤
│ WORKOUTS                 │  │ MEALS                    │
│ 128m      ▂▄▁▃▂▅▆        │  │ 4 / 7    ▁▂▃▄▄▄▄         │
│ Pace: +10%               │  │ On Track                 │
└──────────────────────────┘  └──────────────────────────┘

                                                       [Magic Input Pill]
```

**Primitives:** `ActionTile` x4, `NowFocusCard`, `MagicInput`.
**Specifics:**
- Masthead is nearly empty. The clock replaces the date kicker.
- `NowFocusCard` commands 100% width on top. It dictates the single most important action.
- ActionTiles are in a 2x2 grid.
- No "Recent" feed. If it's not actionable, it's not on the Today screen.
- Floating `MagicInput` at the bottom instead of a FAB.

### 6.2 Tasks (The Action Queue)

**Layout shape.** Left sidebar for tags/filters, right main area for draggable glass cards.

```text
┌─────────────────────────────────────────────────────────────────┐
│ ▌ TASKS                                        12 Backlogged    │
└─────────────────────────────────────────────────────────────────┘

  [ Today ]  [ Upcoming ]  [ Done ]

┌─────────────────────────────────────────────────────────────────┐
│  09:00   Deploy the v3.0 codebase                 [Tag] [Tag]   │ ← Glass card row
│ ─────────────────────────────────────────────────────────────── │
│  12:30   Reply to landlord                        [Tag]         │
│ ─────────────────────────────────────────────────────────────── │
│  tue     Order groceries                                        │
└─────────────────────────────────────────────────────────────────┘
```

**Specifics:**
- Checkboxes are gone. You complete a task by swiping it right (touch/trackpad) or pressing `X` while focused, or clicking the row and hitting the "Complete" action.
- The completion animation is a neon flash (emerald) traversing the card left to right before the card shrinks to 0 height.
- Empty state: `0 Tasks.` in the center. Nothing else.

### 6.3 Inbox (The Sorter)

**Layout shape.** High-speed triage list. Two panes.

```text
┌─────────────────────────────────────────────────────────────────┐
│ ▌ INBOX                                         3 Pending       │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────┬───────────────────────────────────────┐
│ 10:30am                 │  Rent question                        │ ← Space Grotesk
│ Rent question           │  ─                                    │
│                         │  Could you remind me to pay rent      │
│ 09:12am                 │  on the first of next month?          │
│ Idea for project        │                                       │
│                         │  [Apply as Task] [Discard]            │
└─────────────────────────┴───────────────────────────────────────┘
```

**Specifics:**
- Extremely tight density. 
- Fast triage via keyboard (`A` for Apply, `D` for Discard).

### 6.4 Notes (The Void Book)

**Layout shape.** Code-editor aesthetic. Monospace headers, clean typography.

```text
┌─────────────────────────────────────────────────────────────────┐
│ ▌ NOTES                                 128 Notes · 41k Words   │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────┬───────────────────────────────────────┐
│ /search...              │  UI Overhaul V3                       │ ← Space Grotesk 28
│ ───────────────         │  ─                                    │
│ UI Overhaul V3          │  The premise of this document is...   │
│ Friday Journal          │                                       │
│ Reading List            │                                       │
└─────────────────────────┴───────────────────────────────────────┘
```

### 6.5 Finance (The Pulse)

**Layout shape.** Massive 64px hero number. Burn rate meter. Category list.

```text
┌─────────────────────────────────────────────────────────────────┐
│ ▌ FINANCE                                          MAY 2026     │
│                                                                 │
│  $1,240                                                         │ ← Space Grotesk 64px
│  █████████████▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏                                   │ ← Neon Burn Meter
│  ▲ pace                                                         │
└─────────────────────────────────────────────────────────────────┘

  [ Donut Chart (Hollow Neon Rings) ]    Food        $384   31%
                                         Transport   $210   17%
                                         Rent        $200   16%
```

**Specifics:**
- Donut chart uses hollow neon 2px strokes. No fills.
- Recurring transactions form is dead. It's now just a list view; adding is done via Magic Input (`Add $50 monthly for Internet`).

### 6.6 Fitness (The Log)

**Layout shape.** Small-multiples bar chart of intensity.

```text
┌─────────────────────────────────────────────────────────────────┐
│ ▌ FITNESS                             128m This Week            │
└─────────────────────────────────────────────────────────────────┘

  [Mon] [Tue] [Wed] [Thu] [Fri] [Sat] [Sun]
    ▆     ▃     —     ▅     ▂     ▇     —      ← Neon Saffron Bars
```

### 6.7 Meals (The Matrix)

**Layout shape.** A 7-day strip of minimal slots.

```text
┌─────────────────────────────────────────────────────────────────┐
│ ▌ MEALS                                        4/7 Planned      │
└─────────────────────────────────────────────────────────────────┘

  MON      TUE      WED      THU      FRI      SAT      SUN
 [Pasta]  [ — ]    [Salad]  [ — ]    [Steak]  [ — ]    [ — ]
```

### 6.8 Review (The Audit)

**Layout shape.** Pure data. No quotes.

```text
┌─────────────────────────────────────────────────────────────────┐
│ ▌ WEEK 20                                      MAY 11 – 17      │
└─────────────────────────────────────────────────────────────────┘

  COMPLETED       12        ████████░░  80%
  WRITTEN         4,120w    ██████████  +12%
  SPENT           $148      ████░░░░░░  Safe
  TRAINED         128m      ██████░░░░  -5%
```
- The pull quotes from v2.5 are deleted. The Review is an audit, not a diary.

### 6.9 Settings (The Node)

**Layout shape.** Extreme minimalism. 
- **Latitude/Longitude/Timezone: DELETED.** Replaced by a single `City` search box that auto-resolves coordinates in the background.
- **Theme:** Instant toggle `[Void] [Glass]`.
- **Density:** `[Standard] [Compact]`.

### 6.10 Login (The Gate)

- Deep void background. Center glass card. Neon Prism logo. Password input. `[ Enter ]`. Zero marketing copy.

---

## 7. Component additions

Components built for v3.0.

| Primitive | Path | Role |
| --- | --- | --- |
| `ActionTile` | `components/data/ActionTile.jsx` | Replaces StatTile. Adds insight logic & neon sparkline. |
| `MagicInput` | `components/app/MagicInput.jsx` | Natural language global parser input. |
| `NeonPrism` | `components/brand/NeonPrism.jsx` | The SVG signature mark. |
| `GlassPanel` | `components/ui/GlassPanel.jsx` | Base wrapper applying `--surface-glass` and backdrop blur. |
| `BurnMeter` | `components/data/BurnMeter.jsx` | Gradient progress bar with pace marker. |
| `NowFocusCard`| `pages/home/NowFocusCard.jsx` | Massive 32px display card for the single priority item. |

---

## 8. Removed non-functional elements (The Purge)

Concrete list of what dies in v3.0.

| What | Where | Why |
| --- | --- | --- |
| Longitude/Latitude Inputs | Settings -> Location | User friction. A City search resolves this on the backend. |
| Timezone Input | Settings -> Location | Derived from City. |
| "Good morning" text | Today Masthead | The user knows what time it is. Noise. |
| Daily Quote | Today Masthead | Productivity fortune cookies are bloat. |
| "Nothing planned today" | Tasks Empty | Replaced by `0 Tasks`. |
| "Inbox is clear" | Inbox Empty | Replaced by `0 Pending`. |
| Complex Recurring Form | Finance | Replaced by Magic Input string parsing. |
| All Checkboxes | Tasks | Replaced by swipe/hotkey completion gestures. |
| Page Subheadings | Every Module | Page title is enough. |

---

## 9. Copy rewrite (Round 2)

Enforcing the Silence Rule.

| Context | Old (v2.5) | New (v3.0 Neon Zen) |
| --- | --- | --- |
| Today Greeting | `Good morning.` | *(Deleted. Show clock only)* |
| Today Error | `Showing the last good data.` | `Network Offline. Cache Active.` |
| Inbox Empty | `Inbox empty.` | `0 Pending.` |
| Tasks Empty | `Nothing today. Backlog: 12` | `0 Tasks. 12 Backlog.` |
| Location | `Find City: Berlin, Paris...` | `City` |
| Backup Info | `Encrypted snapshots...` | *(Deleted. Button only `Download Snapshot`)* |
| Tasks Placeholder| `Add a task — e.g. pay rent` | *(Deleted. Handled by Magic Input)* |

---

## 10. Keyboard layer & Command Palette

Speed is paramount. YeneDesk v3.0 operates entirely without a mouse if desired.

- **`⌘K`:** Summons the Magic Input.
  - Type `Rent $400`: Parses as Finance.
  - Type `Buy milk Friday`: Parses as Task.
  - Type `N UI Ideas`: Parses as Note title.
- **Global:** `G T` (Today), `G K` (Tasks), `G F` (Finance).
- **Tasks:** `X` (Complete), `D` (Delete), `E` (Edit).
- **Inbox:** `A` (Apply), `D` (Discard).

---

## 11. Animation policy

1. **State Transition (The Neon Pulse):** When a task is completed, an emerald gradient shoots across the border of the card (300ms) before it collapses (150ms).
2. **Data Load (The Draw):** Sparklines animate their `stroke-dashoffset` from 100 to 0 on mount. Numbers use a fast odometer spin (400ms).
3. **Hover (The Glow):** Cards transition their `box-shadow` to a faint neon glow of their respective module hue (150ms).

Forbidden: Parallax, idle bouncing, physics-based spring dragging.

---

## 12. Task plan T-V301..T-V372

### MV0 — Void Foundation
- **T-V301:** Implement `--surface-void`, `--surface-glass`, and Neon accents in `index.css`.
- **T-V302:** Add `Space Grotesk` font for headers/numbers. Update type scale variables.
- **T-V303:** Implement `NeonPrism` component.
- **T-V304:** Implement global `GlassPanel` base component.

### MV1 — The Primitives
- **T-V305:** Build `ActionTile` with insight string logic and gradient sparklines.
- **T-V306:** Build `BurnMeter`.
- **T-V307:** Build `NowFocusCard`.

### MV2 — The Purge
- **T-V308:** Execute global grep to delete all quotes, greetings, and page subheadings.
- **T-V309:** Strip Longitude, Latitude, and Timezone from Settings. Implement simple City query.

### MV3 — Magic Input
- **T-V310:** Build `MagicInput` UI component (glowing pill).
- **T-V311:** Implement NLP/Regex parser hook (`useMagicParser`) to extract Intents (Task, Finance, Note) from strings.
- **T-V312:** Wire `⌘K` to focus the Magic Input globally.

### MV4 — Today
- **T-V313:** Rebuild Today grid layout. Insert `NowFocusCard` at top.
- **T-V314:** Swap 4 stat tiles to `ActionTile` with real insight calculations.

### MV5 — Tasks
- **T-V315:** Remove Checkboxes. Implement glass cards.
- **T-V316:** Wire keyboard `X` to complete task. Add Neon Pulse animation on completion.
- **T-V317:** Implement empty state `0 Tasks`.

### MV6 — Finance
- **T-V318:** Implement 64px Space Grotesk massive Balance header.
- **T-V319:** Add `BurnMeter` below balance.
- **T-V320:** Delete recurring form. Wire recurring creation to Magic Input.

### MV7-MV10 — Modules (Inbox, Notes, Fitness, Meals, Review)
- **T-V321 to T-V340:** Roll out GlassPanels, Space Grotesk headers, and remove all remaining conversational empty states across these modules.

### MV11 — Settings & Login
- **T-V341:** Minimalist Settings layout. Instant Density/Theme toggles.
- **T-V342:** Login: Deep void, Neon Prism, password input. Zero copy.

### MV12 — Polish
- **T-V343:** Verify 0 conversational copy hits via grep.
- **T-V344:** Validate Lighthouse scores and bundle sizes.

---

## 13. Effort summary & ordering

| Milestone | Theme | Tasks | Agent-hours |
| --- | --- | --- | --- |
| MV0 | Void Foundation | T-V301..T-V304 | 4 |
| MV1 | Primitives | T-V305..T-V307 | 6 |
| MV2 | The Purge | T-V308..T-V309 | 3 |
| MV3 | Magic Input | T-V310..T-V312 | 10 |
| MV4 | Today | T-V313..T-V314 | 4 |
| MV5 | Tasks | T-V315..T-V317 | 5 |
| MV6 | Finance | T-V318..T-V320 | 6 |
| MV7-10 | Module Rollouts | T-V321..T-V340 | 12 |
| MV11 | Settings / Login | T-V341..T-V342 | 3 |
| MV12 | Polish | T-V343..T-V344 | 4 |
| **Total** | | **~44 macro-tasks** | **~57 agent-hours** |

*Note: The effort is lower than v2.5 because we are heavily deleting elements and relying on universal glass primitives.*

---

## 14. Non-negotiables for the executing agent

1. **Delete means Delete.** When told to remove Longitude/Latitude, delete the state, the inputs, the labels, and the database payload. Do not comment it out.
2. **Strict Copy Silence.** If you find a string that says "Click here to add a task", delete it. 
3. **No new forms.** The Magic Input is the only way to quickly add data. Do not build new modal forms.
4. **ActionTiles require Insights.** Do not ship an ActionTile that just shows a sparkline. It must compute and display an insight (e.g., "Safe: $40").
5. **No Framework swaps.** Do not install Tailwind. Use CSS variables.

---

## 15. Out of scope

- Voice-to-text for Magic Input (v4.0 feature).
- Mobile-native app wrapper (sticking to responsive PWA).
- Multi-user collaboration. YeneDesk is a single-player command deck.

---

## 16. iOS consistency notes

- **Glassmorphism:** iOS should use native `UIBlurEffect` with `.systemUltraThinMaterialDark` to match the web's `--surface-glass`.
- **Typography:** Substitute `Space Grotesk` with standard `SF Pro Display` heavily tracked tight, or a bundled geometric font.
- **Magic Input:** Summoned via a floating pill above the iOS keyboard.

---

## 17. Stop condition

`UI_OVERHAUL_PLAN_V3.md` is complete. 
The Void Foundation CSS is defined. Magic Input architecture is planned. ActionTiles are specified. The Purge of all conversational copy and legacy inputs (Lat/Lng) is codified in the task list.

```
V3.0 NEON ZEN PLAN READY.
Tasks: 44 macro-tasks
Aesthetic: Dark Future Glassmorphism
Core Engine: Magic Input + ActionTiles
Copy Status: Silenced
```
