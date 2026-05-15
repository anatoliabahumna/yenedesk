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

// Gemini uses the model in the URL path, so endpointPath is dynamic.
function endpointPath({ model, apiKey }) {
  return `/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

function buildHeaders() {
  return { 'Content-Type': 'application/json' };
}

function convertMessages(messages) {
  return messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: typeof m.content === 'string' ? m.content : JSON.stringify(m.content) }],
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

function buildRequestBody({ system, messages, tools, toolChoice, temperature, maxTokens }) {
  const body = {
    contents: convertMessages(messages),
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

module.exports = {
  ADAPTER_ID,
  endpointPath,
  buildHeaders,
  buildRequestBody,
  parseResponse,
  parseUsage,
};
