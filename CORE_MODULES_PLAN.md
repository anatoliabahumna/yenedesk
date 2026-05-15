# Core Modules Plan — Tasks, Notes/Journals, Finance

> **Scope.** Polish three modules — Tasks, Notes/Journals, Finance — to a daily-driver bar. Keep Meals, Fitness, Review, Dashboard, and the Telegram-to-AI capture pipeline in the product; touch them only where the three need them to (capture targets, review aggregation, dashboard surfacing). The Owner Console / onboarding work is explicitly out of scope here.
>
> **Premise.** The Telegram-to-AI capture loop is the moat. These three modules are where 90% of captures land. Polishing them is the highest-leverage product work available.

---

## 0. Guiding principles

These shape every decision below. When a feature proposal violates one, kill the feature.

- **Single-user, single-instance.** No collaboration, no sharing, no multi-tenancy. The data model never grows a `user_id` column in this plan.
- **Keyboard-first, mouse-friendly.** Every common action has a key. The mouse never has to do more than the keyboard can.
- **Optimistic by default.** Every mutation renders immediately and reconciles in the background. Failures roll back with a toast that names the action.
- **Plain language.** "Due today," not "expired." "Snooze until tomorrow," not "defer reminder." No engineer-words in user-visible copy.
- **Sub-100ms perceived latency** for every read on a 10k-row dataset, locally. SQLite is fast; we won't squander it.
- **Test what would hurt to break.** Recurrence math, FTS triggers, CSV import, optimistic-UI rollback, capture-pipeline tool calls. Skip "did the button render."
- **Schema-first.** Every new feature lands as a migration + Zod schema + tests *before* its UI exists. UI rides atop solid plumbing, not the other way around.
- **No premature abstraction.** Three modules don't need a "module framework." Copy-paste with intent beats one wrong abstraction.
- **Data integrity is non-negotiable.** Every multi-step mutation runs inside a SQLite transaction. Every soft-delete is reversible. Every destructive action takes a snapshot first. We never accept a feature that could lose user data.
- **Backups are a product feature, not an ops feature.** The user must be able to export and reimport their data from the UI; see §7. This stays in scope even though the Owner Console is not.
- **Dogfood weekly.** The author runs their own real life on the new build at the end of each module's work. Friction surfaced this way is the only friction that matters.

---

## 1. Tech stack — latest stable, named

Decisions are stated, not deferred. Versions are "latest stable as of work-start" unless pinned.

**Backend**
- Node 22 LTS, ESM
- Express 4 (no migration to 5 yet — RC churn)
- better-sqlite3 11.x (SQLite ≥ 3.45 for FTS5 + JSON enhancements)
- Zod 3.x (Zod 4 not yet stable in some adapters; revisit when ecosystem catches up)
- chrono-node 2.x (natural-language date parsing)
- Papa Parse 5.x (CSV)
- pino 9.x (structured logging) + pino-pretty in dev
- date-fns 4.x (tree-shakeable date math)
- node:test (built-in test runner; existing pattern)

**Frontend**
- React 19, Vite 7, Tailwind 3.4 (Tailwind 4 migration is a separate, deliberate effort — *not* bundled here)
- Radix UI primitives 1.x (already in use)
- TipTap 2.x (rich text)
- dnd-kit 6.x (drag-reorder)
- react-hook-form 7.x + Zod resolver (share schemas with backend)
- TanStack Query 5.x (replace ad-hoc fetch hooks; gives cache, optimistic updates, retries)
- chrono-node 2.x (same parser as backend, run client-side for preview chips)
- Framer Motion 11.x (already in use)
- Vitest 2.x or 3.x for unit/component tests
- Playwright 1.4x for end-to-end (new addition)

**iOS**
- Swift 6, SwiftUI, SwiftData (already in use)
- No new dependencies; new module surfaces mirror backend shapes
- **Parity scope** (what reaches iOS in this plan):
  - Tasks: full — recurring (read-only display), subtasks, snooze, NL date input, smart views, complete/uncomplete. Drag-reorder *not* in scope for iOS this round (drag in SwiftUI Lists is a bigger lift; defer).
  - Notes: read + edit + search + tags (filter and add); revisions panel is read-only on iOS (no restore from iOS this round; the web has full restore). Daily journal scaffold yes. Dashboard pin yes.
  - Finance: full — monthly summary, budgets (set + view), recurring transactions (view + skip/pause; create on web only this round), quick-add, CSV import on web only.
  - Recurrence rule **editing** is web-only this round; iOS shows humanized strings and the raw DSL but does not build new rules.
- Anything iOS-deferred lives in `ios/TODO.md` with the rationale so it isn't lost.

**Build / quality**
- ESLint 9 (flat config, already in use), Prettier 3
- typescript? *No.* Project is plain JS; introducing TS now is a separate decision and not in scope for this plan. The shared Zod schemas give us runtime safety with minimal ceremony.

---

## 2. Cross-cutting plumbing (lands first)

These are the unsexy pieces every module depends on. They ship as a single sequenced effort *before* any module-level UI work.

### 2.1 SQLite FTS5 search foundation

The FTS index needs a plain-text column to tokenize. We add it to `notes` (not just to the virtual table) so triggers have a real source row to read from.

```sql
-- Migration 0006_notes_fts.sql
ALTER TABLE notes ADD COLUMN content_text TEXT NOT NULL DEFAULT '';

-- Backfill from existing HTML
UPDATE notes SET content_text = html_to_text(content);
-- (html_to_text is applied in JS during the migration runner; SQLite has no such fn)

CREATE VIRTUAL TABLE notes_fts USING fts5(
  title, content_text,
  content='notes',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);

-- Sync triggers (FTS5 external-content pattern)
CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN
  INSERT INTO notes_fts(rowid, title, content_text) VALUES (new.id, new.title, new.content_text);
END;
CREATE TRIGGER notes_ad AFTER DELETE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, content_text) VALUES('delete', old.id, old.title, old.content_text);
END;
CREATE TRIGGER notes_au AFTER UPDATE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, content_text) VALUES('delete', old.id, old.title, old.content_text);
  INSERT INTO notes_fts(rowid, title, content_text) VALUES (new.id, new.title, new.content_text);
END;
```

- `content_text` is repopulated in JS on every `POST` / `PATCH` of a note (`note.content_text = htmlToText(note.content)`). Triggers do the FTS sync; the app code does the HTML→text extraction.
- `backend/lib/html-to-text.js` strips tags, decodes entities, collapses whitespace. Deliberately simple — TipTap output is well-formed and we own the input.
- Ranking: `bm25(notes_fts, 2.0, 1.0)` weights title hits 2× content hits. Recency boost computed in the application layer: `final_rank = bm25_rank * exp(-days_since_updated / 30)`. Documented in `notes-search.js`.
- Tokenizer choice: `unicode61` is multi-language; we deliberately do not enable `porter` because the product's content includes non-English. Trade-off accepted: a search for "running" won't find "run." If a future setting makes content language explicit, revisit.
- Rebuild path: `INSERT INTO notes_fts(notes_fts) VALUES('rebuild');` is exposed as a one-off `npm run notes:rebuild-fts` script for emergencies.
- Helper `backend/lib/notes-search.js` exposes `search(query, { limit, offset, includeDeleted: false })` returning `{ id, title, snippet, rank, updated_at }`. Snippets use `snippet(notes_fts, 1, '<mark>', '</mark>', '…', 32)`.

**Test:** Fixture of 50 notes with known content; query returns ranked results; insert/update/delete each propagate to FTS; HTML stripping handles `<p>`, `<ul>`, `<a>`, line breaks, entities, malformed input; recency boost actually reorders older lower-bm25 results behind newer higher ones; rebuild after corruption produces identical results.

### 2.2 Recurrence engine

`backend/lib/recurrence.js` exposes three pure functions. The DSL includes time-of-day; timezone is passed explicitly so the engine stays pure.

**DSL grammar (v1):**

```
rule        := schedule ('@' time)?
schedule    := 'daily' (':' interval)?
             | 'weekdays'
             | 'weekly' ':' dayset
             | 'monthly' ':' (day | 'last')
             | 'yearly' ':' month '-' day
time        := HH ':' MM   (24-hour, e.g. 09:00)
dayset      := day (',' day)*
day         := 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
interval    := digits   (every N units; default 1)
```

Examples: `daily@09:00`, `weekdays@08:30`, `weekly:mon,wed,fri@18:00`, `monthly:1@00:00`, `monthly:last@23:59`, `yearly:12-25@10:00`. Time is optional; when omitted, the time-of-day of the originating task's `due_date` is preserved across occurrences.

**API:**

- `parseRule(text) → { rule: Rule, version: 1 } | null`. Returns null on invalid input; never throws.
- `nextOccurrence(rule, after: Date, timezone: string) → Date`. Pure; reads no globals. Computes in the named timezone (IANA TZ id), then returns a UTC Date instance. Handles DST gaps (e.g. 2:30 AM doesn't exist on the spring-forward day → next valid local time) and month-end edges (`monthly:31` in Feb → last day of Feb).
- `humanize(rule, locale?: string) → string`. "Every weekday at 8:30 AM," "On the 1st of each month at midnight." Locale defaults to `en`; pluralization rules built in.

**DSL versioning.** The `recurrence_rule` column stores the raw DSL string. The parser exposes a `version` field so we can introduce a v2 grammar without rewriting rows. Migrations that change semantics must include an explicit upgrade path; the parser keeps a fallback to v1.

DSL is deliberately *smaller than RFC 5545 RRULE*. Real personal use covers ~95% of cases with these forms. We will not adopt full RRULE complexity in this plan.

**Test:** ~60 parser cases (valid + malformed + edge syntax); ~40 `nextOccurrence` cases — including DST forward/back transitions, month-end edges, leap years, timezone-boundary midnight cases; humanizer round-trip (`parseRule(humanize(rule))` doesn't always equal `rule`, but never throws and produces a sane result for every well-formed rule).

### 2.3 In-process scheduler

`backend/lib/scheduler.js` runs a minute-tick that materializes due recurring rows.

**Schema (lands in migration 0010):**

```sql
CREATE TABLE scheduler_runs (
  id INTEGER PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  tasks_generated INTEGER DEFAULT 0,
  transactions_generated INTEGER DEFAULT 0,
  errors_json TEXT
);
CREATE INDEX scheduler_runs_started_idx ON scheduler_runs(started_at DESC);
```

**Tick body:**

1. **Single-flight guard.** A module-level `isTicking` boolean; if true, log + skip. Belt-and-braces in case a tick ever exceeds 60s.
2. Open a transaction.
3. **Tasks pass.** Select completed recurring tasks whose `recurrence_group_id` has no future-dated open instance. For each, loop `nextOccurrence(...)` starting from the last instance's `due_date` until the next occurrence is in the future; insert each missed instance as a separate row (so a 3-day outage produces 3 daily tasks, not 1). Cap per-source per-tick at 50 instances; on overflow, log and stop — the user can clean up rather than be DOSed by their own catch-up.
4. **Recurring transactions pass.** Same loop logic for `finance_recurring`; each iteration creates a transaction and advances `next_due_date` via `nextOccurrence`. Same 50-cap.
5. Write a `scheduler_runs` row inside the same transaction. Commit.
6. Errors during the tick are caught, logged with `request_id`-equivalent `tick_id`, and serialized into the `errors_json` column. Tick continues to the next source rather than failing the whole tick.

**Why in-process, not node-cron or systemd timers:** the product is a single self-hosted instance; the scheduler runs only while the backend is up. Missed days are caught up on next start via the loop in step 3.

**Retention:** `scheduler_runs` rows older than 90 days are deleted on the first tick of each day. Keeps the table small without yet-another-cron.

**Test:** Mock `Date.now()`; advance through several days; assert correct materialization for daily / weekly / monthly rules; assert 3-day outage materializes 3 daily instances; restart-mid-tick doesn't double-create (idempotency via the single-flight guard + transaction); per-tick cap enforced; errored source doesn't abort the tick.

### 2.4 Natural-language datetime

`backend/lib/datetime.js`:

- `parseUserDate(input, { reference, timezone }) → ISO string | null` — wraps chrono-node, returns ISO 8601 string in the user's timezone. Used by Tasks API, Finance quick-add API, and the capture pipeline.
- `formatRelative(iso, { reference, timezone }) → string` — "today 5:00 PM," "in 3 days," "last Thursday." Pure presentation.

**Test:** Common cases (today / tomorrow / next monday / in 2 hours / dec 25); timezone-correct boundary cases; nil input returns null.

### 2.4a `app_settings` keys introduced by this plan

All new user prefs live in the existing `app_settings` table. Keys, defaults, validation:

| Key | Type | Default | Where edited |
|---|---|---|---|
| `user.timezone` | IANA TZ | from env / system | Settings → General |
| `user.locale` | BCP47 | `en` | Settings → General |
| `finance.currency` | ISO 4217 (whitelist) | `USD` | Settings → Finance |
| `finance.default_quick_add_category_id` | int FK | null | Settings → Finance |
| `journal.prompt` | text (≤200 chars) | `"What happened today? What did you learn?"` | Settings → Journal |
| `dashboard.weather_location_id` | int (existing) | null | Settings → Dashboard |
| `backup.passphrase_hash` | text | null | Settings → Backups |
| `backup.schedule` | enum `off\|daily\|weekly\|monthly` | `off` | Settings → Backups |
| `backup.cloud_provider` | text | null | Settings → Backups |
| `backup.cloud_config_json` | text (encrypted) | null | Settings → Backups |
| `log_retention_days` | int (1–365) | `30` | env-only |
| `max_upload_bytes` | int | `5242880` | env-only |

Every key is validated via a Zod schema at write time; unknown keys are rejected. Reads tolerate missing keys with documented defaults.

### 2.5 Shared Zod schemas

`shared/schemas/` is a new npm workspace package (`@yenedesk/schemas`) added to the root `package.json` workspaces array. Both `backend/` and `frontend/` declare it as a dependency. One source of truth; no drift possible between backend Zod validation and frontend `react-hook-form` resolver.

**iOS does not consume Zod.** Swift types in `ios/YeneDeskNative/Models.swift` are hand-maintained mirrors. A dedicated schema-parity test in `backend/tests/ios-schema-parity.test.js` loads the Zod schemas and an extracted JSON description of the Swift Codable structs (via a tiny `npm run ios:dump-schemas` script) and asserts field-name and type compatibility. Drift fails the test; CI runs it.

**Test:** Round-trip a representative payload through each schema; invalid payloads produce the expected error keys; iOS parity test green.

### 2.6 Logging

Replace remaining `console.warn` / `console.error` in backend with `logger.warn` / `logger.error` from a pino instance. One JSONL file per day at `${LOG_DIR}/YYYY-MM-DD.jsonl`, written via `pino.transport({ target: 'pino/file', options: { destination: ... } })` with date-rotation in app code (open a new file when the local date changes).

Retention: files older than 30 days are deleted on the same daily housekeeping pass that prunes `scheduler_runs` (§2.3). Configurable via `LOG_RETENTION_DAYS`.

Includes `request_id` middleware so every log line is traceable to a request. Background work (scheduler) uses `tick_id` in the same field.

ESLint `no-console` rule enabled in `backend/`; CI fails on violation.

**Test:** Log line shape matches spec; `request_id` propagates through the express middleware chain; file rolls when the local date changes (mocked); files older than retention are pruned.

### 2.7 TanStack Query adoption

Replace ad-hoc fetch hooks in the frontend with one configured `QueryClient`. Standardize keys: `['notes']`, `['notes', id]`, `['notes', 'search', q]`, etc. Mutations use `onMutate` for optimistic updates, `onError` for rollback toasts.

**Why:** Today every page reimplements caching/loading/error in slightly different ways. TanStack Query gives us one pattern for the whole frontend and matches "optimistic by default" in §0.

**Scope across modules.** §2.7 lands the QueryClient, a shared `useApi` wrapper, and key conventions in `frontend/src/lib/query.js`. Each module's section (§3, §4, §5) ships its *own* surface refactored onto TanStack as part of that module's PR — not as a separate cross-cutting migration. Pages outside the three modules (Meals, Fitness, Settings) stay on existing patterns until they get their own polish round.

**Test:** Tasks Today (the first user) covers cache invalidation on create/update/delete, optimistic rollback on simulated network error, refetch-on-focus disabled where it would surprise the user (the editor pages).

---

## 3. Tasks module

### 3.1 Features

1. **Recurring tasks** — DSL-driven recurrence; the scheduler (§2.3) materializes occurrences. Completion of a recurring instance does *not* itself create the next — that's the scheduler's job — keeping completion logic simple and the scheduler the single source of truth.
2. **Subtasks (one level)** — `parent_task_id` self-FK; completing a parent doesn't auto-complete children (intentional; children may continue to be relevant). UI surfaces "3 of 5 subtasks done" on the parent.
3. **Snooze** — push a task forward; preserves `original_due_date` for analytics ("how often do I snooze this?").
4. **Natural-language due dates** — manual web-UI entry passes free-text to the server-side parser (same parser the capture pipeline uses).
5. **Smart views** — `Today`, `Upcoming`, `Done`, `All` (with text filter). Today = overdue (not yet completed) + due-today + due-undated-and-added-in-last-24h. Upcoming = due in the future. Done = completed within last 14 days. `All` lets the user find older tasks via a substring filter (no FTS needed; tasks are short).
6. **Drag-reorder within Today** — `sort_order` already exists; tightened to within-view scope.

**Task search.** A simple `WHERE content LIKE ?` over `tasks` is enough — tasks are short and few. We deliberately don't build FTS for tasks. Exposed via `GET /api/tasks?q=foo&view=all`.

### 3.2 Data model (migration `0007_tasks_polish.sql`)

```sql
ALTER TABLE tasks ADD COLUMN recurrence_rule TEXT;
ALTER TABLE tasks ADD COLUMN parent_task_id INTEGER REFERENCES tasks(id);
ALTER TABLE tasks ADD COLUMN original_due_date TEXT;
ALTER TABLE tasks ADD COLUMN recurrence_group_id TEXT;
CREATE INDEX tasks_parent_idx ON tasks(parent_task_id);
CREATE INDEX tasks_recurrence_group_idx ON tasks(recurrence_group_id);
```

**Subtask deletion is soft, not cascaded by SQL.** We deliberately omit `ON DELETE CASCADE` because the project uses soft-delete (`deleted_at`); the FK only enforces referential integrity. App code in the `DELETE /api/tasks/:id` handler walks children and sets their `deleted_at` in the same transaction. Restore (future feature) walks the same edge.

`recurrence_group_id` is a UUID shared by all instances of a recurring task. Exposed via `GET /api/tasks?recurrence_group_id=X` for the "show me all instances of this recurring task" view (one panel on the task detail page, not a top-level surface).

### 3.3 API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/tasks` | List with `?view=today\|upcoming\|done`, `?parent_id=` |
| `POST` | `/api/tasks` | Create. Accepts `recurrence_rule`, `parent_task_id`, `due_date` (ISO **or** NL string). |
| `PATCH` | `/api/tasks/:id` | Update fields. |
| `PATCH` | `/api/tasks/:id/snooze` | Body `{ until: ISO\|NL }`. Sets `due_date`, preserves `original_due_date`. |
| `PATCH` | `/api/tasks/:id/complete` | Marks complete. Recurrence advancement is scheduler-owned (§2.3). |
| `PATCH` | `/api/tasks/order` | Body `{ ids: number[], view: 'today' }`. Reorder within a view. |
| `DELETE` | `/api/tasks/:id` | Soft delete (sets `deleted_at`). App-level cascade soft-deletes subtasks in the same transaction. |

### 3.4 UI / UX

**Today view (default)**
- Inline creator at top: single text input, autofocus on page load.
  - As the user types, a tiny preview chip on the right shows what the server-side parser would extract: *"call dad tomorrow at 5"* → chip reads `Tomorrow 5:00 PM`. The chip is best-effort (client-side chrono); on submit, server validates.
  - `Enter` to commit. `Shift+Enter` for a multi-line description (rare for tasks; useful for the few that need it).
- Each task row: checkbox, content, due-date chip, recurrence icon (with humanized tooltip), snooze button (right edge, shows on hover/focus).
- Subtask "+" button appears below each task on hover; clicking it indents and focuses a new inline creator. Multi-subtask shortcut: in the inline subtask creator, lines split on `\n` become separate subtasks on Enter; commas inside a single line do not split (commas are too common in real task text).
- Recurrence editor: a `Repeat…` button below the inline creator opens a small popover with three controls — **frequency** (dropdown: never / daily / weekdays / weekly / monthly / yearly), **specifics** (renders contextually — day-picker for weekly, day-of-month for monthly, MM-DD for yearly), **time** (24h time input). The popover writes the DSL string into the underlying field; the user never types the DSL by hand. Power users can toggle "Advanced" to edit the raw rule. The humanized preview is always shown ("Every weekday at 8:30 AM").
- Drag handle on left; drops snap with subtle motion.
- Empty state: "All done. Nothing due today." with a single-line motion (gentle fade-in of a checkmark glyph).

**Upcoming view**
- Grouped by day. Headers are humanized ("Tomorrow," "Friday," "Next week," "March").
- Same row chrome as Today. No reorder (too easy to mis-fling).

**Done view**
- Reverse-chronological, no grouping.
- Show original_due_date alongside completion timestamp if set.

**Keyboard shortcuts** (consistent app-wide; documented on a `?` help overlay)

| Key | Action |
|---|---|
| `N` | New task (focus inline creator) |
| `J` / `K` | Move focus down / up |
| `X` | Toggle complete |
| `S` | Snooze (opens menu) |
| `E` | Edit content |
| `Del` | Delete (with undo toast) |
| `1` / `2` / `3` | Switch to Today / Upcoming / Done |
| `⌘K` / `Ctrl+K` | Command palette |
| `?` | Shortcut help |

**Snooze menu options** (always available)
- *Tonight* (= today 8:00 PM)
- *Tomorrow morning* (= tomorrow 9:00 AM)
- *This weekend* (= upcoming Saturday 9:00 AM)
- *Next week* (= upcoming Monday 9:00 AM)
- *Pick a date…* (opens date picker)

**Accessibility**
- All buttons have aria-labels.
- Focus rings preserved (no `outline: none` without an alternative).
- Color is never the only signal (overdue tasks have an icon, not just red text).
- Reduced-motion: replace fade/slide with simple opacity toggles.

### 3.5 Tests

- **Backend unit:** recurrence engine cases (already in §2.2); snooze preserves `original_due_date`; complete-recurring inserts next instance with correct date; soft-delete cascade to subtasks.
- **Backend integration:** API endpoints with realistic payloads; NL date parsing path through `POST /api/tasks`; reorder respects view boundaries (a today reorder doesn't shuffle upcoming).
- **Frontend component:** inline creator parses preview chip live; snooze menu options compute correct dates against frozen `Date.now()`; drag-reorder mutation fires once on drop, not per-pixel.
- **Frontend integration:** TanStack optimistic flow — create task → list shows it pre-server → server returns → list reconciles with server ID; force server error → toast appears + task removed from list.
- **E2E (Playwright):** Open Today → type "pay rent on the 1st of every month" → press Enter → assert task appears, has recurrence icon, tooltip shows "On the 1st of each month." Complete it → next instance appears in Upcoming. Snooze it to "Next week" → moves to Upcoming Monday.
- **iOS:** Tasks fetched from `?view=today` render; snooze sends correct PATCH; offline edits queue and replay on reconnect (existing pattern).

### 3.6 Iteration gate

Before declaring Tasks done, dogfood for one week using only YeneDesk for personal task management. Pass criteria:
- Every recurring task in the author's real life (rent, bills, vitamins, weekly review) lives in YeneDesk and fires correctly.
- Snooze used >5 times naturally without thinking about it.
- Telegram-captured tasks land correctly ≥90% of the time with the new tool-call shapes.
- No UI hesitation: every common action takes <300ms perceived.

Anything that fails → fix → restart the week.

---

## 4. Notes / Journals module

### 4.1 Features

1. **Full-text search** with snippets, ranked.
2. **Tags** with autocomplete in editor (`#tag` syntax) and chip-based filter UI.
3. **Daily journal scaffold** — opening Journals creates today's entry if missing, with a configurable prompt.
4. **Version history** — every save snapshots; last 20 revisions retained; "Restore" button per revision (which itself snapshots current).
5. **Markdown export** — single-note and all-notes.
6. **Dashboard pin** — separate from list-pin; surfaces a specific note on the home dashboard.

### 4.2 Data model

FTS5 setup (including the `content_text` column on `notes`) is described in §2.1 and lands in migration `0006`. This module's migration `0008_notes_polish.sql` adds the rest:

```sql
CREATE TABLE note_tags (
  note_id INTEGER NOT NULL REFERENCES notes(id),
  tag TEXT NOT NULL,
  PRIMARY KEY (note_id, tag)
);
CREATE INDEX note_tags_tag_idx ON note_tags(tag);

CREATE TABLE note_revisions (
  id INTEGER PRIMARY KEY,
  note_id INTEGER NOT NULL REFERENCES notes(id),
  title TEXT,
  content_html TEXT,
  saved_at TEXT NOT NULL
);
CREATE INDEX note_revisions_lookup_idx ON note_revisions(note_id, saved_at DESC);

ALTER TABLE notes ADD COLUMN is_dashboard_pinned BOOLEAN DEFAULT 0;
ALTER TABLE notes ADD COLUMN journal_date TEXT; -- YYYY-MM-DD; null for non-journal
CREATE UNIQUE INDEX notes_journal_date_idx ON notes(journal_date) WHERE journal_date IS NOT NULL;
CREATE UNIQUE INDEX notes_one_dashboard_pin_idx ON notes(is_dashboard_pinned) WHERE is_dashboard_pinned = 1;
```

`journal_date` makes "today's journal entry" lookup an O(1) read and prevents accidental duplicates. The partial unique index on `is_dashboard_pinned` enforces the "only one pinned to dashboard" rule at the DB layer.

**Cascade behavior.** Like tasks (§3.2), note deletion is soft (`deleted_at`); `note_tags` and `note_revisions` are not `ON DELETE CASCADE`-d because the row isn't removed. App code in the delete handler does the cleanup: tags and revisions remain attached to the soft-deleted note, ready for restore. If a hard-purge is added later (after retention), it removes children explicitly.

**Tag normalization.** Tags are normalized server-side on insert: `tag = tag.trim().toLowerCase().slice(0, 50)`. Empty after normalization → rejected with 400. Only `[a-z0-9_-]` characters allowed; everything else stripped. Documented in the Zod schema; tests cover edge cases (whitespace, casing, emoji, length).

**Revision snapshot policy.** Not every save creates a revision. A revision is written when *either*:
- More than 5 minutes have passed since the last revision for this note, OR
- More than 1000 characters of `content_html` have changed since the last revision.

After write, prune to 20 most recent. This keeps revision tables small without dropping meaningful states. Spec test covers both branches.

### 4.3 API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/notes` | List, supports `?kind=`, `?tag=`, `?pinned=` |
| `GET` | `/api/notes/search?q=` | FTS search; returns `{ id, title, snippet, rank }` |
| `GET` | `/api/notes/tags` | All tags with usage counts |
| `PATCH` | `/api/notes/tags/:tag` | Rename a tag globally (body `{ to: 'new' }`); atomic over `note_tags` |
| `DELETE` | `/api/notes/tags/:tag` | Remove the tag from every note; notes themselves untouched |
| `GET` | `/api/notes/:id/revisions` | Last 20 revisions |
| `POST` | `/api/notes/:id/revisions/:revisionId/restore` | Snapshots current, then restores |
| `POST` | `/api/journal/today` | Idempotent; returns today's entry, creating with prompt if missing |
| `GET` | `/api/notes/:id/export` | Markdown stream |
| `GET` | `/api/notes/export` | Zip of all notes as Markdown (kept simple: title in filename, body) |

Existing `POST /api/notes` / `PATCH /api/notes/:id` extended to accept `tags: string[]`, `is_dashboard_pinned: boolean`. When `is_dashboard_pinned: true` is set, the same transaction first clears any existing dashboard pin (necessary because the partial unique index would otherwise reject the update).

Revisions are written by a server-side hook on every `PATCH` whose `content` changed, gated by the snapshot policy in §4.2. The whole save (note update + optional revision insert + FTS sync via trigger) runs in one `db.transaction`.

`POST /api/journal/today` runs inside a `db.transaction` and uses `INSERT ... ON CONFLICT(journal_date) DO NOTHING; SELECT ... WHERE journal_date = ?` to be safe against the two-tabs race.

### 4.4 UI / UX

**Notes list view**
- Left sidebar of tags with counts (`#work 14`, `#ideas 7`). Clicking filters the list. Right-click (or long-press on touch) opens a context menu: *Rename / Delete*. Rename shows an input prefilled with the current tag; Delete asks for confirmation with the usage count.
- Top search bar (`⌘F` / `Ctrl+F`): live results below as you type, with snippets. Enter or click navigates.
- List items: title + first-line preview + tag chips + updated-relative time + pin icons (list-pin and dashboard-pin distinguishable by shape/color).

**Editor**
- TipTap with: headings, bullet/numbered lists, task lists (Markdown `[ ]`), inline code, code blocks, blockquotes, links, images-by-URL (no upload until we have storage).
- Slash menu: `/h1`, `/h2`, `/bullet`, `/check`, `/quote`, `/code`, `/divider`.
- Markdown shortcuts: `## ` → H2, `> ` → quote, `- [ ] ` → task.
- Tag pill input below title; typing `#` in the body offers an inline tag suggester (sourced from existing tags).
- Right-rail "History" button → side panel of revisions with diff-ish preview (we'll start with full-content preview; true diff is nice-to-have).
- Autosave: debounced 500ms after last keystroke; visible "Saved" indicator (no spinner — the debounced fade-in is enough).

**Journal view**
- Today's entry pinned at top with a prompt that's editable in settings (default: *"What happened today? What did you learn?"*).
- Below: chronological list of prior journal entries.
- Click an entry → expands inline (not a new route).

**Dashboard pin**
- A new "Pinned note" card on the Home dashboard, large and readable. Up to one note can be dashboard-pinned at a time (server-side: pinning a second clears the first). This keeps the dashboard predictable.

**Keyboard**

| Key | Action |
|---|---|
| `⌘F` / `Ctrl+F` | Focus search |
| `N` | New note |
| `⌘S` / `Ctrl+S` | Force-save (manual; autosave does this anyway) |
| `⌘K` / `Ctrl+K` | Command palette |
| `Esc` | Close history / search panels |

### 4.5 Tests

- **Backend unit:** HTML-to-text extraction edge cases (entities, lists, nested tags, deleted-tag artifacts); revision pruning keeps newest 20; journal scaffold idempotent same-day, creates new tomorrow.
- **Backend integration:** Search ranks recent matches higher (we boost rank by recency); tag filtering returns expected set; restore creates a current-state revision before applying the historical content (the "never lose data" guarantee).
- **Frontend component:** TipTap renders persisted content round-trip; tag autocomplete suggests existing tags; search results highlight snippets.
- **E2E:** Create three notes with tags → search a phrase → results return ranked → click → editor opens at the right note → edit and verify autosave → open history → restore a prior revision → verify current content reflects it; assert *the pre-restore version also exists in revisions*.
- **iOS:** Notes search hits backend; tags display as chips; revisions reachable.

### 4.6 Iteration gate

One week of dogfooded daily journaling and ad-hoc note-taking. Pass criteria:
- Author finds any note they remember writing in <2 search interactions.
- Daily journal entry is created naturally (not skipped because the scaffold feels intrusive).
- Restoring a revision feels safe and obvious — tested with at least one real recovery during the dogfood week.
- Tags are used consistently — if the author isn't tagging, the tag UX is wrong, iterate.

---

## 5. Finance module

### 5.1 Features

1. **Monthly budgets per category**
2. **Recurring transactions** — same DSL as tasks
3. **Plain-language monthly summary** on dashboard and on the Finance home
4. **CSV import** — Wells Fargo / Chase / generic shapes, with column mapping wizard
5. **CSV export** — period-bounded
6. **Quick-add with NL parsing** — `"20 lunch food"` → expense, $20, Food category, today

### 5.2 Data model (migration `0009_finance_polish.sql`)

```sql
CREATE TABLE finance_budgets (
  id INTEGER PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES finance_categories(id),
  month TEXT NOT NULL, -- 'YYYY-MM'
  amount NUMERIC NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(category_id, month)
);

CREATE TABLE finance_recurring (
  id INTEGER PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES finance_categories(id),
  amount NUMERIC NOT NULL,
  recurrence_rule TEXT NOT NULL,
  next_due_date TEXT NOT NULL, -- YYYY-MM-DD
  note TEXT,
  active BOOLEAN NOT NULL DEFAULT 1,
  skip_next_count INTEGER NOT NULL DEFAULT 0, -- N upcoming occurrences to skip
  last_generated_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX finance_recurring_due_idx ON finance_recurring(next_due_date) WHERE active = 1;

CREATE TABLE finance_import_batches (
  id INTEGER PRIMARY KEY,
  file_name TEXT NOT NULL,
  imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  count INTEGER NOT NULL DEFAULT 0,
  source TEXT -- 'csv-generic' | 'csv-chase' | 'csv-wellsfargo' | etc.
);

ALTER TABLE finance_transactions ADD COLUMN import_batch_id INTEGER REFERENCES finance_import_batches(id);
CREATE INDEX finance_transactions_batch_idx ON finance_transactions(import_batch_id) WHERE import_batch_id IS NOT NULL;

-- Currency setting goes into app_settings (single currency, e.g. "USD")
```

**Category deletion.** `finance_categories` already blocks deletion when transactions exist (per the static review). We extend that block to also reject deletion when `finance_budgets` or `finance_recurring` rows reference the category. UI shows the conflicting counts and offers to reassign or deactivate first.

**Skip-next semantics.** When the user clicks "Skip next" on a recurring transaction, the scheduler decrements `skip_next_count` on the next tick that would otherwise materialize it, and advances `next_due_date` without inserting a transaction row. "Pause" is a separate state (`active = 0`). Both are reversible.

### 5.3 API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/finance/budgets?month=YYYY-MM` | Budgets + spent + remaining per category |
| `PUT` | `/api/finance/budgets/:categoryId/:month` | Upsert single budget |
| `GET` | `/api/finance/recurring` | List active |
| `POST` | `/api/finance/recurring` | Create |
| `PATCH` | `/api/finance/recurring/:id` | Update / pause / activate |
| `DELETE` | `/api/finance/recurring/:id` | Stop generating |
| `GET` | `/api/finance/summary?month=YYYY-MM` | One-payload monthly digest (totals, vs last month, vs budget, top categories) |
| `POST` | `/api/finance/import/preview` | Upload CSV; return first N parsed rows + suggested column mapping |
| `POST` | `/api/finance/import/commit` | Body `{ file_id, mapping, default_category_id }` — inserts |
| `GET` | `/api/finance/export?from=&to=&format=csv` | Stream CSV |
| `POST` | `/api/finance/quick-add` | Body `{ text }` — NL parse → expense |

The import flow stores the uploaded file briefly in `${UPLOAD_DIR}` keyed by a one-time `file_id`; the commit step reads from there, then deletes. No retained uploads.

**Upload safeguards** (apply to every endpoint that accepts a file):
- Max upload size 5 MB (configurable via `MAX_UPLOAD_BYTES`). Rejected with 413.
- Content-type allowlist: `text/csv`, `application/csv`, `text/plain`. Rejected with 415.
- File written under a UUID name, never the user-supplied filename. Original name is stored in `finance_import_batches.file_name` only.
- Files orphaned for >1h are swept on the daily housekeeping pass.
- `express-rate-limit` per-route: 10 uploads / 15 min. Far below the global limit; CSV import is hot if abused.

**Partial-failure import policy.** Each parsed row is validated independently. The commit endpoint reports `{ inserted, skipped, errors: [{ row_index, reason }] }`. Skipped rows do not abort the whole import. The user sees a toast like *"Imported 142 of 145 rows. 3 skipped (date format unrecognized). [See details]"* — clicking opens a panel with the row indices and reasons. The user can download a CSV of just the skipped rows to fix and re-import.

### 5.4 UI / UX

**Finance home (default to current month)**
- Top: one sentence — *"You've spent $342 of your $480 monthly budget. On pace to finish at $410."* Generated server-side from the summary endpoint; no template artifacts allowed in tests.
- Below: category cards with budget bars. Color: green <80%, yellow 80–100%, red >100%. Includes spent / budget figures.
- Cards without a set budget show *"Set a budget"* call-to-action inline.
- Sparklines (last 6 months) per category, kept small and stripped of axes — they're context, not analysis.

**Transactions list (filterable)**
- Month picker at top.
- Quick-add bar at top of list: single text input — *"20 lunch food"* / *"got paid 1200 salary"*. Server-side NL parse decides amount, category, kind (expense/income). Preview chip on the right before submit. When the parser is uncertain about any of `{amount, kind, category}`, submitting opens a modal pre-filled with what *was* parsed and waits for the user to complete it — the input is never silently dropped or guessed.
- Inline edit on click; delete on right swipe (mobile) or button (desktop).

**Recurring transactions tab**
- List with next-occurrence date, "Skip next" / "Pause" / "Edit" buttons.
- Add flow uses the same recurrence DSL as tasks; the humanizer drives the preview ("Every month on the 1st").

**CSV import wizard (modal)**
1. Upload file.
2. Preview shows the first 10 rows in a table; column headers are guesses, draggable to remap.
3. Pick a default category for unmapped rows (or "Skip these").
4. Click Import → progress bar → toast on completion ("Imported 142 transactions, skipped 3 (date format unrecognized)").

**Settings (finance section)**
- Currency picker (USD / EUR / GBP / ETB / etc. — list, not free-form).
- Default category for quick-adds when AI/NL is ambiguous.

### 5.5 Tests

- **Backend unit:** budget upsert respects UNIQUE; recurring generation produces correct next-instance dates across daily/weekly/monthly variations; summary computation handles months with zero transactions; CSV parser handles BOM, trailing whitespace, mixed-case headers.
- **Backend integration:** import preview → commit → assert N rows inserted, file deleted from `${UPLOAD_DIR}`; quick-add round-trip produces expected transaction.
- **Frontend component:** budget bar color thresholds; sparkline empty state; quick-add preview chip behavior.
- **E2E:** Set a budget → log enough transactions to cross 80% → assert bar turns yellow → cross 100% → assert red. Run a CSV import on a fixture file (sample bank statement, redacted) → assert summary updates → undo by deleting (mass-delete by import-batch tag, see §5.7).
- **iOS:** Monthly summary card renders; quick-add available; budget warning surfaces.

### 5.6 Performance bar

200-row CSV import: < 2 seconds end-to-end. 10k-transaction summary endpoint: < 100ms. These are the only two perf targets that matter in this module.

### 5.7 Import-batch traceability

Every transaction inserted via an import is tagged with `import_batch_id`, the column added in §5.2. An "Undo import" action in the imports list does a soft-delete of all transactions with that batch ID (atomic; one transaction). Available indefinitely while the batch row exists — we don't time-limit because the user is the only actor and they'll either keep or undo based on what they see in the monthly summary.

A future hard-purge sweep (out of scope here) would remove batches older than the user's chosen retention. For this plan, batches are kept forever.

### 5.8 Iteration gate

One real month of personal finance tracking. Pass criteria:
- Every personal recurring expense (rent, subscriptions, salary) lives in YeneDesk and is generated automatically.
- The author can answer "am I on track this month?" in under 5 seconds of opening the app.
- A real bank statement (≥200 rows) imports cleanly with manageable mapping work.
- Telegram-captured expenses land in the right category ≥85% of the time (the AI is doing fuzzy category matching against the user's categories; tested in §6).

---

## 5.9 Backup, export, and import (cross-cutting, lives in Settings)

Even without the Owner Console, the product ships a usable backup story. This is a § all three modules contribute to.

**Endpoints**

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/backup/snapshot` | Create a backup bundle now; return `{ id, size_bytes, sha256, created_at }` |
| `GET` | `/api/backup/list` | List available bundles |
| `GET` | `/api/backup/:id/download` | Stream the bundle |
| `POST` | `/api/backup/restore` | Upload + restore (gated by typed confirmation) |
| `GET` | `/api/export/notes?format=md` | Zip of Markdown (also reachable from §4.3) |
| `GET` | `/api/export/finance?format=csv&from=&to=` | Period CSV (also reachable from §5.3) |
| `GET` | `/api/export/tasks?format=json` | Tasks as JSON |

**Bundle format.** A `.tar.gz` containing: a SQLite dump (`.sql` text + binary `.db` copy), the `${LOG_DIR}` contents from the last 30 days, and a `manifest.json` with version, schema version, counts, and SHA-256 of each file. Encrypted with a passphrase set in Settings → Backups using **PBKDF2-SHA256 with 600k iterations** (NIST SP 800-132 current recommendation; revisit upward over time), random 16-byte salt per bundle, AES-256-GCM with a random 12-byte nonce. The passphrase's hash (separate verifier, also PBKDF2 with different salt) is stored to validate user input; the encryption key is derived on every restore and never persisted.

**Restore.** Decrypts → verifies SHA-256s → opens the bundled `.db` in a temp location → runs schema-version compatibility check → swaps. The current DB is auto-snapshotted before the swap; if restore health-check fails, the auto-snapshot rolls back automatically.

**Schedule.** Optional daily / weekly / monthly auto-backup with rotation (keep last N). Off by default; Settings nudge appears after week one of use.

**Cloud storage.** Optional S3/R2/Backblaze. Configured in Settings with the user's credentials; YeneDesk uploads bundles after creation. Failed uploads retry with backoff; persistent failures surface as toast in Settings, never silent.

**Test:**
- Round-trip: snapshot → wipe DB → restore → assert every table row count matches the pre-wipe state and a sample of high-value rows (a specific note, a specific transaction).
- Tamper detection: corrupt one byte of the bundle → restore rejects with a clear error naming the corrupted file.
- Cross-version: a bundle from schema v6 restored on schema v9 triggers the migration runner; assert tables end up at v9 with no data loss.
- Wrong passphrase: refused without leaking which check failed.

---

## 6. Capture-pipeline updates (the moat work)

These three modules are only as good as the bot's ability to route messages into them correctly.

### 6.1 Tool definitions

The AI's tool palette grows. New / updated tool schemas (Zod, shared with the parsing layer):

- `create_task` — adds `recurrence_rule` (RRULE-lite string), `parent_task_id` (rarely populated from bot), `due_date` (NL allowed; the server re-parses), `subtasks: string[]` (each becomes a child task on apply).
- `create_note` — adds `tags: string[]`, `kind: 'note' | 'journal'`.
- `create_expense` — adds `recurrence_rule`, `category_hint: string` (server-side fuzzy match against the user's `finance_categories`).
- A new `set_budget` tool — *"set my food budget to $400"* — is genuinely useful and trivially supported.

**Routing for the two un-polished modules.** Meals and Fitness keep their existing tools (`create_workout`, `create_meal_plan_entry`, `create_recipe`) without enhancements. When the user says *"ran 5k today"*, the AI should route to `create_workout`. When they say *"plan to make pasta tomorrow night"*, route to `create_meal_plan_entry`. The system prompt names this routing rule explicitly so the model doesn't dump everything into Notes. Meals/Fitness routing accuracy is tracked separately in the corpus (target: ≥80%, lower than the three core modules because they're not the priority).

### 6.2 System prompt

Updated examples cover the new shapes. Crucially, the system prompt includes the user's current categories (top 20 by transaction count) so the model has actual targets to match. Re-fetched each call (cheap; SQLite is fast). Keeps the model honest.

### 6.3 Inbox preview UI

Today the inbox shows draft actions as a JSON-like blob. Update the preview to render each action as a styled card matching its destination module:

- Task card: content, due-date chip, recurrence (humanized), subtasks list, parent link if any.
- Note card: title, content snippet, tags, kind icon.
- Expense card: amount, category, date, recurrence chip if any.
- Budget card: category + amount + "for [month]".

The owner can edit each field inline before clicking Confirm. Confirmation wraps every insert in a single `db.transaction(() => { ... })`; any per-row failure aborts the whole apply and leaves the ingestion in `failed` state with the error captured. There is no partial-apply state.

**Re-validation on confirm.** `draft_actions_json` is re-parsed through the same Zod schemas at confirm time, not trusted blindly from the row. A corrupted or malformed row returns 400 with the validation error; the ingestion is moved to `failed` state. (This closes the gap surfaced in the static review.)

### 6.4 Test corpus

A fixture of 50 representative Telegram messages with expected tool calls and resulting DB rows. Lives at `backend/tests/fixtures/capture-corpus.json`. Used to:
- Regression-test the AI parsing across provider switches.
- Provide ground truth for routing accuracy ("the moat metric").
- Catch system-prompt drift early.

**PII hygiene.** The corpus is hand-authored synthetic data (made-up names, amounts, dates) — never copied from real user messages. A `corpus-lint` test asserts no entries match common real-user signals (the author's real phone numbers, email patterns from `app_settings`). If real-message replay ever becomes useful, those go into a separate gitignored `capture-corpus-private.json` excluded from the repo and pulled in only for local runs.

Routing accuracy is *measured*, not assumed. Target: ≥90% on the corpus for the **primary** provider (the one the user is configured to use). Secondary providers (alternates the user might switch to) must hit ≥80%; below that threshold, the provider is marked "degraded" in the AI settings UI rather than blocking the entire ship. The primary-provider 90% bar is a release blocker.

---

## 7. Dashboard updates (lightly, just enough)

The three modules pull their weight on the home dashboard:

- **Tasks card**: 5 most-pressing Today tasks with inline checkbox + snooze button. "View all" → Today view.
- **Notes card**: today's journal entry preview (if any) + dashboard-pinned note (if any) + 3 most recent edits.
- **Finance card**: the one-sentence summary + 3 over-/near-budget categories with mini-bars.

Meals/Fitness keep their existing cards but move below the fold. The dashboard's top half is for the three.

The CaptureStrip stays — it's the moat's surface here.

---

## 8. Review module updates (lightly)

Weekly review fetches richer slices for the three:

- **Tasks**: completed-this-week count, current streak, carry-over list with one-click "snooze to next Monday" bulk action.
- **Notes**: top tags this week, journal-entry highlights (first sentence of each entry).
- **Finance**: actual vs. budget, biggest categories, recurring expenses arriving in the next 7 days.

Meals/Fitness keep their existing thin slices.

---

## 9. Cross-cutting quality bars

These apply to *every* PR in this plan. No exceptions.

- **Tests required.** New behavior ships with tests at the appropriate level (unit for pure logic, integration for endpoints, E2E for user-visible flows).
- **Perf budget — measured.** A dedicated test suite at `backend/tests/perf/` seeds known-size fixtures and asserts latency bounds:
  - Notes search at 10k notes: p95 < 100 ms.
  - Tasks `view=today` at 5k tasks: p95 < 50 ms.
  - Finance summary at 50k transactions: p95 < 100 ms.
  - CSV import (200 rows): wall-clock < 2 s.
  - Run via `npm run test:perf` (a script we add to `backend/package.json`). Not run in default CI to avoid noise; run on pre-release verification and dogfood checkpoints.
- **Accessibility.** Every interactive element keyboard-reachable. Color contrast AA. `prefers-reduced-motion` honored. Tested with `@axe-core/playwright` (added as a Playwright dev dep) on the major flows.
- **Mobile.** Every flow tested at 375px width. Drag-and-drop falls back to long-press menus on touch (dnd-kit supports this natively; we just configure it).
- **Dark mode.** Tested per screen. Not a single hard-coded color; all colors via Tailwind semantic tokens (`bg-surface`, `text-foreground`, etc.) defined once in CSS variables.
- **Error handling.** Every mutation has an `onError` toast naming the action ("Couldn't snooze the task — try again"). Network failures offer retry; validation failures explain what's wrong; server 5xx invites the user to copy a one-line incident reference (correlates to the backend `request_id`).
- **Empty states.** Every list view has a thoughtful empty state — not "No items."
- **Copy review.** Every new user-visible string passes a single editor pass for plain language. No "Defer," "Persist," "Failed: 500."
- **Logging.** Every endpoint logs at info on entry and warn on failure with `request_id`. No `console.*`.
- **ESLint enforced.** `no-console`, `no-unused-vars`, `no-restricted-imports` (block direct `fetch` calls in module pages once TanStack adopted). CI fails on violation.
- **Migration tests.** A single `backend/tests/migrations.test.js` runs every migration in order against an empty DB *and* against a fixture DB representing the state before this plan started. Both must end at the same schema with no errors. Catches reordering bugs and missing-column references.
- **Retention summary.** Default retention windows for accumulating tables (configurable via env):
  - `note_revisions`: 20 most recent per note (no time limit).
  - `scheduler_runs`: 90 days.
  - `${LOG_DIR}` daily files: 30 days.
  - `finance_import_batches`: forever (user-driven undo).
  - `message_ingestions`: existing 1-hour expiry preserved; `applied`/`cancelled` rows purged after 90 days.
  - `note_tags` orphaned to soft-deleted notes: kept (so restore works); cleaned on hard-purge (out of scope).

---

## 10. Iteration mechanics

This is how we *actually* execute, not just ship.

1. **Plumbing-first sequencing.** §2 lands as one merged effort with full tests before any §3–§5 UI work starts. Untested plumbing is the most expensive bug class; pay for it upfront.
2. **Per-module dogfood week.** After §3 (Tasks) ships, dogfood for one real week — *only* the new build for personal task management. Issues found on day 1–7 feed a fix list that lands before §4 begins.
3. **Capture-pipeline updates land alongside each module.** When Tasks ships, the `create_task` tool definition ships with it; same for Notes / Finance.
4. **No new module behavior without a test.** Reviewers reject PRs that ship a feature without a test naming the behavior.
5. **The 30-day final dogfood.** After all three modules ship, the author runs their entire personal productivity life on YeneDesk for 30 consecutive days *with no scripts, no manual SQL, no terminal*. Every friction point is captured. The plan declares Done when this 30-day run produces zero blocker friction.
6. **No new top-level features during dogfood.** New ideas go to a parking lot doc. Dogfood is for hardening, not feature creep.

---

## 11. Final goal

**The product runs the author's actual life for 30 consecutive days, on the new module surfaces, without intervention.** Concretely:

- **Tasks.** Every recurring obligation in the author's life (bills, vitamins, weekly review, family calls) lives as a recurring task in YeneDesk and fires on the correct day. Snooze is used at least 5 times a week without friction. Telegram-captured tasks route correctly to the right shape (`due_date`, `recurrence`, `subtasks`) ≥90% of the time.
- **Notes / Journals.** A daily journal entry exists for ≥25 of the 30 days, written in YeneDesk. The author finds any note from the corpus in ≤2 search interactions. Tags are used naturally on ≥80% of new notes. At least one revision is restored during the period and the recovery feels safe.
- **Finance.** Every transaction of the 30 days is recorded — via Telegram, quick-add, or imported. Monthly budgets are set; the end-of-month summary matches the user's external reference (bank statement totals, mental model, whatever they cross-check against) — off by ≤2% allows for genuine ambiguity in categorization, not for math bugs. At least one real bank-statement CSV is imported during the period.
- **Capture pipeline.** Telegram-routing accuracy on the live corpus stays ≥90%. No "I had to fix it in the inbox" friction more than once a week.
- **Reliability.** Zero error toasts from unhandled exceptions (toasts from intentional validation errors are expected and fine). Zero data loss incidents. At least one real backup created and one test restore performed during the 30 days. Backend uptime as far as the author can tell: 100%.

If any criterion fails, the responsible module re-enters dogfood with a fix list and the 30-day clock restarts.

---

## 12. Explicit anti-goals (so scope holds)

These will be tempting; they are not in this plan.

- **No new modules.** Meals and Fitness remain; nothing else gets added.
- **No multi-user.** Not now, not as a "future-proof" prep. Schema stays single-user.
- **No collaboration / sharing.** A second person looking at your YeneDesk requires giving them your password; that's correct.
- **No wiki backlinks (`[[note]]`).** Genuinely useful; not v1 of this plan.
- **No projects / areas for tasks.** Tags on notes carry that load if needed.
- **No external calendar sync.** Not now.
- **No mobile push notifications.** Telegram is the notification channel.
- **No Tailwind v4 migration in this plan.** Separate effort.
- **No TypeScript migration.** Separate effort.
- **No ops-dashboard / onboarding work.** Separate plan in `OWNER_CONSOLE_PLAN.md`.

When a proposal is tempting and falls under the anti-goals list, the answer is "after the 30-day dogfood proves the three modules hold."
