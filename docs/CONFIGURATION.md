# YeneDesk — Configuration Guide

How to configure the backend and what (very little) lives in the iOS app.

---

## TL;DR

- **All secrets and operational config live on the backend, in environment
  variables.** The iOS app holds nothing sensitive. To change something,
  edit the server's `.env` file (or process env), restart the backend,
  and the iOS app picks it up on the next request.
- **The iOS Settings screen is read-only for everything that matters.**
  The user can pick their weather city and clear the offline cache.
  Everything else (provider, model, API keys, Telegram tokens, server URL)
  is shown for diagnosis only.
- **AI provider is pluggable.** Set `AI_PROVIDER` to one of the supported
  providers and the code does the rest.

---

## 1. AI provider (Fireworks / OpenAI / Anthropic / Gemini / …)

### How the abstraction is shaped

```
lib/ai/
  config.js               ← provider/model/key resolution
  client.js               ← chatComplete({system, messages, tools, …})
  providers/
    openai-compatible.js  ← OpenAI, Fireworks, Together, Groq, OpenRouter,
                            DeepSeek, Ollama (OpenAI mode), and any custom
                            OpenAI-compatible proxy (one adapter, many providers)
    anthropic.js          ← Claude (Messages API)
    gemini.js             ← Google Gemini (Generative Language API)
```

Every adapter exports the same five-function shape:

```js
{ ADAPTER_ID, endpointPath, buildHeaders, buildRequestBody, parseResponse }
```

`lib/ai/client.js` exposes one function:

```js
const { chatComplete } = require('./lib/ai/client');

const message = await chatComplete({
  system: '...',                                            // optional
  messages: [{ role: 'user', content: '...' }],
  tools: [/* OpenAI-style tool defs (canonical) */],
  toolChoice: 'auto' | 'required' | { type:'function', function:{name} },
  temperature: 0.1,
  maxTokens: 700,
});
// → { content: string|null, toolCalls: [{ name, arguments(JSON-string) }] }
```

Tool definitions stay in OpenAI shape everywhere. The Anthropic and Gemini
adapters convert at the boundary — you never write provider-specific tool defs
in app code.

`lib/integrations/fireworks.js` is now just a thin wrapper that calls
`chatComplete` with the project's prompts and tools. The legacy function
names (`parseMessageWithFireworks`, `answerWorkspaceQueryWithFireworks`)
are kept as aliases so existing imports keep working.

### Configuration precedence (highest first)

1. Provider-specific env var (e.g. `FIREWORKS_API_KEY`, `OPENAI_API_KEY`)
2. Generic `AI_API_KEY` (fallback)
3. `app_settings` table (mutable at runtime, non-secrets only)
4. Adapter defaults

Secrets only ever come from env. They're never written to the DB and never
returned by any HTTP endpoint.

### Switching provider

Edit your `.env`:

```bash
# Pick one of: openai, fireworks, together, groq, openrouter, deepseek,
# ollama, anthropic, gemini, custom
AI_PROVIDER=openai
OPENAI_API_KEY=sk-...
# Optional model override; otherwise the adapter default is used
AI_MODEL=gpt-4o-mini
```

Then restart the backend. That's it. No iOS rebuild needed — the iOS app
pulls the active provider/model name from `GET /api/integrations/status` on
launch and shows it in Settings → AI.

### Switching to Anthropic

```bash
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
AI_MODEL=claude-sonnet-4-5      # optional, this is the default
```

### Switching to Gemini

```bash
AI_PROVIDER=gemini
GEMINI_API_KEY=...
AI_MODEL=gemini-2.5-flash       # optional, this is the default
```

### Self-hosted / custom OpenAI-compatible endpoint

```bash
AI_PROVIDER=custom
AI_BASE_URL=http://my-llm-proxy.local:8080/v1
AI_API_KEY=anything-or-empty
AI_MODEL=my-model
```

### Adding a new provider

If the provider speaks OpenAI's `/chat/completions` shape, just add it to
`SUPPORTED_PROVIDERS` and `PROVIDER_DEFAULTS` in `lib/ai/config.js` —
no new adapter file needed.

If it has its own request/response shape, drop a new file in
`lib/ai/providers/`, register it in `lib/ai/client.js#ADAPTERS` and in
`ADAPTER_BY_PROVIDER` in `lib/ai/config.js`. There are unit tests
(`tests/ai-adapters.test.js`) that exercise every adapter — copy a stanza
when you add one.

### Hot model swap without restart

Provider, model, and base URL can be overridden live by writing to the
`app_settings` table:

```sql
INSERT OR REPLACE INTO app_settings(key, value, updated_at)
VALUES ('AI_MODEL', 'gpt-4o', datetime('now'));
```

The next AI call will use the new value. Secrets cannot be set this way —
they must be in env. There is no HTTP endpoint exposed for these writes
(by design). The iOS app intentionally does not let users edit them.

---

## 2. Weather

The iOS Settings screen has one thing: a **city** picker.

Under the hood, the backend stores `{ latitude, longitude, location, timezone }`
because that's what Open-Meteo's weather API needs. The iOS UI never shows
the user lat/lon — they pick a city via:

- `GET /api/dashboard/weather-search?q=Tokyo` → list of matching cities
  (proxied to Open-Meteo's free geocoding API; no key needed)
- User taps one
- iOS sends `PUT /api/dashboard/weather-location` with the lat/lon/tz
  resolved by the search

### Default location

If nothing is saved, the backend defaults to Warsaw, Poland. Change the
default in `routes/dashboard.js` (`DEFAULT_LOCATION`).

### Switching geocoding providers

The geocoding call is one fetch in `routes/dashboard.js#weather-search`.
Swap the URL if you ever move off Open-Meteo. iOS doesn't care — it just
consumes the normalized `{name, country, admin1, latitude, longitude,
timezone, label}` shape.

---

## 3. Telegram bot

### What's where

- **All Telegram secrets are env-only.** The iOS app never sees them.
- **The iOS Settings screen shows status only**: bot token configured y/n,
  allowed user ID configured y/n, webhook secret configured y/n, the public
  webhook URL, and the most recent webhook error (if any).
- **Webhook management is done via CLI scripts** (`npm run telegram:set-webhook`,
  `npm run telegram:delete-webhook`). There is intentionally no HTTP endpoint
  for setting/deleting the webhook.

### Required env vars

```bash
TELEGRAM_BOT_TOKEN=...                  # From @BotFather
TELEGRAM_ALLOWED_USER_ID=123456789      # Your Telegram user id (numeric)
TELEGRAM_WEBHOOK_SECRET=$(openssl rand -hex 32)
APP_BASE_URL=https://desk.example.com   # Public URL where Telegram will POST
```

`APP_BASE_URL` and `TELEGRAM_ALLOWED_USER_ID` may also live in
`app_settings` instead of env (the env value wins if both are set).

### One-time setup

```bash
# 1. Set the env vars above and start the backend.
npm start

# 2. Tell Telegram where to send messages.
npm run telegram:set-webhook

# 3. Send your bot a message. It should appear in the iOS app's Inbox after
#    being parsed by AI.
```

### What you'll see in iOS Settings → Telegram

Each row is read-only:
- `Bot token` — Configured / Missing
- `Allowed user ID` — Configured / Missing
- `Webhook secret` — Configured / Missing
- `App base URL` — Configured / Missing
- `Webhook URL` (the actual URL Telegram POSTs to)
- `Pending updates` (from Telegram's webhook info)
- `Last error` (if Telegram reported one)
- A green/orange status pill at the bottom: Ready / Not configured

If anything says "Missing", fix it in the backend's `.env` and restart.

---

## 4. What the iOS app DOES configure

Three things, total:

1. **Backend base URL** — defaults to `http://127.0.0.1:3010` (the dev backend).
   Stored in `UserDefaults`, no UI to change it (the field is hidden;
   intentionally not surfaced as a foot-gun). If you want to change it for
   testing, edit `SessionStore.defaultBaseURL` or wipe app storage.
2. **Weather city** — surfaced in Settings with a search picker.
3. **Offline cache** — the user can see how many entries are cached and clear
   them. Entries auto-expire after 7 days.

That's it. Everything else lives on the backend.

---

## 5. Endpoint summary (for reference)

| Endpoint | Method | Purpose | Mutates |
|---|---|---|---|
| `/api/integrations/status` | GET | Read-only AI + Telegram status | — |
| `/api/integrations/telegram/webhook` | GET | Webhook URL + Telegram-reported state | — |
| `/api/integrations/telegram/webhook` | POST | Telegram → backend webhook receiver | server-side ingestions |
| `/api/dashboard/weather-search?q=` | GET | City search (geocoding proxy) | — |
| `/api/dashboard/weather-location` | GET / PUT | Read or set the saved weather location | server settings |
| `/api/dashboard/summary` | GET | Unified Today payload | — |
| `/api/dashboard/open-loops` | GET | Overdue/stale/unprocessed counts for Review | — |

Endpoints that USED to exist but were removed (intentionally — they let the
iOS app mutate operational config):

- `GET /api/integrations/config` — replaced by `/api/integrations/status` (no
  editable fields)
- `PUT /api/integrations/config` — gone; use env + restart, or write to
  `app_settings` directly via SQL
- `POST /api/integrations/telegram/webhook/set` — use `npm run telegram:set-webhook`
- `DELETE /api/integrations/telegram/webhook` — use `npm run telegram:delete-webhook`

---

## 6. Quick reference: env vars

| Variable | What | Default | Where used |
|---|---|---|---|
| `AI_PROVIDER` | which AI provider | `fireworks` | `lib/ai/config.js` |
| `AI_MODEL` | model name override | adapter default | `lib/ai/config.js` |
| `AI_BASE_URL` | API base URL override | adapter default | `lib/ai/config.js` |
| `AI_API_KEY` | generic key fallback | — | `lib/ai/config.js` |
| `OPENAI_API_KEY` | OpenAI key | — | when `AI_PROVIDER=openai` |
| `FIREWORKS_API_KEY` | Fireworks key | — | when `AI_PROVIDER=fireworks` |
| `ANTHROPIC_API_KEY` | Anthropic key | — | when `AI_PROVIDER=anthropic` |
| `GEMINI_API_KEY` | Gemini key | — | when `AI_PROVIDER=gemini` |
| `GROQ_API_KEY` / `TOGETHER_API_KEY` / `OPENROUTER_API_KEY` / `DEEPSEEK_API_KEY` | per-provider keys | — | matching `AI_PROVIDER` |
| `TELEGRAM_BOT_TOKEN` | from @BotFather | — | webhook signing + outbound calls |
| `TELEGRAM_ALLOWED_USER_ID` | gate the bot to one user | — | `lib/integrations/telegram-service.js` |
| `TELEGRAM_WEBHOOK_SECRET` | webhook auth shared secret | — | `routes/integrations.js` |
| `APP_BASE_URL` | public URL Telegram posts to | — | webhook setup |
| `NODE_ENV` | `development` enables auth bypass for local dev | unset | `lib/auth.js` |
| `API_KEY` | shared bearer for production access | — | `lib/auth.js` |
| `PORT` / `HOST` | listen address | `3010` / `127.0.0.1` | `server.js` |

---

## 7. Where to look when things break

| Symptom | Look at |
|---|---|
| iOS Settings → AI says "Not configured" | Set the right `*_API_KEY` env var, restart backend |
| AI calls return 4xx with "AI is not configured" | Same |
| AI calls return 4xx with provider-specific error | Look at backend logs; the error includes the upstream message |
| iOS Settings → Telegram says "Missing" for a row | Set the matching env var, restart backend |
| `Pending updates` count stuck > 0 | Webhook isn't reaching the backend; check `APP_BASE_URL` and that the public URL is HTTPS-reachable from Telegram |
| Weather shows `—` | Open-Meteo failed; check backend logs for the dashboard fetch error |
| iOS shows stale weather after changing city | Pull to refresh; cache is keyed by URL and refreshes on next fetch |
