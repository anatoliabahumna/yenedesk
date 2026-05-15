// Google Gemini (Generative Language API) adapter.
//
// Differences from OpenAI shape:
//   - URL: POST {baseURL}/models/{model}:generateContent?key=API_KEY
//     (auth is a query param; no Authorization header)
//   - Messages are `contents: [{ role: 'user'|'model', parts: [{text}] }]`
//   - System prompt goes in `systemInstruction: { parts: [{text}] }`
//   - Tool format: { functionDeclarations: [{ name, description, parameters }] }
//   - tool_choice maps to toolConfig: { functionCallingConfig: { mode } }
//   - Tool calls in response: candidates[0].content.parts[i].functionCall

const ADAPTER_ID = 'gemini';
const CAPABILITIES = Object.freeze({
  vision: true,
  audio: false,
  prompt_cache: false,
  streaming: true,
});

// Gemini uses the model in the URL path, so endpointPath is dynamic.
function endpointPath({ model, apiKey, stream }) {
  const method = stream ? 'streamGenerateContent' : 'generateContent';
  const query = stream
    ? `alt=sse&key=${encodeURIComponent(apiKey)}`
    : `key=${encodeURIComponent(apiKey)}`;
  return `/models/${encodeURIComponent(model)}:${method}?${query}`;
}

function buildHeaders() {
  return { 'Content-Type': 'application/json' };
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

function contentParts(content) {
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (part.text || part.inline_data) return part;
      if (part.type === 'text') return { text: String(part.text || '') };
      return { text: JSON.stringify(part) };
    });
  }
  return [{ text: typeof content === 'string' ? content : JSON.stringify(content) }];
}

function withImageAttachments(messages, attachments) {
  const images = imageAttachments(attachments);
  if (!images.length) return messages;

  const nextMessages = messages.map((message) => ({ ...message }));
  for (let index = nextMessages.length - 1; index >= 0; index -= 1) {
    if (nextMessages[index].role !== 'user') continue;
    nextMessages[index].content = [
      ...contentParts(nextMessages[index].content),
      ...images.map((attachment) => ({
        inline_data: {
          mime_type: attachment.mime || 'application/octet-stream',
          data: attachmentBase64(attachment),
        },
      })),
    ];
    return nextMessages;
  }

  return nextMessages;
}

function convertMessages(messages, attachments) {
  return withImageAttachments(messages, attachments)
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: contentParts(m.content),
    }));
}

function sanitizeSchemaForGemini(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return schema;

  // Collapse `anyOf: [{type: T}, {type: 'null'}]` into a single nullable T.
  if (Array.isArray(schema.anyOf)) {
    const nonNull = schema.anyOf.find((entry) => entry && entry.type !== 'null');
    if (nonNull) {
      return {
        ...sanitizeSchemaForGemini(nonNull),
        nullable: schema.anyOf.some((entry) => entry?.type === 'null') || undefined,
        description: schema.description || nonNull.description,
      };
    }
  }

  // `oneOf` is used in CAPTURE_TOOL.items as a discriminated union
  // (note | journal | reminder). Gemini has no equivalent, so flatten to a
  // permissive object union: keep the type/required/description, drop the
  // strict shape constraint. The system prompt + each variant's
  // `description` still steer the model correctly.
  if (Array.isArray(schema.oneOf)) {
    return {
      type: schema.type || 'object',
      description: schema.description ||
        schema.oneOf.map((b) => b.description || b.properties?.kind?.enum?.[0]).filter(Boolean).join(' | '),
    };
  }

  const sanitized = {};
  for (const [key, value] of Object.entries(schema)) {
    // Gemini function declarations accept an OpenAPI-like schema subset, not
    // full JSON Schema. These OpenAI-friendly fields are rejected by Gemini.
    if (key === 'additionalProperties' || key === 'default' || key === 'anyOf' || key === 'oneOf' || key === 'allOf') continue;

    if (key === 'properties' && value && typeof value === 'object' && !Array.isArray(value)) {
      sanitized.properties = Object.fromEntries(
        Object.entries(value).map(([name, child]) => [name, sanitizeSchemaForGemini(child)]),
      );
      continue;
    }

    if (key === 'items') {
      sanitized.items = sanitizeSchemaForGemini(value);
      continue;
    }

    sanitized[key] = value;
  }
  return sanitized;
}

function convertTools(tools) {
  if (!tools || !tools.length) return undefined;
  return [{
    functionDeclarations: tools.map((tool) => {
      const fn = tool.function || tool;
      return {
        name: fn.name,
        description: fn.description || '',
        parameters: sanitizeSchemaForGemini(fn.parameters || { type: 'object', properties: {} }),
      };
    }),
  }];
}

function convertToolConfig(toolChoice) {
  if (!toolChoice) return undefined;
  if (toolChoice === 'auto') return { functionCallingConfig: { mode: 'AUTO' } };
  if (toolChoice === 'required' || toolChoice === 'any') return { functionCallingConfig: { mode: 'ANY' } };
  if (toolChoice?.type === 'function' && toolChoice.function?.name) {
    return {
      functionCallingConfig: {
        mode: 'ANY',
        allowedFunctionNames: [toolChoice.function.name],
      },
    };
  }
  return { functionCallingConfig: { mode: 'AUTO' } };
}

function buildRequestBody({ system, messages, tools, toolChoice, temperature, maxTokens, attachments }) {
  const body = {
    contents: convertMessages(messages, attachments),
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens,
    },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const convertedTools = convertTools(tools);
  if (convertedTools) body.tools = convertedTools;
  const toolConfig = convertToolConfig(toolChoice);
  if (toolConfig) body.toolConfig = toolConfig;
  return body;
}

function parseResponse(json) {
  const parts = json?.candidates?.[0]?.content?.parts || [];
  let text = '';
  const toolCalls = [];
  for (const part of parts) {
    if (typeof part.text === 'string') text += part.text;
    if (part.functionCall?.name) {
      toolCalls.push({
        name: part.functionCall.name,
        arguments: JSON.stringify(part.functionCall.args || {}),
      });
    }
  }
  return {
    content: text || null,
    toolCalls,
  };
}

function parseUsage() {
  return null;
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

function normalizeUsage(usageMetadata) {
  if (!usageMetadata) return null;
  return {
    prompt_tokens: usageMetadata.promptTokenCount ?? null,
    completion_tokens: usageMetadata.candidatesTokenCount ?? null,
    cache_read_tokens: usageMetadata.cachedContentTokenCount ?? null,
    cache_write_tokens: null,
  };
}

async function* parseStream(response) {
  for await (const payload of readSseData(response)) {
    const json = JSON.parse(payload);
    const parts = json?.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (typeof part.text === 'string' && part.text) {
        yield { delta: part.text };
      }
      if (part.functionCall?.name) {
        yield {
          tool_call: {
            id: null,
            index: null,
            name: part.functionCall.name,
            arguments: JSON.stringify(part.functionCall.args || {}),
          },
        };
      }
    }

    const finishReason = json?.candidates?.[0]?.finishReason;
    if (finishReason) yield { finish_reason: finishReason };
    const usage = normalizeUsage(json.usageMetadata);
    if (usage) yield { usage };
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
