// OpenAI-compatible chat completions adapter.
// Covers OpenAI, Fireworks, Together, Groq, OpenRouter, DeepSeek, Ollama (OpenAI mode), and any custom OpenAI-compatible proxy.
//
// All requests use POST {baseURL}/chat/completions with the standard
// OpenAI tool-calling shape. Tool calls in the response are surfaced via
// `message.tool_calls[]`.

const ADAPTER_ID = 'openai-compatible';
const CAPABILITIES = Object.freeze({
  vision: true,
  audio: false,
  prompt_cache: false,
  streaming: true,
});

function endpointPath({ purpose } = {}) {
  if (purpose === 'embed') return '/embeddings';
  return '/chat/completions';
}

function buildHeaders({ apiKey }) {
  const headers = { 'Content-Type': 'application/json' };
  // Ollama tolerates an empty Authorization; cleaner to omit it.
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

function normalizeToolChoice(toolChoice) {
  if (toolChoice?.type === 'function' && toolChoice.name) {
    return { type: 'function', function: { name: toolChoice.name } };
  }
  return toolChoice;
}

function normalizeResponseFormat(responseFormat) {
  if (!responseFormat) return undefined;
  if (responseFormat.type !== 'json_schema') return responseFormat;
  if (responseFormat.json_schema) return responseFormat;

  return {
    type: 'json_schema',
    json_schema: {
      name: responseFormat.name || 'structured_response',
      strict: responseFormat.strict !== false,
      schema: responseFormat.schema || {
        type: 'object',
        additionalProperties: false,
        properties: {},
      },
    },
  };
}

function attachmentBase64(attachment) {
  if (Buffer.isBuffer(attachment.data)) return attachment.data.toString('base64');
  if (attachment.data instanceof Uint8Array) return Buffer.from(attachment.data).toString('base64');
  return String(attachment.data || '');
}

function imageAttachments(attachments) {
  return Array.isArray(attachments)
    ? attachments.filter((attachment) => attachment?.type === 'image' && attachment.data)
    : [];
}

function contentBlocks(content) {
  if (Array.isArray(content)) return content;
  return [{ type: 'text', text: String(content || '') }];
}

function withImageAttachments(messages, attachments) {
  const images = imageAttachments(attachments);
  if (!images.length) return messages;

  const nextMessages = messages.map((message) => ({ ...message }));
  for (let index = nextMessages.length - 1; index >= 0; index -= 1) {
    if (nextMessages[index].role !== 'user') continue;
    nextMessages[index].content = [
      ...contentBlocks(nextMessages[index].content),
      ...images.map((attachment) => ({
        type: 'image_url',
        image_url: {
          url: `data:${attachment.mime || 'application/octet-stream'};base64,${attachmentBase64(attachment)}`,
        },
      })),
    ];
    return nextMessages;
  }

  return nextMessages;
}

function buildRequestBody({
  purpose,
  model,
  input,
  system,
  messages,
  tools,
  toolChoice,
  responseFormat,
  temperature,
  maxTokens,
  stream,
  attachments,
}) {
  if (purpose === 'embed') {
    return { model, input };
  }

  const requestMessages = withImageAttachments(messages, attachments);
  const fullMessages = system
    ? [{ role: 'system', content: system }, ...requestMessages]
    : requestMessages;

  const body = {
    model,
    temperature,
    max_tokens: maxTokens,
    messages: fullMessages,
  };

  if (tools && tools.length) {
    body.tools = tools;
    if (toolChoice !== undefined) body.tool_choice = normalizeToolChoice(toolChoice);
  }
  const normalizedResponseFormat = normalizeResponseFormat(responseFormat);
  if (normalizedResponseFormat) body.response_format = normalizedResponseFormat;
  if (stream) {
    body.stream = true;
    body.stream_options = { include_usage: true };
  }

  return body;
}

// Normalize the response into a provider-neutral message shape:
//   { content: string|null, toolCalls: [{ name, arguments }] }
// `arguments` is the raw JSON string the model returned (not yet parsed),
// matching the OpenAI/Fireworks behavior the existing parsing code expects.
function parseResponse(json, { purpose } = {}) {
  if (purpose === 'embed') {
    return {
      embedding: Array.isArray(json?.data?.[0]?.embedding) ? json.data[0].embedding : [],
    };
  }

  const message = json?.choices?.[0]?.message;
  if (!message) return { content: null, toolCalls: [] };

  const toolCalls = (message.tool_calls || [])
    .filter((call) => call?.function?.name)
    .map((call) => ({
      name: call.function.name,
      arguments: call.function.arguments || '{}',
    }));

  return {
    content: message.content || null,
    toolCalls,
  };
}

function parseUsage(json) {
  const usage = json?.usage;
  if (!usage) return null;
  return {
    prompt_tokens: usage.prompt_tokens ?? usage.total_tokens ?? null,
    completion_tokens: usage.completion_tokens ?? null,
    cache_read_tokens: usage.cache_read_tokens ?? null,
    cache_write_tokens: usage.cache_write_tokens ?? null,
  };
}

async function* readTextChunks(response) {
  const body = response.body;
  if (!body) return;

  const decoder = new TextDecoder();
  if (typeof body.getReader === 'function') {
    const reader = body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        yield decoder.decode(value, { stream: true });
      }
    } finally {
      reader.releaseLock();
    }
    const tail = decoder.decode();
    if (tail) yield tail;
    return;
  }

  if (typeof body[Symbol.asyncIterator] === 'function') {
    for await (const chunk of body) {
      yield typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    }
    const tail = decoder.decode();
    if (tail) yield tail;
  }
}

async function* readSseData(response) {
  let buffer = '';
  for await (const chunk of readTextChunks(response)) {
    buffer = `${buffer}${chunk}`.replace(/\r\n/g, '\n');
    let separatorIndex = buffer.indexOf('\n\n');
    while (separatorIndex !== -1) {
      const rawEvent = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      const data = rawEvent
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (data) yield data;
      separatorIndex = buffer.indexOf('\n\n');
    }
  }

  const data = buffer
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');
  if (data) yield data;
}

function normalizeUsage(usage) {
  if (!usage) return null;
  return {
    prompt_tokens: usage.prompt_tokens ?? null,
    completion_tokens: usage.completion_tokens ?? null,
    cache_read_tokens: usage.cache_read_tokens ?? null,
    cache_write_tokens: usage.cache_write_tokens ?? null,
  };
}

async function* parseStream(response) {
  for await (const payload of readSseData(response)) {
    if (payload === '[DONE]') {
      yield { done: true };
      return;
    }

    const json = JSON.parse(payload);
    const usage = normalizeUsage(json.usage);
    if (usage) yield { usage };

    const choice = json?.choices?.[0];
    if (!choice) continue;

    const delta = choice.delta || {};
    if (typeof delta.content === 'string' && delta.content) {
      yield { delta: delta.content };
    }

    for (const toolCall of delta.tool_calls || []) {
      if (!toolCall?.function?.name && !toolCall?.function?.arguments) continue;
      yield {
        tool_call: {
          id: toolCall.id || null,
          index: toolCall.index ?? null,
          name: toolCall.function?.name || null,
          arguments: toolCall.function?.arguments || '',
        },
      };
    }

    if (choice.finish_reason) yield { finish_reason: choice.finish_reason };
  }

  yield { done: true };
}

module.exports = {
  ADAPTER_ID,
  CAPABILITIES,
  endpointPath,
  buildHeaders,
  buildRequestBody,
  parseResponse,
  parseStream,
  parseUsage,
};
