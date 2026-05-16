# YeneDesk AI Overhaul — Progress

## Status legend
TODO       — not started
WIP        — in progress (only one at a time)
DONE       — committed, tests pass, verification passes
DEFERRED   — explicitly declined with reason
BLOCKED    — see BLOCKED-T-Axxx.md

## Milestones

### MA0 — Observability + retry
- [x] T-A001  DONE  Schema: ai_calls table  (d2d85bb)
- [x] T-A002  DONE  lib/ai/pricing.js  (85d9d55)
- [x] T-A003  DONE  lib/ai/observer.js  (e71087f)
- [x] T-A004  DONE  lib/ai/retry.js  (a3fa825)
- [x] T-A005  DONE  Wire observer + retry into client.js  (88aef4f)

### MA1 — Module split
- [x] T-A101  DONE  Extract tool registry  (142df62)
- [x] T-A102  DONE  Extract prompts  (522ceff)

### MA2 — Query executor sharpening
- [x] T-A201  DONE  executeQuery accepts explicit tz + start_date/end_date  (0c8dc5c)
- [x] T-A202  DONE  Project narrow columns from queryNotes/queryTasks  (1d317e9)

### MA3 — Durable conversation thread
- [x] T-A301  DONE  Schema: ai_conversations + ai_messages  (64aa6ea)
- [x] T-A302  DONE  lib/ai/conversations.js store  (a8bf809)
- [x] T-A303  DONE  Backfill from telegram_recent_queries  (d4f7087)
- [x] T-A304  DONE  Wire conversation store into Telegram + web ask  (f7b4656)

### MA4 — Agent loop + structured output
- [x] T-A401  DONE  lib/ai/agent.js bounded loop  (1facd32)
- [x] T-A402  DONE  Strict tool use on the parse path  (6090a5b)
- [x] T-A403  DONE  Replace handleTelegramMessage orchestration with runAgent  (a1d2f2e)

### MA5 — Anthropic prompt caching
- [x] T-A501  DONE  cache_control on system block  (67a1805)

### MA6 — Streaming /api/ai/ask
- [x] T-A601  DONE  New route backend/routes/ai.js with SSE branch  (ae6aa00)
- [x] T-A602  DONE  Streaming branch in chatComplete  (551c3ff)

### MA7 — Vision + voice on Telegram
- [x] T-A701  DONE  getTelegramFile + downloadTelegramFile  (b47606d)
- [x] T-A702  DONE  Input normalizer with vision/audio  (31629cd)
- [x] T-A703  DONE  Capability-gated vision in chatComplete  (4b41ecb)
- [x] T-A704  DONE  Telegram wiring + system-prompt update  (ed77933)

### MA8 — Semantic notes search
- [x] T-A801  DONE  sqlite-vec extension loader  (84e6531)
- [x] T-A802  DONE  Schema: notes_vec + notes_vec_meta  (01830d7)
- [x] T-A803  DONE  Embed-on-insert / update hooks  (d132f00)
- [x] T-A804  DONE  search_notes_semantic tool  (281426d)

### MA9 — Edit + delete tools
- [x] T-A901  DONE  edit_* and delete_* tools  (e1cf30b)
- [x] T-A902  DONE  find_recent_* helpers in query-executor  (957029c)
- [x] T-A903  DONE  Category synonym match for log_expense  (9a4a16d)

### MA10 — Eval harness + cleanup
- [x] T-A1001  DONE  Fixture set  (e2cf800)
- [x] T-A1002  DONE  scripts/ai-eval.js runner  (a2faa9b)
- [x] T-A1003  DONE  /api/ai/calls read endpoint  (e9bf183)
- [x] T-A1004  DONE  Drop telegram_recent_queries  (1d0dea5)
