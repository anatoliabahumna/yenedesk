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
//     stream,        // optional, returns async iterator of normalized events
//     attachments,   // optional normalized [{ type:'image', mime, data }]
//     purpose,       // optional 'chat' | 'embed'
//   })
//   → { content: string|null, toolCalls: [{ name, arguments(JSON-string) }] }
//
// Adapters live in ./providers/*.js and all expose the same 5-function shape.
// Adding a new provider = drop a new file there + register in config.js.

const { assertAIConfig } = require('./config');
const { withRetry } = require('./retry');
const { fetchWithTimeout } = require('../http-client');
const { fetchWithValidatedRedirects } = require('./outbound-url-policy');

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
const VISION_DROPPED_NOTICE = '[image attachment dropped — vision disabled]';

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

function buildUpstreamError({ response }) {
  const err = new Error(`AI provider request failed (status ${response.status})`);
  // Keep client-facing and persisted errors generic. Provider error bodies can
  // echo prompt snippets, proxy diagnostics, model IDs, and other sensitive data.
  err.status = 502;
  err.expose = true;
  err.upstreamStatus = response.status;
  return err;
}

function recordAiCall(observer, {
  requestId,
  surface,
  callPurpose,
  config,
  startedAt,
  finishedAt,
  response,
  error,
  retryCount,
}) {
  if (!observer || typeof observer.record !== 'function') return;

  observer.record({
    request_id: requestId,
    surface,
    call_purpose: callPurpose,
    provider: config.provider,
    adapter: config.adapter,
    model: config.model,
    started_at: startedAt,
    finished_at: finishedAt,
    response,
    error,
    retry_count: retryCount,
  });
}

function mergeUsage(current, next) {
  if (!next) return current;
  const merged = { ...(current || {}) };
  for (const [key, value] of Object.entries(next)) {
    if (value !== null && value !== undefined) merged[key] = value;
  }
  return Object.keys(merged).length ? merged : null;
}

function rememberToolCall(toolCallMap, toolCall) {
  if (!toolCall) return;

  const key = toolCall.id ?? toolCall.index ?? `tool_${toolCallMap.size}`;
  const current = toolCallMap.get(key) || {
    id: toolCall.id ?? null,
    index: toolCall.index ?? null,
    name: null,
    arguments: '',
  };

  toolCallMap.set(key, {
    id: toolCall.id ?? current.id,
    index: toolCall.index ?? current.index,
    name: toolCall.name || current.name,
    arguments: `${current.arguments || ''}${toolCall.arguments || ''}`,
  });
}

function normalizeAttachments(attachments) {
  return Array.isArray(attachments)
    ? attachments.filter((attachment) => attachment && typeof attachment === 'object')
    : [];
}

function hasImageAttachment(attachments) {
  return attachments.some((attachment) => attachment.type === 'image' && attachment.data);
}

function appendVisionDroppedNotice(messages) {
  const nextMessages = Array.isArray(messages) ? messages.map((message) => ({ ...message })) : [];
  for (let index = nextMessages.length - 1; index >= 0; index -= 1) {
    if (nextMessages[index].role !== 'user') continue;

    const content = nextMessages[index].content;
    nextMessages[index].content = Array.isArray(content)
      ? [...content, { type: 'text', text: VISION_DROPPED_NOTICE }]
      : `${String(content || '').trim()}\n\n${VISION_DROPPED_NOTICE}`.trim();
    return nextMessages;
  }

  nextMessages.push({ role: 'user', content: VISION_DROPPED_NOTICE });
  return nextMessages;
}

function prepareVisionInput({ adapter, messages, attachments }) {
  const normalizedAttachments = normalizeAttachments(attachments);
  if (
    hasImageAttachment(normalizedAttachments) &&
    adapter.CAPABILITIES?.vision === false
  ) {
    return {
      messages: appendVisionDroppedNotice(messages),
      attachments: normalizedAttachments.filter((attachment) => attachment.type !== 'image'),
    };
  }

  return {
    messages,
    attachments: normalizedAttachments,
  };
}

function observeStream({
  events,
  observer,
  requestId,
  surface,
  callPurpose,
  config,
  startedAt,
  retryCount,
  statusCode,
}) {
  return (async function* observedStream() {
    const contentParts = [];
    const toolCallMap = new Map();
    let usage = null;
    let finishReason = null;
    let observedError = null;

    try {
      for await (const event of events) {
        if (typeof event.delta === 'string') contentParts.push(event.delta);
        if (event.tool_call) rememberToolCall(toolCallMap, event.tool_call);
        usage = mergeUsage(usage, event.usage);
        if (event.finish_reason) finishReason = event.finish_reason;
        yield event;
      }
    } catch (err) {
      observedError = err;
      throw err;
    } finally {
      const observedResponse = observedError
        ? null
        : {
            content: contentParts.join('') || null,
            toolCalls: Array.from(toolCallMap.values()),
            usage,
            finish_reason: finishReason,
            status_code: statusCode,
          };

      recordAiCall(observer, {
        requestId,
        surface,
        callPurpose,
        config,
        startedAt,
        finishedAt: Date.now(),
        response: observedResponse,
        error: observedError,
        retryCount,
      });
    }
  })();
}

async function chatComplete({
  purpose = 'chat',
  input,
  system,
  messages,
  tools,
  toolChoice,
  responseFormat,
  temperature = 0.1,
  maxTokens = 700,
  stream = false,
  attachments,
} = {}, options = {}) {
  const fetchImpl = options.fetchImpl || fetchWithTimeout;
  const requestId = options.requestId || 'unknown';
  const surface = options.surface || 'system';
  const callPurpose = options.callPurpose || 'unspecified';
  const config = options.config
    ? { ...LEGACY_OPENAI_COMPATIBLE_DEFAULTS, ...options.config }
    : assertAIConfig();
  const adapter = getAdapter(config.adapter);
  if (purpose === 'embed' && config.adapter !== 'openai-compatible') {
    throw new Error(`AI adapter "${config.adapter}" does not support embeddings`);
  }
  const visionInput = prepareVisionInput({ adapter, messages, attachments });

  const url = `${config.baseURL}${adapter.endpointPath({ model: config.model, apiKey: config.apiKey, stream, purpose })}`;
  const headers = adapter.buildHeaders({ apiKey: config.apiKey });
  const body = adapter.buildRequestBody({
    purpose,
    model: config.model,
    input,
    system,
    messages: visionInput.messages,
    tools,
    toolChoice,
    responseFormat,
    temperature,
    maxTokens,
    stream,
    attachments: visionInput.attachments,
  });

  const startedAt = Date.now();
  let retryCount = 0;
  let observedResponse = null;
  let observedError = null;
  let recordInFinally = true;

  try {
    const response = await withRetry(async () => {
      const upstreamResponse = await fetchWithValidatedRedirects(fetchImpl, url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      }, {
        timeoutMs: getAiTimeoutMs(),
      }, {
        lookup: options.lookupHostname,
        resolve: Boolean(options.lookupHostname) || fetchImpl === fetchWithTimeout,
      });

      if (!upstreamResponse.ok) {
        throw buildUpstreamError({ response: upstreamResponse });
      }

      return upstreamResponse;
    }, options.retryOptions);

    retryCount = response.retry_count || 0;
    if (stream) {
      if (typeof adapter.parseStream !== 'function') {
        throw new Error(`AI adapter "${config.adapter}" does not support streaming`);
      }

      recordInFinally = false;
      return observeStream({
        events: adapter.parseStream(response),
        observer: getObserver(options),
        requestId,
        surface,
        callPurpose,
        config,
        startedAt,
        retryCount,
        statusCode: response.status,
      });
    }

    const json = await response.json();
    const parsed = adapter.parseResponse(json, { purpose });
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
    if (recordInFinally) {
      recordAiCall(getObserver(options), {
        requestId,
        surface,
        callPurpose,
        config,
        startedAt,
        finishedAt: Date.now(),
        response: observedResponse,
        error: observedError,
        retryCount,
      });
    }
  }
}

module.exports = { chatComplete, ADAPTERS };
