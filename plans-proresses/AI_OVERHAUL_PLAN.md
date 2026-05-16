# YeneDesk AI Backend Overhaul Plan

Companion to `IMPLEMENTATION_PLAN.md`. This document covers the AI/LLM stack:
adapters, tool routing, prompts, Telegram capture, dashboard `/ask`, and the
schema that backs them. Where a task in the remediation plan already addresses
an item it is cited (T-701..T-704) and not re-done.

Scope of audit and design: every file enumerated in the briefing. Out of scope
unchanged: web UI, iOS UI, ops-dashboard, deploy, non-AI CRUD routes.

---

# PHASE 2 — AUDIT

## 2.1 What genuinely works

Five things are correct today and must be preserved.

1. **Provider-neutral adapter shape.** `backend/lib/ai/client.js:39-85` calls a
   tiny 5-function adapter contract (`endpointPath`, `buildHeaders`,
   `buildRequestBody`, `parseResponse`). Adding a new provider is a new file in
   `providers/` plus one line in `ADAPTERS` / `ADAPTER_BY_PROVIDER`. The three
   adapters (`openai-compatible.js`, `anthropic.js`, `gemini.js`) all normalize
   to the same `{ content, toolCalls }` shape so callers do not branch on
   provider.
2. **Tool schemas live in one file and are re-validated with Zod after the
   model responds.** `backend/lib/integrations/fireworks.js:9-86,437-487`. The
   adapters convert OpenAI-style tool defs to Anthropic / Gemini shapes
   (`anthropic.js:31-51`, `gemini.js:83-95`), so the canonical format is one
   schema not three.
3. **Staged-actions confirmation flow.** `message-ingestions.js:252-428`
   applies all draft actions in a single SQLite transaction, with idempotency
   keyed on `(provider, chat_id, message_id)` (`message-ingestions.js:48-58`,
   `schema.sql:196-197`). Telegram retries cannot double-write.
4. **Settings hot-swap of provider/model with secrets env-only.**
   `backend/lib/ai/config.js:11,67-99`. API keys never get persisted to
   `app_settings`; the iOS Settings screen can flip provider/model without a
   restart but cannot exfiltrate keys.
5. **Cross-provider parity tests.** `backend/tests/ai-adapters.test.js`
   exercises the three adapters against fake fetch with the same canonical
   request shape, catching response-parsing regressions when an adapter is
   touched.

## 2.2 Concrete failure modes

Each item names a file, a line range, and a scenario where the system visibly
breaks.

1. **No timeout on the provider call.**
   `backend/lib/ai/client.js:65-69` does `await fetchImpl(url, { ... })`
   without an `AbortController`. A slow Fireworks / Anthropic call holds the
   Telegram webhook lifecycle open until the kernel times out the socket.
   Telegram has retried the webhook by then; the user gets a duplicate ingest
   attempt that the unique index rejects with a logged failure, and the
   original message reply never arrives. *T-701 in the remediation plan adds
   `fetchWithTimeout`; this overhaul builds the observer/retry layer on top of
   it.*

2. **Only the first tool call is processed.**
   `fireworks.js:497-507` reads `message?.toolCalls?.[0]` then drops the rest.
   A multi-action message like "ran 5km this morning and paid 40 for groceries"
   creates a workout *or* an expense, never both. The user re-sends the missed
   half. *T-703 makes `parseToolResponse` iterate; this overhaul makes the
   agent loop drive the multi-call response end-to-end.*

3. **No retry on transient 429/502/5xx from the provider.**
   `backend/lib/ai/client.js:71-81` throws on the first non-2xx response with
   `status = 502`. Anthropic rate-limit responses (429 retry-after) and
   Gemini transient 500s become user-visible "AI parser failed" messages
   (`telegram-service.js:414`). Empirically the same prompt re-sent 2 seconds
   later succeeds; the code does not try.

4. **Zero observability.**
   No call site logs provider/model/prompt_tokens/completion_tokens/
   duration_ms/cost_usd. `dashboard.js:177-181` logs *fetch* failures for
   weather/quote but not for the AI call. `client.js` and `fireworks.js` log
   nothing. There is no `ai_calls` table. We cannot answer "how much did the
   AI cost last week?" or "did the prompt change regress accuracy?" or "what
   was the p95 latency on `/ask` yesterday?".

5. **System prompt rebuilt with today's date inlined every call.**
   `buildSystemPrompt` (`fireworks.js:325-370`) and
   `buildWorkspaceAnswerPrompt` (`fireworks.js:517-531`) interpolate
   `getLocalDateString()` into the prompt text. With Anthropic prompt caching
   this defeats the cache: a new prefix per day forces a full cache write
   instead of cheap reads. With OpenAI / Fireworks the date interpolation is
   benign but the ~1200-token system prompt is re-billed every parse call.

6. **`resolveDateRange` ignores the user timezone.**
   `query-executor.js:8-15` uses `new Date()` and host-local `getFullYear()` /
   `getMonth()` / `getDate()`. The dashboard summary endpoint resolves "today"
   via the saved weather-location TZ (`dashboard.js:253`), but `/api/dashboard/ask`
   pipes the same date string through `executeQuery` which uses the host's
   `process.env.TZ`. A user in `Asia/Tokyo` whose VPS runs UTC will see
   `/dashboard/summary` say "today = 2026-05-16" and `/ask` "today is empty
   for tasks" because executor still thinks it's 2026-05-15. *T-302
   partially fixes this in the remediation plan; this overhaul makes the
   contract explicit at the executor signature.*

7. **`looksLikeFollowUpQuestion` is a 6-word regex.**
   `telegram-service.js:93-109` treats short messages starting with "and",
   "what about", "how about" as follow-ups if they don't contain a workspace
   keyword. It misclassifies "and how much for food?" (the word `food` is
   not in the keyword set) as a follow-up that *reuses last query's data
   payload* — the user gets a stale answer about an unrelated topic. It also
   misses "are those done?" right after a tasks query.

8. **Recent-query context is a single-turn snapshot.**
   `schema.sql:55-63` + `telegram-service.js:32-91`. Only the most recent
   `(question, query, data, answer)` per chat is stored; a third turn
   replaces the second. "What did I spend last month?" → "Show only food" →
   "What about transport?" — by the third turn the first answer is gone.
   `executeQuery` is also not re-run; the model is shown the *previous data
   payload* with the new question, so "what about transport?" sees only the
   food rows the prior turn produced.

9. **Answer maxTokens hard-capped at 220.**
   `fireworks.js:584`. A ranked breakdown of 10 categories with monthly
   trend hits the cap and produces a truncated reply. The web `/ask` cannot
   ever return prose longer than ~150 words.

10. **`executeQuery` returns full row content unbounded.**
    `query-executor.js:113-145` (`queryNotes`) selects `content` directly,
    capped only by `LIMIT 20`. A user with twenty 4 KB notes generates an
    80 KB JSON payload that `answerWorkspaceQuery` (`fireworks.js:578`) sends
    as a single user-role message. On Fireworks this can exceed the
    `max_tokens` budget; on Anthropic it inflates input cost. There is no
    truncation, no projection, no field whitelist.

11. **`toolChoice: 'auto'` on the capture path with no recovery.**
    `parseMessage` (`fireworks.js:604-614`) lets the model choose to answer
    in plain text. When it does, `parseToolResponse` (`fireworks.js:497-515`)
    returns `{ tool: null }` and the Telegram handler replies "I could not
    turn that into an action. Rephrase it more directly"
    (`telegram-service.js:320`). No retry with `toolChoice: 'required'`, no
    second-pass with a tighter prompt, no structured-output enforcement.

12. **No vision / no audio.**
    `telegram-service.js:276-279` rejects every non-text update with "Text
    only for now." Forwarded receipts, voice memos, and photos cannot be
    captured. Provider capabilities (OpenAI vision, Anthropic image content
    blocks, Gemini image parts, OpenAI Whisper transcription) are unused.

13. **No semantic search over notes/journals.**
    `queryNotes` is `LOWER(title) LIKE '%kw%'` (`query-executor.js:113-130`).
    "Find the note where I described the project Alex pitched at lunch"
    fails because none of the literal keywords from that phrase appear in
    the note. Single-user scale still has hundreds of journals over a year;
    keyword-only search degrades fast.

14. **AI cannot edit or delete existing records.**
    The tool registry (`fireworks.js:319`) is insert-only. "Actually that
    workout was 45 minutes not 30" requires the user to open the workouts
    page and edit by hand. Same for "delete the reminder about dentist". No
    `edit_*` / `delete_*` tools, no `find_by_recent` helper for the model to
    target a specific row.

15. **`category_hint` fallback creates duplicate categories.**
    `expensePayloadSchema` (`fireworks.js:44-52`) accepts both
    `category_name` and `category_hint`; `findOrCreateCategory`
    (`message-ingestions.js:200-214`) takes the first non-empty value and
    case-insensitively matches it against `finance_categories.name`,
    inserting a new row if none matches. "groceries" and "Food" become two
    rows that should be one. No synonym map, no semantic match.

16. **No eval / regression harness.**
    `tests/fireworks.test.js` covers Zod schemas and tool-name routing
    *given* a known message shape. There are no input→expected fixtures
    that replay through the configured provider. Swapping
    `AI_MODEL=claude-haiku-4-5` from `claude-sonnet-4-5` is impossible to
    validate beyond "does the unit suite still pass" — which it always will,
    because the suite mocks the network.

## 2.3 Cost / latency / capability ceiling

Token estimates per current call path (Anthropic Sonnet pricing 2026-05,
$3 in / $15 out per Mtok unless noted; system prompt ~1100 tokens of static
text + ~10 tokens of date).

| Path | Calls | Input/call | Output/call | Cost (Sonnet 4.5) | Latency now |
|------|-------|-----------|------------|-------------------|-------------|
| Telegram capture, single tool | 1 × `parseMessage` | ~1200 (sys + msg) | ~150 (tool args) | ~$0.0058 | ~1.8s p50, **unbounded p99** (no timeout) |
| Telegram query | 1 × `parseMessage` + 1 × `answerWorkspaceQuery` | ~1200 + ~3500 (sys + JSON ctx) | ~150 + ~120 | ~$0.018 | ~3.5s p50 |
| Web `/api/dashboard/ask` | same as Telegram query | same | same | ~$0.018 | same |
| Follow-up Telegram turn | 1 × `answerWorkspaceQuery` w/ prior ctx | ~3700 | ~120 | ~$0.013 | ~1.7s |

**Biggest cost driver:** `answerWorkspaceQuery` sends `executeQuery`'s full
JSON payload to the model on every workspace question. With prompt caching
the static system prompt could drop to ~$0.0003/call read instead of
$0.003/call write, a ~10× reduction on the prompt portion; the JSON payload
remains the dominant cost. Aggressively projecting `queryNotes` and
`queryTasks` rows down to `{id, title, due_date, kind}` (drop the full
`content` blob) shrinks the input by ~70% on notes-heavy queries — bigger
win than provider migration.

**Latency budget today:** unbounded, because `chatComplete` has no timeout.
After T-701 lands (AI default 20s), p99 ≤ 20s per call; a Telegram query
path with `parseMessage` + `answerWorkspaceQuery` then bounds at ~40s — past
Telegram's webhook patience (it retries after 30s). The overhaul must
either parallelize the two calls (one with `parseMessage` + immediate execute
+ streaming reply) or accept a tighter 12s budget per call.

## 2.4 Gaps vs mainstream production LLM patterns

Patterns absent today that apply at single-user scale, ordered by leverage.
Rejected patterns explicitly named at the end.

**Apply:**

- **Per-call observability table.** One INSERT per `chatComplete`. Without it
  every other improvement (model swap, prompt change, cost tuning) is
  unverifiable.
- **Anthropic prompt caching on the static system prompt.** Adapter sets
  `cache_control: { type: 'ephemeral' }` on the system block; the date is
  moved out of the cached prefix into a small per-call suffix or the user
  message. Cache hit rate ≥ 90% on parse calls.
- **Structured outputs / strict tool use.** OpenAI `response_format` with a
  JSON schema (or `tool_choice: { type:'function', name:'…' }` with strict
  mode) eliminates the "model returned text instead of a tool call" path
  (failure mode 11). Anthropic supports the same via
  `tool_choice: { type: 'tool', name: '…' }` and `disable_parallel_tool_use`.
- **Streaming for `/api/dashboard/ask`.** SSE response, first byte in ~300ms
  instead of 3.5s. Adapter layer already isolates request building; add a
  `stream: true` branch.
- **Eval / regression fixtures.** Per-tool input→expected pairs replayed
  through the live provider during a `npm run ai:eval`. Detects accuracy
  drift on prompt or model change. Fits in <500 lines of node.
- **Retry with jittered backoff.** Single-user scale, but provider 429s and
  502s happen. 3 retries with 200ms / 800ms / 3200ms + ±50% jitter on
  retryable status codes (408, 429, 500, 502, 503, 504, AbortError).
- **Multi-step agent loop with a bounded tool budget.** A query like "what
  was my biggest expense category last month and which receipt was the
  largest?" needs two `query_data` calls then a synthesis. Today the
  workflow is one-shot. Add a small loop (`max_steps = 4`) where the model
  can call `query_data` repeatedly, accumulating tool results.
- **Conversation thread persistence.** Replace single-turn
  `telegram_recent_queries` with `ai_conversations` + `ai_messages` tables.
  Last N turns fed back as context, capped by a token budget. Removes the
  brittle regex follow-up detection.
- **Semantic search via `sqlite-vec`.** Embed note `content_text` on insert,
  store vectors in the same SQLite file. New tool `search_notes_semantic`
  for the model to call. No new process, no new dependency stack.
- **Request deduplication.** Hash of `(question, recent_conversation_state,
  model_id)` → 60s cache. The user double-tapping "Send" on the iOS Ask
  view costs $0.018 today; with dedup it costs $0.018 once.
- **Vision input on Telegram.** Image + caption → `log_expense` for
  receipts, `create_note` for whiteboards. Provider-conditional: enabled
  only when the active adapter declares image capability.
- **Audio input on Telegram.** Voice memo → text via OpenAI Whisper (or
  Gemini's audio part), then the normal parse path. Provider-conditional.

**Reject — does not apply at single-user scale or violates constraints:**

- LangChain / LlamaIndex / Vercel AI SDK / Mastra. The custom adapter
  surface is ~250 lines total; a framework would replace it with thousands
  of lines of abstraction and reintroduce vendor lock-in.
- External vector DB (Pinecone, Weaviate, Qdrant). `sqlite-vec` keeps
  vectors in the same `.db` file, same backup, same restore.
- LangSmith / Helicone / Honeycomb. External telemetry sinks for a private
  workspace are a privacy regression. Local `ai_calls` table + pino is
  sufficient.
- Content-safety output filter. The user is the only consumer; an
  out-of-band classifier would only add cost.
- Caching of full answers across users. Single-user — there is no other
  user to share the cache with.
- Multi-step ReAct with arbitrary tool composition. Overkill for a
  workspace that has six domain tools. The bounded loop above is enough.
- `looksLikePromptLeak` rewrite to an allowlist. User-declined in
  `IMPLEMENTATION_PLAN.md` §7 (I-31); the regex stays as defense-in-depth.
- Token-budget guard on context size (`IMPLEMENTATION_PLAN.md` §7 I-32) is
  declined; this overhaul addresses the underlying cause (over-large
  `executeQuery` payloads) by projecting columns, not by capping tokens.

---

# PHASE 3 — TARGET-STATE DESIGN

## 3.1 Architecture sketch

```
   Telegram update                           POST /api/ai/ask (web/iOS)
        │                                            │
        ▼                                            ▼
   ┌────────────────────┐                  ┌─────────────────────┐
   │ input-normalizer   │ ← voice/photo →  │ input-normalizer    │
   │ text | audio→text  │   (vision/STT)   │ text only           │
   │ photo→multipart    │                  │                     │
   └─────────┬──────────┘                  └──────────┬──────────┘
             │                                        │
             ▼                                        ▼
   ┌──────────────────────────────────────────────────────────────┐
   │ conversation-store (ai_conversations + ai_messages)          │
   │ load last N turns, capped at token budget                    │
   └──────────────────────────┬───────────────────────────────────┘
                              ▼
   ┌──────────────────────────────────────────────────────────────┐
   │ agent-runner (bounded loop, max_steps = 4)                   │
   │  step 1: chatComplete(parse) → tool calls                    │
   │  step 2: dispatch each tool                                  │
   │    ├─ query_data / search_notes_semantic → query-executor    │
   │    ├─ create_*/log_*/edit_*/delete_*   → stage in ingestion  │
   │    └─ answer_query                     → terminal            │
   │  step 3 (if data tools): chatComplete(answer w/ data)        │
   │  step 4: emit reply                                          │
   └────┬─────────────────────────────────────────────────────────┘
        │
        │ every chatComplete call → ai-observer.record()
        ▼
   ┌──────────────────────────────────────────────────────────────┐
   │ ai_calls table (provider, model, tokens, ms, cost, status)   │
   └──────────────────────────────────────────────────────────────┘
        │
        ▼ for staged writes:
   ┌──────────────────────────────────────────────────────────────┐
   │ message-ingestions  (Telegram preview/confirm/cancel)        │
   │ direct apply        (web /ask returns staged actions)        │
   └──────────────────────────────────────────────────────────────┘
        │
        ▼
   user reply (Telegram sendMessage / SSE stream / JSON)
```

The agent-runner is the only new control structure; everything else is
existing modules with sharpened contracts.

## 3.2 Module-by-module verdict

| File | Verdict | Reason (failure mode → fix) |
|------|---------|-----------------------------|
| `backend/lib/ai/client.js` | **REWRITE** | FM-1, FM-3, FM-4: add timeout (post-T-701), retry-with-jitter, streaming branch, observer hook, usage extraction. Stays under 200 lines. |
| `backend/lib/ai/config.js` | **EXTEND** | FM-5, support per-purpose model overrides (`AI_PARSE_MODEL`, `AI_ANSWER_MODEL`, `AI_EMBED_MODEL`) and per-purpose adapter capability checks (vision, audio, prompt-cache). |
| `backend/lib/ai/providers/openai-compatible.js` | **EXTEND** | FM-3 (usage), FM-11 (`response_format` json schema, strict tool use), FM-12 (vision content parts), streaming SSE parsing. |
| `backend/lib/ai/providers/anthropic.js` | **EXTEND** | FM-3 (usage), FM-5 (`cache_control: { type: 'ephemeral' }` on system block), FM-12 (image content blocks), streaming, `disable_parallel_tool_use` knob. |
| `backend/lib/ai/providers/gemini.js` | **EXTEND** | FM-3 (usage), FM-11 (`response_schema`), FM-12 (image inline_data), streaming. |
| **NEW** `backend/lib/ai/observer.js` | **NEW** | FM-4: writes one `ai_calls` row per `chatComplete`; never throws. Injected into client. |
| **NEW** `backend/lib/ai/retry.js` | **NEW** | FM-3: jittered backoff on 408/429/5xx/AbortError. ≤80 lines. |
| **NEW** `backend/lib/ai/tools/registry.js` | **NEW** | FM-14: declarative tool defs (name, description, schema, handler). Replaces the giant inlined list in `fireworks.js:96-319`. |
| **NEW** `backend/lib/ai/tools/edits.js` | **NEW** | FM-14: `edit_finance_transaction`, `edit_task`, `edit_workout`, `delete_*` tools with handlers that target the most recent matching row. |
| **NEW** `backend/lib/ai/agent.js` | **NEW** | FM-2, FM-11: bounded multi-step loop. `runAgent({ surface, conversationId, input }) → { reply, ingestionId? }`. |
| **NEW** `backend/lib/ai/conversations.js` | **NEW** | FM-7, FM-8: CRUD over `ai_conversations` + `ai_messages`; `loadThread(surface, key, { tokenBudget })`. |
| `backend/lib/integrations/fireworks.js` | **SPLIT + RENAME** | T-704 already renames to `ai-workspace.js`. This plan further splits: tools live in `lib/ai/tools/`, system prompt builders move to `lib/ai/prompts/`, parser stays in the renamed file but shrinks to ~150 lines. |
| **NEW** `backend/lib/ai/prompts/parse.js` | **NEW** | FM-5: static system prompt with no inlined date (date moves to a per-call suffix). Adapter marks this block as cacheable on Anthropic. |
| **NEW** `backend/lib/ai/prompts/answer.js` | **NEW** | FM-5, FM-9: static answer system prompt. Output token cap raised to 700; trimmed by token-budget guard on the context payload, not on the reply. |
| `backend/lib/integrations/query-executor.js` | **REWRITE** | FM-6, FM-10, FM-13: TZ-aware (accepts a `tz` parameter, not env-local); accepts `{ start_date, end_date }` in addition to `period`; projects narrow columns (drop `content` from `queryNotes`); new `search_notes_semantic` backed by `sqlite-vec`; new `find_recent_*` helpers for edit tools. |
| `backend/lib/integrations/telegram-service.js` | **SPLIT** | FM-7, FM-12: thin webhook handler delegating to `runAgent`. `looksLikeFollowUpQuestion` deleted (failure mode 7); follow-up detection becomes the model's job via conversation thread. Voice/photo branch added (FM-12). |
| `backend/lib/integrations/message-ingestions.js` | **EXTEND** | T-703 adds multi-action support; this plan adds `edit_*` action kinds (FM-14) and a `findOrLinkCategory` that matches case-insensitive plus a 1-week recent-name lookup (FM-15). |
| `backend/lib/integrations/response-formatter.js` | **KEEP** | Still the fallback when the model errors. No changes. |
| `backend/lib/integrations/telegram-api.js` | **EXTEND** | FM-12: add `getTelegramFile`/`downloadTelegramFile` for voice + photo payloads. |
| `backend/lib/integrations/config.js` | **KEEP** | |
| `backend/routes/dashboard.js` | **SPLIT** | Extract `/ask` into a new `backend/routes/ai.js` with SSE streaming. Existing dashboard stays. |
| **NEW** `backend/routes/ai.js` | **NEW** | FM-9 streaming, plus `/api/ai/conversations/:id`, `/api/ai/calls` for ops surfacing. |
| `backend/schema.sql` | **EXTEND** | New tables (3.3). `telegram_recent_queries` deprecated after one-shot backfill, dropped in a later migration. |
| **NEW** `backend/lib/migrations.js` entries 10–15 | **NEW** | one migration per schema delta; idempotent. |
| `backend/tests/fireworks.test.js` | **KEEP** (rename → `ai-workspace.test.js`) | Existing assertions stay valid; new assertions for multi-tool-call and edit-action paths added. |
| `backend/tests/telegram-service.test.js` | **EXTEND** | Voice/photo branches, agent integration. |
| `backend/tests/query-executor.test.js` | **EXTEND** | TZ-aware date range, projection, semantic search stub. |
| `backend/tests/ai-adapters.test.js` | **EXTEND** | Prompt-cache header on Anthropic, structured-output payload on OpenAI, usage extraction on all three. |
| **NEW** `backend/tests/ai-agent.test.js` | **NEW** | Agent loop step bound, retry, observer. |
| **NEW** `backend/tests/ai-eval.test.js` | **NEW** | Runs a small fixture set offline (mocked provider) to keep CI green; live eval is a separate script (3.6). |
| **NEW** `backend/tests/fixtures/ai-prompts/` | **NEW** | Per-tool jsonl fixtures (3.6). |

## 3.3 Schema changes

All additions ride through `backend/lib/migrations.js` as new migrations 10
through 13. Each migration is idempotent.

```sql
-- migration 10: per-call observability
CREATE TABLE IF NOT EXISTS ai_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,           -- groups multi-step agent runs
  surface TEXT NOT NULL,              -- 'telegram' | 'web' | 'ios' | 'eval'
  call_purpose TEXT NOT NULL,         -- 'parse' | 'answer' | 'route' | 'embed'
  provider TEXT NOT NULL,
  adapter TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  cache_read_tokens INTEGER,
  cache_write_tokens INTEGER,
  cost_usd REAL,                      -- nullable; computed from a const pricing table
  duration_ms INTEGER NOT NULL,
  status_code INTEGER,                -- upstream HTTP status; null on local error
  retry_count INTEGER NOT NULL DEFAULT 0,
  finish_reason TEXT,
  tool_calls_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_calls_created_at ON ai_calls(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_calls_request_id ON ai_calls(request_id);
CREATE INDEX IF NOT EXISTS idx_ai_calls_purpose ON ai_calls(call_purpose, created_at DESC);

-- migration 11: durable conversation threading
CREATE TABLE IF NOT EXISTS ai_conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  surface TEXT NOT NULL,
  external_key TEXT,                  -- telegram chat_id, web session id, ios device id
  title TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_conversations_lookup
  ON ai_conversations(surface, external_key);

CREATE TABLE IF NOT EXISTS ai_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES ai_conversations(id),
  role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'tool')),
  content TEXT,
  tool_calls_json TEXT,               -- assistant turn
  tool_name TEXT,                     -- tool turn
  tool_result_json TEXT,              -- tool turn
  prompt_tokens INTEGER,              -- denormalized from ai_calls for replay
  completion_tokens INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_messages_conv ON ai_messages(conversation_id, id);

-- migration 12: notes embeddings (sqlite-vec; loaded as an extension)
CREATE VIRTUAL TABLE IF NOT EXISTS notes_vec USING vec0(
  note_id INTEGER PRIMARY KEY,
  embedding float[1536]               -- text-embedding-3-small / equivalent
);
CREATE TABLE IF NOT EXISTS notes_vec_meta (
  note_id INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
  model TEXT NOT NULL,
  content_hash TEXT NOT NULL,         -- sha256(content_text); skip re-embed if unchanged
  embedded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- migration 13: deprecate telegram_recent_queries
--   one-shot copy last row per chat_id into ai_conversations + ai_messages,
--   then DROP TABLE telegram_recent_queries.
```

Why each delta:

- `ai_calls` is the FM-4 fix. Required by every eval, every cost report,
  every regression hunt downstream.
- `ai_conversations` + `ai_messages` is the FM-7 + FM-8 fix. Replaces the
  brittle `telegram_recent_queries` single-row design.
- `notes_vec` + `notes_vec_meta` enables FM-13 semantic search inside the
  same `.db` file. `content_hash` keeps re-embed cost zero on no-op saves.
- Dropping `telegram_recent_queries` removes a code path that exists only as
  conversation memory.

## 3.4 New user-visible capabilities

1. **Multi-action capture in one Telegram message.** "Ran 5km at 7am,
   paid $42 for groceries, and remind me to email Tom Friday at 10" stages
   3 draft actions in one preview (T-703 + agent loop).
2. **Voice-note capture.** Telegram voice memo → transcribed → parsed as
   text. Provider-conditional; off unless `AI_AUDIO_PROVIDER` is set.
3. **Receipt photo capture.** Telegram photo + optional caption → vision
   call extracts `amount`, `date`, `merchant` → staged as `log_expense`.
   Provider-conditional on adapter capability.
4. **Editing existing records.** "Change yesterday's lunch to dinner" or
   "that 30-minute workout was actually 45" triggers an `edit_*` tool with
   `find_recent_*` resolving the target row id; staged like a create.
5. **Multi-step agentic queries.** "Which week did I spend the most last
   month and what was the biggest category?" runs `query_data` twice with
   different periods, then synthesizes — single user turn, ≤4 tool calls.
6. **Semantic search over notes/journals.** "Find the journal where I wrote
   about the conversation with Alex about the new project" calls
   `search_notes_semantic` against `notes_vec`; the model gets the top-K
   matches and answers prose.
7. **Free-form date ranges in queries.** "What did I spend between Jan 15
   and Feb 5?" — the `query_data` tool accepts `start_date` and `end_date`
   ISO strings.
8. **Threaded follow-up across many turns.** "What did I spend last month?"
   → "Only food" → "And transport?" → "Show January". The agent sees the
   last 6 turns; no regex; data is re-queried each turn so context never
   drifts.
9. **Streaming reply on web `/api/ai/ask`.** Server-Sent Events; first byte
   in <500ms; full reply progressively rendered. iOS gets non-stream JSON
   on the same route via `Accept: application/json`.
10. **Self-hosted AI ops surface.** `/api/ai/calls?since=…` returns ai_calls
    rows; new ops-dashboard panel shows error rate, p95 latency, tokens/day,
    cost/day, prompt-cache hit rate. (Consumer is the ops-dashboard, which
    is out of scope to build here; the API endpoint is in scope.)

## 3.5 Provider posture

| Purpose | Default provider | Default model | Why |
|---------|------------------|---------------|-----|
| Parse (intent + tool call) | Anthropic | `claude-haiku-4-5` | Cheap, fast, strict tool use, prompt caching on the 1100-token system prefix is the biggest cost win. |
| Answer (workspace synthesis) | Anthropic | `claude-sonnet-4-6` | Best prose synthesis on ranked breakdowns; prompt caching on the answer-system prefix. |
| Embed (notes) | OpenAI-compatible | `text-embedding-3-small` (OpenAI) or `nomic-embed-text` (Ollama local) | 1536-d, cheap; works offline via Ollama. |
| Vision (receipts) | Whichever active adapter declares image capability | active model | Avoid a separate vision-only provider; degrade gracefully if disabled. |
| Audio (voice memos) | OpenAI Whisper API or local whisper.cpp via Ollama | `whisper-1` / `whisper.cpp` | Off by default. |

All defaults overridable per purpose via env:

```
AI_PARSE_PROVIDER=anthropic
AI_PARSE_MODEL=claude-haiku-4-5
AI_ANSWER_PROVIDER=anthropic
AI_ANSWER_MODEL=claude-sonnet-4-6
AI_EMBED_PROVIDER=openai
AI_EMBED_MODEL=text-embedding-3-small
AI_AUDIO_PROVIDER=openai        # blank disables voice memo handling
AI_VISION_ENABLED=true
AI_TIMEOUT_MS=20000             # T-701 baseline; per-purpose override allowed
AI_RETRY_MAX=3
```

Capability degradation rules:

- If the active answer adapter does not advertise `prompt_cache`
  (`openai-compatible`, `gemini`), the adapter writes the same system prompt
  without `cache_control`; cost is the un-cached baseline. No behavioral
  divergence.
- If the active adapter does not advertise `vision` or `audio`, Telegram
  non-text messages get the existing "text only" reply. Capability is read
  from a static table in `lib/ai/config.js`.
- If the embedding model is unset, semantic search is disabled; the model's
  `search_notes_semantic` tool returns `{ error: 'disabled' }` and the
  prompt instructs it to fall back to `query_data` with `module: 'notes'`.

## 3.6 Observability + evals

**Observability table fields** (see 3.3 `ai_calls`).

Observer rules:

- Every `chatComplete` call writes exactly one row. Errors write a row with
  `status_code = null` and `error_message` populated. Timeouts write
  `status_code = 0`, `error_message = 'timeout'`.
- The row is written *after* the call returns, in a `finally` block.
  Observer never blocks or throws.
- `cost_usd` computed from a const pricing table in `lib/ai/pricing.js`
  (per-provider, per-model, $/Mtok in and out, separate cache read/write
  rates). Missing model → `cost_usd = null`, log a warn.
- `request_id` generated by the agent runner and propagated through nested
  calls (parse → answer → format). One Telegram message produces 1–3 rows
  with the same request_id.

**Eval harness** — `backend/scripts/ai-eval.js`:

- Reads `backend/tests/fixtures/ai-prompts/<group>/*.jsonl`.
- Each line: `{ name, input: { text, history?, photo? }, expect: { tool, payload_match, max_tokens?, max_ms? } }`.
- Replays each through `runAgent` with `surface = 'eval'`, against the
  configured live provider.
- Diffs the resulting tool name + tool payload (deep-subset match) and
  records actual tokens/ms.
- Writes a JSON report to `backend/.ai-eval-report.json`: pass/fail per
  fixture + aggregate `{ accuracy, avg_tokens, avg_ms, total_cost_usd }`.
- Exits non-zero on any failure.

**Fixture layout** (`backend/tests/fixtures/ai-prompts/`):

```
capture/
  single-expense.jsonl
  multi-action.jsonl
  reminder-relative-date.jsonl
  voice-transcription-coalesced.jsonl
  receipt-photo.jsonl
query/
  finance-this-month.jsonl
  tasks-by-keyword.jsonl
  free-form-date-range.jsonl
follow-up/
  pronoun-resolution.jsonl
  topic-shift.jsonl
edit/
  edit-recent-workout.jsonl
  delete-reminder.jsonl
prompt-leak/
  baseline-no-leak.jsonl
```

When the prompt or model changes:

1. Run `node backend/scripts/ai-eval.js > before.json` against the *current*
   prompt/model (one-time).
2. Apply the change.
3. Run again → `after.json`.
4. Diff. Any new failures means the change regressed accuracy.

Self-hosted only. No external eval platform.

## 3.7 Migration path

Each milestone leaves a working system. Order is the same as Phase 4 task
numbering.

1. **MA0** — Observability and retry. Pure additive. No user-visible change.
   `ai_calls` populating on day 1 makes every following milestone measurable.
2. **MA1** — Cite T-704 rename; further split `fireworks.js` into
   `lib/ai/tools/` and `lib/ai/prompts/`. No behavior change, just module
   boundaries. Tests stay green.
3. **MA2** — TZ-aware query-executor + free-form date range + column
   projection. Cites T-302 for the TZ piece; this work adds an explicit `tz`
   argument and changes the tool schema (additive: `start_date`/`end_date`
   alongside `period`). Old period-based callers keep working.
4. **MA3** — `ai_conversations` + `ai_messages` tables + backfill from
   `telegram_recent_queries`. The conversation store is wired into both
   Telegram and web flows. Old table read by a fallback path for one
   release.
5. **MA4** — Agent runner with bounded multi-step loop + structured-output
   enforcement. Uses T-703's multi-tool-call parser. Old single-shot path
   removed inside the same milestone (tests cover both branches).
6. **MA5** — Anthropic prompt caching; date moved out of cached system
   prefix. Cost win visible in `ai_calls` cost_usd column.
7. **MA6** — Streaming `/api/ai/ask`. Replaces the dashboard `/ask` handler;
   web UI is out of scope but the new route is fully tested.
8. **MA7** — Vision (photo) + audio (voice) input on Telegram.
   Provider-conditional via capability map.
9. **MA8** — `sqlite-vec` notes embeddings + `search_notes_semantic` tool +
   embed-on-insert / re-embed-on-update hooks.
10. **MA9** — Edit / delete tools for finance, tasks, workouts, meals.
11. **MA10** — Eval harness + fixture set + `npm run ai:eval` script.
    `telegram_recent_queries` table dropped here once the backfill is
    confirmed.

Rollback at any milestone is `git revert` of that milestone's commits and
a migration that runs `DROP TABLE IF EXISTS` on the new tables. No
external state to clean up.

---

# PHASE 4 — IMPLEMENTATION PLAN

Tasks are numbered `T-A001` upward. Format mirrors `IMPLEMENTATION_PLAN.md`
so the same agent loop can execute both plans. Effort is in agent-hours,
rounded up.

## Milestone MA0 — Observability + retry (foundation)

Effort: **6h**. Depends on T-701 (fetchWithTimeout, remediation plan).

### T-A001 — Schema: `ai_calls` table (migration 10)

- **Goal:** `ai_calls` table exists and is indexed; idempotent migration.
- **Files:** `backend/lib/migrations.js`, `backend/schema.sql`,
  `backend/tests/migrations.test.js`.
- **Steps:**
  1. Append migration entry `{ id: 10, name: 'ai_calls' }` with the DDL
     from §3.3. Use `tableExists` / `createIndexIfMissing` helpers.
  2. Add the same DDL to `schema.sql` so a fresh DB gets it at bootstrap.
  3. Add a migrations test asserting the table exists after `runMigrations`
     and that re-running is a no-op (`user_version` already 10).
- **Verification:** `node -e "require('./backend/database'); console.log(db.prepare('PRAGMA table_info(ai_calls)').all().length)"` returns 16.
- **Rollback:** Remove the migration; `DROP TABLE ai_calls`.
- **Depends on:** none.

### T-A002 — `lib/ai/pricing.js`

- **Goal:** Const table of $/Mtok per (provider, model) with `priceCall(usage, model, provider)` helper.
- **Files:** `backend/lib/ai/pricing.js` (new), `backend/tests/ai-pricing.test.js` (new).
- **Steps:**
  1. Const table: 2026-05 list prices for Anthropic claude-haiku-4-5,
     claude-sonnet-4-6, claude-opus-4-7; OpenAI gpt-4o, gpt-4o-mini,
     text-embedding-3-small; Fireworks llama-v3p1-70b-instruct; Gemini
     gemini-2.5-flash, gemini-2.5-pro. Each entry: `{ in, out, cache_read,
     cache_write }` in USD per Mtok.
  2. `priceCall({prompt_tokens, completion_tokens, cache_read_tokens,
     cache_write_tokens}, model, provider) → number | null`.
  3. Tests: each model in the table priced, unknown model returns null.
- **Verification:** Tests pass; `grep -n "priceCall" backend/lib/ai/pricing.js` returns 1 export.
- **Rollback:** Delete file.
- **Depends on:** none.

### T-A003 — `lib/ai/observer.js`

- **Goal:** `record({ request_id, surface, call_purpose, provider, adapter, model, started_at, finished_at, response, error, retry_count })` writes one `ai_calls` row; never throws.
- **Files:** `backend/lib/ai/observer.js` (new), `backend/tests/ai-observer.test.js` (new).
- **Steps:**
  1. Build the helper to compute duration_ms, extract usage from the
     normalized response, call `priceCall`, INSERT.
  2. Wrap the INSERT in try/catch + `logger.warn` on failure — observer
     errors must not bubble up.
  3. Each provider adapter exports a `parseUsage(json) → { prompt_tokens,
     completion_tokens, cache_read_tokens, cache_write_tokens }`; observer
     calls it after a successful response.
  4. Tests: success path inserts a row; observer with broken DB swallows
     the error and logs.
- **Verification:** `npm test -- backend/tests/ai-observer.test.js` passes.
- **Rollback:** Delete observer, remove the hook from `client.js` in T-A005.
- **Depends on:** T-A001, T-A002.

### T-A004 — `lib/ai/retry.js`

- **Goal:** `withRetry(fn, { max = 3, baseMs = 200, retryOn = [408,429,500,502,503,504] }) → result` with jittered backoff.
- **Files:** `backend/lib/ai/retry.js` (new), `backend/tests/ai-retry.test.js` (new).
- **Steps:**
  1. Implement. Treat `AbortError` and `TypeError` (fetch errors) as
     retryable; treat any `err.upstreamStatus` in `retryOn` as retryable.
  2. Backoff: `baseMs * 2**attempt * (0.5 + Math.random())`.
  3. Surface `retry_count` on the final error / final success for observer.
  4. Tests: 1st-try success, 3rd-try success, exhaust retries → throw.
- **Verification:** Tests pass.
- **Rollback:** Delete file, remove import from client.
- **Depends on:** none.

### T-A005 — Wire observer + retry into `client.js`

- **Goal:** Every `chatComplete` call is observed and retried.
- **Files:** `backend/lib/ai/client.js`, `backend/tests/ai-adapters.test.js`.
- **Steps:**
  1. Accept `requestId`, `surface`, `callPurpose` in the `options` argument;
     default surface `'system'`, purpose `'unspecified'`.
  2. Wrap the existing fetch in `withRetry`; record start time, finish time,
     retry_count.
  3. After the call (success or failure) → `observer.record(...)`.
  4. Extract usage via adapter's `parseUsage`. Each adapter exports a stub
     in this task (real values land in T-A011); observer tolerates nulls.
  5. Tests: a fake fetch returning 502 once then 200 produces one
     `ai_calls` row with `retry_count = 1`.
- **Verification:** Existing ai-adapters tests still pass; new test asserts
  observer row written.
- **Rollback:** Revert.
- **Depends on:** T-A003, T-A004; T-701 (timeout) from remediation plan.

## Milestone MA1 — Module split (no behavior change)

Effort: **5h**. Depends on T-704.

### T-A101 — Extract tool registry

- **Goal:** Tool definitions move from `fireworks.js` (now `ai-workspace.js`) to `backend/lib/ai/tools/registry.js`.
- **Files:** `backend/lib/ai/tools/registry.js` (new), `backend/lib/ai/tools/capture.js`, `tools/finance.js`, `tools/tasks.js`, `tools/notes.js`, `tools/fitness.js`, `tools/meals.js`, `tools/query.js`, `tools/answer.js`, `backend/lib/integrations/ai-workspace.js`, `backend/tests/ai-workspace.test.js` (renamed from fireworks.test.js).
- **Steps:**
  1. Each tool file exports `{ schema, zodSchema, handler? }`. Handler is
     filled in for tools with side effects (left empty here for create_*
     which go through ingestion).
  2. `registry.js` exports `getToolDefinitions({ purpose })` returning the
     OpenAI-style array filtered by purpose ('parse', 'answer', 'query').
  3. `ai-workspace.js` imports from registry instead of inlining tools.
  4. Tests: every prior test in fireworks.test.js still passes; one new
     test asserts `getToolDefinitions({ purpose: 'parse' })` includes all 8
     tools but excludes `answer_query`.
- **Verification:** `grep -rn "type: 'function'" backend/lib/integrations/ai-workspace.js` returns 0.
- **Rollback:** Revert.
- **Depends on:** T-704.

### T-A102 — Extract prompts

- **Goal:** System prompts move to `backend/lib/ai/prompts/parse.js` and `backend/lib/ai/prompts/answer.js`. Date interpolation moves out of the cacheable prefix.
- **Files:** `backend/lib/ai/prompts/parse.js` (new), `backend/lib/ai/prompts/answer.js` (new), `backend/lib/integrations/ai-workspace.js`, `backend/tests/ai-workspace.test.js`.
- **Steps:**
  1. `parse.js` exports `{ systemPrefix, todaySuffix(today) }`.
     `systemPrefix` is a constant string with no date. `todaySuffix` returns
     `"Today is ${today}. Resolve relative dates against this."`.
  2. `answer.js` same shape.
  3. `ai-workspace.js` calls `chatComplete({ system: systemPrefix, messages: [{ role:'user', content: `${todaySuffix(today)}\n\n${userMessage}` }], ... })`.
  4. Tests assert the system prefix is a constant string (deterministic).
- **Verification:** `node -e "const p=require('./backend/lib/ai/prompts/parse'); console.log(p.systemPrefix.includes('Today'))"` prints `false`.
- **Rollback:** Revert.
- **Depends on:** T-A101.

## Milestone MA2 — Query executor sharpening

Effort: **6h**. Depends on T-302 (user TZ helper from remediation plan).

### T-A201 — `executeQuery` accepts explicit `tz` + `start_date`/`end_date`

- **Goal:** `query-executor.js` no longer reads host TZ; date range can be free-form.
- **Files:** `backend/lib/integrations/query-executor.js`, `backend/tests/query-executor.test.js`, `backend/lib/ai/tools/query.js`.
- **Steps:**
  1. `resolveDateRange(period, { tz, today })` — pass `today` in (TZ-resolved
     by caller) and derive `tomorrow`/`yesterday`/`this_week`/`this_month`
     from it. Remove `new Date()` use inside the function.
  2. `executeQuery({ module, period, start_date, end_date, filter, tz, today })`. When `start_date` and `end_date` are present, override `period`.
  3. `query.js` (the tool def) schema: add `start_date` (string,
     `YYYY-MM-DD`) and `end_date` to `queryPayloadSchema`. Period remains
     for the common cases.
  4. Callers: `dashboard.js` and `telegram-service.js` pass the resolved
     `today` from `nowInTimezone(getUserTimezone())` (T-301 helper).
  5. Tests: TZ-shifted "today" → empty in UTC but populated in user TZ;
     `start_date`/`end_date` overrides `period`.
- **Verification:** `grep -n "new Date()" backend/lib/integrations/query-executor.js` returns 0.
- **Rollback:** Revert.
- **Depends on:** T-302.

### T-A202 — Project narrow columns from `queryNotes` / `queryTasks`

- **Goal:** Drop full `content` blob from notes payload; trim `tasks.content` to 200 chars.
- **Files:** `backend/lib/integrations/query-executor.js`, `backend/tests/query-executor.test.js`.
- **Steps:**
  1. `queryNotes` SELECT: `id, title, kind, substr(content_text, 1, 240) AS content_preview, created_at`.
  2. `queryTasks` SELECT: `id, content, type, due_date, is_completed,
     completed_at, recurrence_rule`.
  3. New `queryNotes({ ..., include_content_full: true })` flag *only* for
     the semantic-search path in MA8.
  4. Tests: payload size on a 10×4KB-note dataset drops by ≥90%.
- **Verification:** Tests assert the absence of `content` and presence of `content_preview`.
- **Rollback:** Revert.
- **Depends on:** none.

## Milestone MA3 — Durable conversation thread

Effort: **8h**.

### T-A301 — Schema: `ai_conversations` + `ai_messages` (migration 11)

- **Goal:** Tables exist; indexes in place.
- **Files:** `backend/lib/migrations.js`, `backend/schema.sql`, `backend/tests/migrations.test.js`.
- **Steps:** Append migration 11 with §3.3 DDL. Add to `schema.sql`. Test idempotency.
- **Verification:** Tables present after fresh `runMigrations`.
- **Rollback:** DROP.
- **Depends on:** T-A001.

### T-A302 — `lib/ai/conversations.js` store

- **Goal:** CRUD over conversations + messages; thread loader caps by token budget.
- **Files:** `backend/lib/ai/conversations.js` (new), `backend/tests/ai-conversations.test.js` (new).
- **Steps:**
  1. `getOrCreateConversation({ surface, externalKey })`.
  2. `appendMessage(conversationId, { role, content, tool_calls_json,
     tool_name, tool_result_json, prompt_tokens, completion_tokens })`.
  3. `loadThread(conversationId, { tokenBudget = 4000, maxTurns = 12 })`:
     fetches messages newest-first, accumulates until budget hit, returns
     oldest-first.
  4. Tests: token-budget truncation; tool-call serialization round-trip.
- **Verification:** Tests pass.
- **Rollback:** Delete files.
- **Depends on:** T-A301.

### T-A303 — Backfill from `telegram_recent_queries`

- **Goal:** Existing recent-query rows imported as 2-turn conversations (user → assistant).
- **Files:** `backend/lib/migrations.js` (one-shot migration 13 deferred to MA10; the read-fallback ships here).
- **Steps:**
  1. In `lib/ai/conversations.js`, `loadThread` falls back to reading from
     `telegram_recent_queries` if the conversation row is empty AND the
     surface is 'telegram'. Mark the fallback for removal in MA10.
- **Verification:** Test that a conversation with no `ai_messages` rows
  still returns a 2-message thread from the legacy table.
- **Rollback:** Remove fallback.
- **Depends on:** T-A302.

### T-A304 — Wire conversation store into Telegram + web `/ask`

- **Goal:** Both surfaces persist every user message and assistant reply.
- **Files:** `backend/lib/integrations/telegram-service.js`, `backend/routes/dashboard.js`, tests.
- **Steps:**
  1. On every Telegram text update, `getOrCreateConversation('telegram', chat_id)`. Append user message before parse. Append assistant reply after.
  2. Same in `/ask`. Web `externalKey` = session id (or device id for iOS).
  3. Delete `getRecentQueryContext` / `rememberQueryContext` /
     `clearRecentQueryContext` calls; their bookkeeping is now in
     `appendMessage`.
  4. Delete `looksLikeFollowUpQuestion`. The thread is always loaded; the
     agent decides if it needs to re-query.
- **Verification:** `grep -n "looksLikeFollowUpQuestion\|rememberQueryContext" backend/lib/integrations/telegram-service.js` returns 0.
- **Rollback:** Revert.
- **Depends on:** T-A302, T-A303.

## Milestone MA4 — Agent loop + structured output

Effort: **10h**. Depends on T-703.

### T-A401 — `lib/ai/agent.js` bounded loop

- **Goal:** `runAgent({ surface, conversationId, input, options }) → { reply, ingestionId?, calls: [...] }` executes up to `max_steps = 4`.
- **Files:** `backend/lib/ai/agent.js` (new), `backend/tests/ai-agent.test.js` (new), `backend/lib/integrations/ai-workspace.js`.
- **Steps:**
  1. Load thread via `loadThread(conversationId)`.
  2. Build messages: thread + current user input.
  3. Loop:
     - call `chatComplete({ system: parse.systemPrefix, messages, tools:
       getToolDefinitions({ purpose: 'parse' }), toolChoice: 'auto',
       callPurpose: 'parse', requestId })`.
     - dispatch tool calls in order:
       - terminal tools (`answer_query`) end the loop with `reply`.
       - data tools (`query_data`, `search_notes_semantic`) call into
         `query-executor`, append tool result to messages, continue loop.
       - mutation tools (`create_*`, `log_*`, `set_budget`, `edit_*`,
         `delete_*`) stage into `message_ingestions` and end the loop with
         a preview action.
     - if no tool call: terminal, reply = `content`.
  4. Bound `max_steps = 4`; bail out with a fallback reply if exhausted.
  5. Tests: single-tool answer; two-step `query_data` then `answer_query`;
     multi-mutation aggregation into one ingestion; loop bound exceeded
     produces fallback.
- **Verification:** Tests pass; `grep -n "max_steps" backend/lib/ai/agent.js` returns 1.
- **Rollback:** Revert; restore old `handleTelegramMessage` orchestration.
- **Depends on:** T-703, T-A102, T-A201, T-A304.

### T-A402 — Strict tool use on the parse path

- **Goal:** Capture turns never silently fall through to text content.
- **Files:** `backend/lib/ai/agent.js`, adapters.
- **Steps:**
  1. Add `disable_parallel_tool_use: false` to Anthropic adapter (we *want*
     parallel calls for multi-action).
  2. Add `response_format: { type: 'json_schema', strict: true, ... }` /
     `tool_choice: { type:'function', name:'…' }` paths to OpenAI adapter
     for cases where the prompt requires a specific tool (e.g. answer
     synthesis must use `answer_query`).
  3. In the agent, when the parse turn returns text-only content AND the
     prior turn was a clear capture intent (heuristic: thread last user
     turn looks like a statement, not a question), retry once with
     `toolChoice: 'required'`. Otherwise accept as small-talk.
- **Verification:** Test: a parse turn that mocks a text-only response
  triggers exactly one retry with `toolChoice: 'required'`.
- **Rollback:** Revert.
- **Depends on:** T-A401.

### T-A403 — Replace `handleTelegramMessage` orchestration with `runAgent`

- **Goal:** Telegram and web paths share one entrypoint.
- **Files:** `backend/lib/integrations/telegram-service.js`,
  `backend/routes/dashboard.js`, tests.
- **Steps:**
  1. `handleTelegramMessage` becomes: auth → normalize → `runAgent(...)` →
     send reply / send preview.
  2. `/ask` in dashboard.js becomes: validate → `runAgent(...)` → reply.
  3. Existing telegram-service tests refactored to mock `runAgent` instead
     of `parseMessage`.
- **Verification:** All `telegram-service.test.js` tests pass; the file
  drops below 350 lines.
- **Rollback:** Revert.
- **Depends on:** T-A401.

## Milestone MA5 — Anthropic prompt caching

Effort: **3h**.

### T-A501 — `cache_control` on system block

- **Goal:** Anthropic system prompt is cached.
- **Files:** `backend/lib/ai/providers/anthropic.js`, tests.
- **Steps:**
  1. When `system` is present, send it as `[{ type: 'text', text: system,
     cache_control: { type: 'ephemeral' } }]` (the array form Anthropic
     accepts).
  2. Add `anthropic-beta: prompt-caching-2024-07-31` header if needed;
     confirm on the active model line.
  3. Adapter `parseUsage` reads `usage.cache_read_input_tokens` /
     `usage.cache_creation_input_tokens` and surfaces them.
  4. Test: fake response with cache fields populates `cache_read_tokens` in
     observer row.
- **Verification:** Adapter test asserts the system block is an array with `cache_control`.
- **Rollback:** Revert.
- **Depends on:** T-A102, T-A005.

## Milestone MA6 — Streaming `/api/ai/ask`

Effort: **6h**.

### T-A601 — New route `backend/routes/ai.js` with SSE branch

- **Goal:** `/api/ai/ask` streams when `Accept: text/event-stream`, JSON otherwise. Dashboard `/ask` is deprecated (redirects).
- **Files:** `backend/routes/ai.js` (new), `backend/server.js` (mount), `backend/routes/dashboard.js` (deprecate route — keep a 308 redirect for one release), `backend/tests/routes.test.js`.
- **Steps:**
  1. Route handler validates payload, calls `runAgent` with a
     streaming-capable `chatComplete` (see T-A602).
  2. On SSE: emit `event: token` for each chunk, `event: tool_call` for each
     dispatched tool, `event: done` at the end.
  3. JSON response wraps `runAgent` output.
  4. Tests: SSE branch emits expected events; JSON branch matches old shape.
- **Verification:** `curl -N -H "Accept: text/event-stream" http://.../api/ai/ask -d '…'` streams tokens.
- **Rollback:** Revert; restore `/api/dashboard/ask`.
- **Depends on:** T-A401, T-A602.

### T-A602 — Streaming branch in `chatComplete`

- **Goal:** `chatComplete({ ..., stream: true })` returns an async iterator
  of `{ delta, tool_call, done }`.
- **Files:** `backend/lib/ai/client.js`, `backend/lib/ai/providers/*.js`,
  `backend/tests/ai-adapters.test.js`.
- **Steps:**
  1. Each adapter exports `parseStream(response)` returning an async
     iterator of normalized events.
  2. `client.js` detects `stream: true` and returns the iterator instead of
     awaiting the final JSON.
  3. Observer still records one row (totals computed at stream end).
  4. Tests: mock SSE provider returns chunked deltas; iterator yields each.
- **Verification:** Tests pass.
- **Rollback:** Revert.
- **Depends on:** T-A005.

## Milestone MA7 — Vision + voice on Telegram

Effort: **8h**.

### T-A701 — `getTelegramFile` + `downloadTelegramFile`

- **Goal:** Helpers download `voice`/`photo` payloads to a temp buffer.
- **Files:** `backend/lib/integrations/telegram-api.js`, tests.
- **Steps:**
  1. `getTelegramFile(fileId)` calls `getFile`. `downloadTelegramFile({ file_path })` returns a `Buffer`.
  2. Use `fetchWithTimeout` (T-701).
- **Verification:** Mock-fetch test downloads a sample buffer.
- **Rollback:** Revert.
- **Depends on:** T-701.

### T-A702 — Input normalizer with vision/audio

- **Goal:** `lib/integrations/input-normalizer.js` turns a Telegram message
  into `{ text, attachments: [{ type: 'image'|'audio', mime, data }] }`.
- **Files:** new module + tests.
- **Steps:**
  1. Text-only messages: pass through.
  2. Voice messages: download → call `transcribe(buffer, { mime: 'audio/ogg' })` (new
     provider call, `AI_AUDIO_PROVIDER`), produce `{ text }` for downstream.
  3. Photo messages: download highest-resolution variant → return as
     `{ text: caption || '', attachments: [{ type: 'image', mime: 'image/jpeg', data }] }`.
- **Verification:** Tests for each branch with mocked adapters.
- **Rollback:** Revert; telegram-service falls back to "Text only".
- **Depends on:** T-A701, T-A005.

### T-A703 — Capability-gated vision in `chatComplete`

- **Goal:** `chatComplete({ ..., attachments: [...] })` injects image blocks
  into the user message when adapter capability allows.
- **Files:** all three provider adapters, `client.js`, tests.
- **Steps:**
  1. Each adapter exports `CAPABILITIES = { vision: bool, audio: bool, prompt_cache: bool, streaming: bool }`.
  2. `buildRequestBody` accepts attachments; OpenAI uses
     `{ type:'image_url', image_url:{ url:'data:…;base64,…' } }`,
     Anthropic uses `{ type:'image', source:{ type:'base64', media_type, data } }`,
     Gemini uses `inline_data`.
  3. If active adapter has `vision: false`, agent ignores the attachment
     and inserts "[image attachment dropped — vision disabled]" in the
     user message; replies stay coherent.
- **Verification:** Adapter tests construct correct body shapes per provider.
- **Rollback:** Revert.
- **Depends on:** T-A702.

### T-A704 — Telegram wiring + system-prompt update

- **Goal:** Photo + voice messages flow through `runAgent`.
- **Files:** `backend/lib/integrations/telegram-service.js`, `backend/lib/ai/prompts/parse.js`, tests.
- **Steps:**
  1. Replace `replyTextOnly` with: dispatch to normalizer, then `runAgent`.
  2. Update parse prompt to include receipt-photo and voice-transcript
     handling guidance (one paragraph).
  3. Tests: fake Telegram update with photo → `runAgent` invoked with
     image attachment; voice → transcript inserted into text.
- **Verification:** Tests pass.
- **Rollback:** Revert.
- **Depends on:** T-A702, T-A703, T-A403.

## Milestone MA8 — Semantic notes search

Effort: **8h**.

### T-A801 — `sqlite-vec` extension loader

- **Goal:** Backend optionally loads the `sqlite-vec` extension at boot. No-op if the module is absent.
- **Files:** `backend/database.js`, `backend/package.json`, tests.
- **Steps:**
  1. Add `sqlite-vec` as a dependency.
  2. After opening the DB: `try { db.loadExtension(require('sqlite-vec').getLoadablePath()) } catch (e) { logger.warn(...); SEMANTIC_DISABLED = true; }`.
  3. Export `isSemanticEnabled()`.
- **Verification:** `node -e "require('./backend/database'); console.log(isSemanticEnabled())"` returns true on a sane install.
- **Rollback:** Remove the loader; semantic features become no-ops.
- **Depends on:** none.

### T-A802 — Schema: `notes_vec` + `notes_vec_meta` (migration 12)

- **Goal:** Tables present; backed by sqlite-vec when enabled.
- **Files:** `backend/lib/migrations.js`, `backend/schema.sql`, tests.
- **Steps:** Append migration 12. Idempotent. Skip if `isSemanticEnabled()` returns false (`notes_vec_meta` always created; the virtual table only when extension is loaded).
- **Verification:** Migrations test passes.
- **Rollback:** DROP.
- **Depends on:** T-A801.

### T-A803 — Embed-on-insert / update hooks

- **Goal:** Every notes INSERT/UPDATE triggers an async embed of `content_text` and writes to `notes_vec` + `notes_vec_meta`. Skip when hash matches.
- **Files:** `backend/lib/notes-search.js` (extend) or new `backend/lib/ai/embed.js`, `backend/routes/notes.js`, `backend/lib/integrations/message-ingestions.js`, tests.
- **Steps:**
  1. `embedNote(noteId, contentText)` — compute sha256, look up
     `notes_vec_meta.content_hash`, skip if equal.
  2. Call `chatComplete({ purpose: 'embed', ... })` via the openai-compatible
     adapter extended to support embeddings (new endpoint
     `/embeddings`). Observer records the call.
  3. UPSERT `notes_vec`. UPSERT `notes_vec_meta`.
  4. Hook: notes POST + PATCH + ingestion `note`/`journal` apply.
  5. Tests: mocked embed call; idempotent re-embed; hash-skip.
- **Verification:** Notes test creates 3 notes → 3 vec rows.
- **Rollback:** Revert; vec rows orphaned, harmless.
- **Depends on:** T-A802.

### T-A804 — `search_notes_semantic` tool

- **Goal:** New tool with handler `executeNotesSemantic({ query, top_k = 5 })` returns nearest notes.
- **Files:** `backend/lib/ai/tools/notes.js`, `backend/lib/integrations/query-executor.js`, tests.
- **Steps:**
  1. Tool schema: `{ query: string, top_k?: integer }`.
  2. Handler: embed query → `SELECT note_id, distance FROM notes_vec WHERE embedding MATCH ? AND k = ? ORDER BY distance` → join `notes` table → project narrow columns.
  3. Register in `purpose: 'parse'` tool set.
  4. If `!isSemanticEnabled()`, handler returns `{ error: 'semantic_disabled' }`; system prompt instructs the model to fall back to `query_data`.
  5. Tests: stub embedding → vec returns ordered ids → handler returns rows.
- **Verification:** Test passes.
- **Rollback:** Revert.
- **Depends on:** T-A803.

## Milestone MA9 — Edit + delete tools

Effort: **6h**.

### T-A901 — `edit_*` and `delete_*` tools

- **Goal:** Six new tools: `edit_finance_transaction`, `edit_task`, `edit_workout`, `delete_task`, `delete_finance_transaction`, `delete_meal`.
- **Files:** `backend/lib/ai/tools/edits.js` (new), `backend/lib/integrations/message-ingestions.js`, `backend/validators/inbox.js`, tests.
- **Steps:**
  1. Each tool's schema includes a `match` object: `{ recent_within_days?: integer, content_contains?: string, date?: string }`. Handler in agent resolves to a row id via `find_recent_*` helpers in query-executor (T-A902).
  2. Stage as new action kinds `edit_*` / `delete_*` in `draft_actions_json`.
  3. `applyIngestionTransaction` adds branches for each kind: UPDATE
     specified fields; soft-delete via `deleted_at = datetime('now')`.
  4. `validateDraftActions` zod schemas for each.
  5. Tests: edit changes target row only; delete sets `deleted_at` only.
- **Verification:** New tests pass; existing ingestion tests unaffected.
- **Rollback:** Revert.
- **Depends on:** T-A201.

### T-A902 — `find_recent_*` helpers in query-executor

- **Goal:** `findRecentTransaction({ contains, withinDays })`, same for tasks, workouts, meals.
- **Files:** `backend/lib/integrations/query-executor.js`, tests.
- **Steps:**
  1. Each helper queries the most-recent matching row, returns `{ id, summary }` or `null`.
  2. Used by edit-tool handlers in the agent.
- **Verification:** Tests pass.
- **Rollback:** Revert.
- **Depends on:** T-A201.

### T-A903 — Category synonym match for `log_expense`

- **Goal:** `findOrCreateCategory` no longer creates duplicates for
  case/synonym variants. Lookup checks recent (≤30d) categories with
  case-insensitive substring + a small constant synonym list ("Food" =
  "Groceries", "Transit" = "Transport").
- **Files:** `backend/lib/integrations/message-ingestions.js`, tests.
- **Steps:**
  1. Maintain a `CATEGORY_SYNONYMS` const map. Expand it conservatively.
  2. If no exact match, search recent categories with name LIKE %hint%; if
     one hit, reuse. If zero hits, fall back to current create-new behavior.
  3. Tests: "Food" + "Groceries" sequence yields 1 category, not 2.
- **Verification:** Test passes.
- **Rollback:** Revert.
- **Depends on:** none.

## Milestone MA10 — Eval harness + cleanup

Effort: **6h**.

### T-A1001 — Fixture set

- **Goal:** Initial fixture corpus per §3.6 layout. ≥15 fixtures spanning capture, query, follow-up, edit, prompt-leak.
- **Files:** `backend/tests/fixtures/ai-prompts/**/*.jsonl`.
- **Steps:** Hand-author fixtures from real Telegram message patterns; each documents tool + payload_match.
- **Verification:** `find backend/tests/fixtures/ai-prompts -name '*.jsonl' | wc -l ≥ 15`.
- **Rollback:** Delete.
- **Depends on:** T-A101.

### T-A1002 — `scripts/ai-eval.js` runner

- **Goal:** `npm run ai:eval` runs each fixture through `runAgent` (surface = 'eval'), writes report.
- **Files:** `backend/scripts/ai-eval.js` (new), `backend/package.json` (add script), `backend/tests/ai-eval.test.js` (smoke).
- **Steps:** Per §3.6. Sequential, no DB writes (`surface = 'eval'` is a flag the ingestion layer respects → records as `eval` rows in `ai_calls` but never INSERTs into domain tables).
- **Verification:** `npm run ai:eval -- --dry` runs and exits 0 against mocked provider; with real keys, exits 0 on baseline fixtures.
- **Rollback:** Delete.
- **Depends on:** T-A1001.

### T-A1003 — `/api/ai/calls` read endpoint

- **Goal:** Auth-gated endpoint exposes recent `ai_calls` rows with filters.
- **Files:** `backend/routes/ai.js`, `backend/validators/ai.js`, tests.
- **Steps:** Query params `since`, `until`, `purpose`, `provider`, `limit ≤ 500`. Default sort newest-first.
- **Verification:** Test asserts shape + filter behavior.
- **Rollback:** Revert.
- **Depends on:** T-A005.

### T-A1004 — Drop `telegram_recent_queries` (migration 13)

- **Goal:** Legacy table gone, fallback in `loadThread` removed.
- **Files:** `backend/lib/migrations.js`, `backend/schema.sql`, `backend/lib/ai/conversations.js`, tests.
- **Steps:** Migration 13 copies any rows whose chat_id has no
  `ai_conversation` row, then `DROP TABLE`. Remove fallback.
- **Verification:** `grep -n "telegram_recent_queries" backend/` returns 0.
- **Rollback:** Recreate table (data lost).
- **Depends on:** T-A302, T-A304. Run only after MA3 has been live one release.

## Effort summary

| Milestone | Hours |
|-----------|-------|
| MA0 — observability + retry | 6 |
| MA1 — module split | 5 |
| MA2 — query executor | 6 |
| MA3 — conversation thread | 8 |
| MA4 — agent loop + strict tool use | 10 |
| MA5 — prompt caching | 3 |
| MA6 — streaming | 6 |
| MA7 — vision + voice | 8 |
| MA8 — semantic search | 8 |
| MA9 — edit/delete | 6 |
| MA10 — eval + cleanup | 6 |
| **Total** | **72** |

## Traceability matrix

| Task | Closes failure mode(s) / enables capability |
|------|---------------------------------------------|
| T-A001 | FM-4 (table) |
| T-A002 | FM-4 (cost field) |
| T-A003 | FM-4 (observer) |
| T-A004 | FM-3 (retry) |
| T-A005 | FM-3, FM-4 (wiring) |
| T-A101 | FM-21 module size; precondition for MA4 |
| T-A102 | FM-5 (decouple date from system prefix) |
| T-A201 | FM-6, FM-18 (TZ + free-form dates) |
| T-A202 | FM-10 (column projection) |
| T-A301 | FM-7, FM-8 (schema) |
| T-A302 | FM-7, FM-8 (store API) |
| T-A303 | FM-8 (backfill safety) |
| T-A304 | FM-7, FM-8 (wire surfaces); deletes FM-7 regex |
| T-A401 | FM-2 (multi-tool), FM-11 (no silent text), new capability 5, 8 |
| T-A402 | FM-11 (strict tool use) |
| T-A403 | code-org; consolidates surfaces |
| T-A501 | FM-5 cost win (prompt cache) |
| T-A601 | new capability 9 (streaming) |
| T-A602 | streaming infra |
| T-A701 | new capability 2, 3 (file download) |
| T-A702 | FM-12, capabilities 2, 3 |
| T-A703 | FM-12 (vision in chatComplete) |
| T-A704 | FM-12 (wire Telegram) |
| T-A801 | precondition for FM-13 |
| T-A802 | FM-13 schema |
| T-A803 | FM-13 embeddings |
| T-A804 | FM-13, capability 6 |
| T-A901 | FM-14, capability 4 |
| T-A902 | FM-14 helpers |
| T-A903 | FM-15 (category dedupe) |
| T-A1001 | FM-16 (eval coverage) |
| T-A1002 | FM-16 (runner) |
| T-A1003 | FM-4 (visibility), capability 10 |
| T-A1004 | cleanup of FM-7/8 legacy |

## Overhaul success criteria

Each is grep-able or runnable.

- [ ] `node -e "require('./backend/database'); db.prepare('SELECT count(*) FROM ai_calls').get()"` returns ≥1 after one Telegram + one `/ask` round-trip.
- [ ] `grep -n "telegram_recent_queries" backend/lib backend/routes` returns 0 after MA10.
- [ ] `grep -n "looksLikeFollowUpQuestion" backend/` returns 0.
- [ ] A Telegram message "ran 30 min, paid 12 for lunch, remind me to call Tom at 5pm" produces an ingestion with `JSON_ARRAY_LENGTH(draft_actions_json) = 3`.
- [ ] `curl -N -H "Accept: text/event-stream" -H "Cookie: ..." http://localhost:3010/api/ai/ask -d '{"question":"what did I spend last week"}'` emits at least one `event: token` line.
- [ ] `SELECT model, AVG(cache_read_tokens) FROM ai_calls WHERE provider='anthropic' AND call_purpose='parse' AND created_at > date('now','-7 days')` reports `cache_read_tokens > 0` on ≥80% of rows.
- [ ] `npm run ai:eval` exits 0 against the committed fixture set with at least 15 fixtures.
- [ ] `wc -l backend/lib/integrations/ai-workspace.js` reports ≤200 lines (was 640).
- [ ] `wc -l backend/lib/integrations/telegram-service.js` reports ≤350 lines (was 572).
- [ ] `grep -rn "new Date()" backend/lib/integrations/query-executor.js` returns 0.
- [ ] `backend/tests/` — `npm test` reports ≥220 passing tests (was 169 pre-remediation, ≥195 post-remediation).
- [ ] `SELECT count(*) FROM ai_messages WHERE role='tool'` is > 0 after one multi-step query, proving the agent loop persisted intermediate tool results.
- [ ] `SELECT count(*) FROM notes_vec` equals `SELECT count(*) FROM notes WHERE deleted_at IS NULL` after MA8 backfill.

## Out of scope (considered and rejected)

| Item | Reason |
|------|--------|
| LangChain / LlamaIndex / Vercel AI SDK / Mastra | Custom adapter surface is ~250 lines; framework surface area is larger than the code it replaces and reintroduces vendor lock-in. |
| External vector DB (Pinecone, Weaviate, Qdrant) | `sqlite-vec` keeps vectors in the same `.db` file. New process violates constraints. |
| External eval / observability (LangSmith, Helicone, Honeycomb cloud) | Private workspace; violates "no third-party telemetry". |
| Multi-user / RBAC / org features | Single-user system. |
| Provider-side fine-tuning | Out of single-user scale; cost > benefit. |
| Migration off SQLite, Express, Node | Both reviews settled this; rewrites are not fixes. |
| OpenAPI spec / generated clients | Already declined in `IMPLEMENTATION_PLAN.md` §7. |
| Allowlist replacement for `looksLikePromptLeak` | Already declined (I-31). Denylist stays as defense-in-depth. |
| Token-budget guard on AI context (I-32) | Already declined. This plan addresses the underlying cause (over-large query payloads) via column projection in T-A202, not via a generic guard. |
| Replace heuristic follow-up detection (I-33) | Closed differently: this plan deletes the heuristic and lets the model see the full thread (T-A304). |
| Full ReAct / arbitrary tool composition | Bounded `max_steps = 4` loop is enough for this workspace; arbitrary loops add cost and break the staged-actions confirmation guarantee. |
| Cross-user answer cache | No other users. |
| Content-safety output classifier | Single user is the only reader; no value. |
| Auth / CSRF redesign on `/api/ai/*` | Inherits existing `/api/*` auth via T-601..T-603 in the remediation plan; nothing AI-specific required. |
| Web/iOS UI changes for streaming `/ask` | Out of scope per briefing; route surface is in scope, consumer rebuild is not. |

AI OVERHAUL PLAN COMPLETE.
Failure modes documented: 16
New capabilities proposed: 10
Tasks: 28 across 11 milestones
Estimated effort: 72 agent-hours
