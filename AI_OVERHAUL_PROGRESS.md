# YeneDesk AI Overhaul — Progress

## Status legend
TODO       — not started
WIP        — in progress (only one at a time)
DONE       — committed, tests pass, verification passes
DEFERRED   — explicitly declined with reason
BLOCKED    — see BLOCKED-T-Axxx.md

## Milestones

### MA0 — Observability + retry
- [ ] T-A001  TODO  Schema: ai_calls table
- [ ] T-A002  TODO  lib/ai/pricing.js
- [ ] T-A003  TODO  lib/ai/observer.js
- [ ] T-A004  TODO  lib/ai/retry.js
- [ ] T-A005  TODO  Wire observer + retry into client.js

### MA1 — Module split
- [ ] T-A101  TODO  Extract tool registry
- [ ] T-A102  TODO  Extract prompts

### MA2 — Query executor sharpening
- [ ] T-A201  TODO  executeQuery accepts explicit tz + start_date/end_date
- [ ] T-A202  TODO  Project narrow columns from queryNotes/queryTasks

### MA3 — Durable conversation thread
- [ ] T-A301  TODO  Schema: ai_conversations + ai_messages
- [ ] T-A302  TODO  lib/ai/conversations.js store
- [ ] T-A303  TODO  Backfill from telegram_recent_queries
- [ ] T-A304  TODO  Wire conversation store into Telegram + web ask

### MA4 — Agent loop + structured output
- [ ] T-A401  TODO  lib/ai/agent.js bounded loop
- [ ] T-A402  TODO  Strict tool use on the parse path
- [ ] T-A403  TODO  Replace handleTelegramMessage orchestration with runAgent

### MA5 — Anthropic prompt caching
- [ ] T-A501  TODO  cache_control on system block

### MA6 — Streaming /api/ai/ask
- [ ] T-A601  TODO  New route backend/routes/ai.js with SSE branch
- [ ] T-A602  TODO  Streaming branch in chatComplete

### MA7 — Vision + voice on Telegram
- [ ] T-A701  TODO  getTelegramFile + downloadTelegramFile
- [ ] T-A702  TODO  Input normalizer with vision/audio
- [ ] T-A703  TODO  Capability-gated vision in chatComplete
- [ ] T-A704  TODO  Telegram wiring + system-prompt update

### MA8 — Semantic notes search
- [ ] T-A801  TODO  sqlite-vec extension loader
- [ ] T-A802  TODO  Schema: notes_vec + notes_vec_meta
- [ ] T-A803  TODO  Embed-on-insert / update hooks
- [ ] T-A804  TODO  search_notes_semantic tool

### MA9 — Edit + delete tools
- [ ] T-A901  TODO  edit_* and delete_* tools
- [ ] T-A902  TODO  find_recent_* helpers in query-executor
- [ ] T-A903  TODO  Category synonym match for log_expense

### MA10 — Eval harness + cleanup
- [ ] T-A1001  TODO  Fixture set
- [ ] T-A1002  TODO  scripts/ai-eval.js runner
- [ ] T-A1003  TODO  /api/ai/calls read endpoint
- [ ] T-A1004  TODO  Drop telegram_recent_queries
