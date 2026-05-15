// Provider-neutral AI client.
//
// Public API:
//   await chatComplete({
//     system,        // optional system prompt (string)
//     messages,      // [{ role: 'user'|'assistant', content }]
//     tools,         // OpenAI-style tool defs (canonical)
//     toolChoice,    // 'auto' | 'required' | { type:'function', function:{name} }
//     temperature,   // default 0.1
//     maxTokens,     // default 700
//   })
//   → { content: string|null, toolCalls: [{ name, arguments(JSON-string) }] }
//
// Adapters live in ./providers/*.js and all expose the same 5-function shape.
// Adding a new provider = drop a new file there + register in config.js.

const { assertAIConfig } = require('./config');
const { withRetry } = require('./retry');
const { fetchWithTimeout } = require('../http-client');

const ADAPTERS = {
  'openai-compatible': require('./providers/openai-compatible'),
  anthropic: require('./providers/anthropic'),
  gemini: require('./providers/gemini'),
};

const LEGACY_OPENAI_COMPATIBLE_DEFAULTS = {
  provider: 'fireworks',
  adapter: 'openai-compatible',
  baseURL: 'https://api.fireworks.ai/inference/v1',
};

function getAdapter(adapterId) {
  const adapter = ADAPTERS[adapterId];
  if (!adapter) {
    throw new Error(`Unknown AI adapter "${adapterId}". Known adapters: ${Object.keys(ADAPTERS).join(', ')}`);
  }
  return adapter;
}

function getAiTimeoutMs() {
  const timeoutMs = Number(process.env.AI_TIMEOUT_MS || 20000);
  return Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 20000;
}

function getObserver(options) {
  if (Object.prototype.hasOwnProperty.call(options, 'observer')) {
    return options.observer;
  }
  return require('./observer');
}

function buildUpstreamError({ config, response, text }) {
  const err = new Error(`AI request to ${config.provider} failed (${response.status})${text ? `: ${text.slice(0, 300)}` : ''}`);
  // 502 = upstream gateway error. Marking expose=true so the iOS app sees
  // the real provider message (bad model, bad key, rate limit, etc.)
  // instead of a useless generic 500.
  err.status = 502;
  err.expose = true;
  err.upstreamStatus = response.status;
  return err;
}

async function chatComplete({
  system,
  messages,
  tools,
  toolChoice,
  responseFormat,
  temperature = 0.1,
  maxTokens = 700,
} = {}, options = {}) {
  const fetchImpl = options.fetchImpl || fetchWithTimeout;
  const requestId = options.requestId || 'unknown';
  const surface = options.surface || 'system';
  const callPurpose = options.callPurpose || 'unspecified';
  const config = options.config
    ? { ...LEGACY_OPENAI_COMPATIBLE_DEFAULTS, ...options.config }
    : assertAIConfig();
  const adapter = getAdapter(config.adapter);

  const url = `${config.baseURL}${adapter.endpointPath({ model: config.model, apiKey: config.apiKey })}`;
  const headers = adapter.buildHeaders({ apiKey: config.apiKey });
  const body = adapter.buildRequestBody({
    model: config.model,
    system,
    messages,
    tools,
    toolChoice,
    responseFormat,
    temperature,
    maxTokens,
  });

  const startedAt = Date.now();
  let retryCount = 0;
  let observedResponse = null;
  let observedError = null;

  try {
    const response = await withRetry(async () => {
      const upstreamResponse = await fetchImpl(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      }, {
        timeoutMs: getAiTimeoutMs(),
      });

      if (!upstreamResponse.ok) {
        const text = await upstreamResponse.text().catch(() => '');
        throw buildUpstreamError({ config, response: upstreamResponse, text });
      }

      return upstreamResponse;
    }, options.retryOptions);

    retryCount = response.retry_count || 0;
    const json = await response.json();
    const parsed = adapter.parseResponse(json);
    observedResponse = {
      ...parsed,
      usage: typeof adapter.parseUsage === 'function' ? adapter.parseUsage(json) : null,
      status_code: response.status,
    };
    return parsed;
  } catch (err) {
    retryCount = err.retry_count || 0;
    observedError = err;
    throw err;
  } finally {
    const observer = getObserver(options);
    if (observer && typeof observer.record === 'function') {
      observer.record({
        request_id: requestId,
        surface,
        call_purpose: callPurpose,
        provider: config.provider,
        adapter: config.adapter,
        model: config.model,
        started_at: startedAt,
        finished_at: Date.now(),
        response: observedResponse,
        error: observedError,
        retry_count: retryCount,
      });
    }
  }
}

module.exports = { chatComplete, ADAPTERS };
