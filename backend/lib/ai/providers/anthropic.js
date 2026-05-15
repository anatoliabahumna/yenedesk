// Anthropic Messages API adapter.
//
// Differences from OpenAI shape:
//   - URL: POST {baseURL}/messages
//   - Auth header: x-api-key + anthropic-version
//   - System prompt is a top-level `system` field, NOT a message
//   - Tool format: { name, description, input_schema } (no `function` wrapper)
//   - tool_choice: { type: 'auto' | 'any' | { type: 'tool', name } }
//   - Tool results in response: content[] entries with type: 'tool_use'
//
// Tools are passed in OpenAI shape (the project's canonical format) and
// converted here. Response tool calls are surfaced in the same neutral
// shape the openai-compatible adapter uses.

const ADAPTER_ID = 'anthropic';
const API_VERSION = '2023-06-01';
const PROMPT_CACHING_BETA = 'prompt-caching-2024-07-31';
const CAPABILITIES = Object.freeze({
  vision: true,
  audio: false,
  prompt_cache: true,
  streaming: true,
});

function endpointPath() {
  return '/messages';
}

function buildHeaders({ apiKey }) {
  return {
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': API_VERSION,
    'anthropic-beta': PROMPT_CACHING_BETA,
  };
}

// Convert OpenAI-style tool defs to Anthropic shape.
function convertTools(tools) {
  if (!tools || !tools.length) return undefined;
  return tools.map((tool) => {
    const fn = tool.function || tool;
    return {
      name: fn.name,
      description: fn.description || '',
      input_schema: fn.parameters || { type: 'object', properties: {} },
    };
  });
}

function convertToolChoice(toolChoice) {
  if (!toolChoice) return undefined;
  if (toolChoice === 'auto') return { type: 'auto', disable_parallel_tool_use: false };
  if (toolChoice === 'required' || toolChoice === 'any') {
    return { type: 'any', disable_parallel_tool_use: false };
  }
  if (toolChoice?.type === 'function' && toolChoice.function?.name) {
    return { type: 'tool', name: toolChoice.function.name, disable_parallel_tool_use: false };
  }
  return { type: 'auto', disable_parallel_tool_use: false };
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
        type: 'image',
        source: {
          type: 'base64',
          media_type: attachment.mime || 'application/octet-stream',
          data: attachmentBase64(attachment),
        },
      })),
    ];
    return nextMessages;
  }

  return nextMessages;
}

function buildRequestBody({ model, system, messages, tools, toolChoice, temperature, maxTokens, stream, attachments }) {
  // Anthropic only accepts user/assistant roles in `messages` — system goes top-level.
  const filtered = withImageAttachments(messages, attachments).filter((m) => m.role !== 'system');
  const body = {
    model,
    max_tokens: maxTokens,
    temperature,
    messages: filtered,
  };
  if (system) {
    body.system = [{
      type: 'text',
      text: system,
      cache_control: { type: 'ephemeral' },
    }];
  }
  const convertedTools = convertTools(tools);
  if (convertedTools) body.tools = convertedTools;
  const convertedChoice = convertToolChoice(toolChoice);
  if (convertedChoice) body.tool_choice = convertedChoice;
  if (stream) body.stream = true;
  return body;
}

// Anthropic returns `content: [{ type: 'text', text } | { type: 'tool_use', id, name, input }]`
function parseResponse(json) {
  const blocks = Array.isArray(json?.content) ? json.content : [];
  let text = '';
  const toolCalls = [];
  for (const block of blocks) {
    if (block.type === 'text' && typeof block.text === 'string') {
      text += block.text;
    } else if (block.type === 'tool_use' && block.name) {
      toolCalls.push({
        name: block.name,
        // Match the openai-compatible adapter's `arguments`-as-JSON-string
        // contract so downstream parsing works the same way.
        arguments: JSON.stringify(block.input || {}),
      });
    }
  }
  return {
    content: text || null,
    toolCalls,
  };
}

function parseUsage(json) {
  const usage = json?.usage;
  if (!usage) return null;

  return {
    prompt_tokens: usage.input_tokens ?? null,
    completion_tokens: usage.output_tokens ?? null,
    cache_read_tokens: usage.cache_read_input_tokens ?? null,
    cache_write_tokens: usage.cache_creation_input_tokens ?? null,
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

async function* parseStream(response) {
  for await (const payload of readSseData(response)) {
    const json = JSON.parse(payload);
    const usage = parseUsage({ usage: json.usage || json.message?.usage });
    if (usage) yield { usage };

    if (json.type === 'content_block_start' && json.content_block?.type === 'tool_use') {
      yield {
        tool_call: {
          id: json.content_block.id || null,
          index: json.index ?? null,
          name: json.content_block.name,
          arguments: '',
        },
      };
      continue;
    }

    if (json.type === 'content_block_delta') {
      if (json.delta?.type === 'text_delta' && json.delta.text) {
        yield { delta: json.delta.text };
      }
      if (json.delta?.type === 'input_json_delta' && json.delta.partial_json) {
        yield {
          tool_call: {
            id: null,
            index: json.index ?? null,
            name: null,
            arguments: json.delta.partial_json,
          },
        };
      }
      continue;
    }

    if (json.type === 'message_delta') {
      const deltaUsage = parseUsage({ usage: json.usage });
      if (deltaUsage) yield { usage: deltaUsage };
      if (json.delta?.stop_reason) yield { finish_reason: json.delta.stop_reason };
      continue;
    }

    if (json.type === 'message_stop') {
      yield { done: true };
      return;
    }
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
