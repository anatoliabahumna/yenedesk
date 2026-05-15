// OpenAI-compatible chat completions adapter.
// Covers OpenAI, Fireworks, Together, Groq, OpenRouter, DeepSeek, Ollama (OpenAI mode), and any custom OpenAI-compatible proxy.
//
// All requests use POST {baseURL}/chat/completions with the standard
// OpenAI tool-calling shape. Tool calls in the response are surfaced via
// `message.tool_calls[]`.

const ADAPTER_ID = 'openai-compatible';

function endpointPath() {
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

function buildRequestBody({
  model,
  system,
  messages,
  tools,
  toolChoice,
  responseFormat,
  temperature,
  maxTokens,
}) {
  const fullMessages = system
    ? [{ role: 'system', content: system }, ...messages]
    : messages;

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

  return body;
}

// Normalize the response into a provider-neutral message shape:
//   { content: string|null, toolCalls: [{ name, arguments }] }
// `arguments` is the raw JSON string the model returned (not yet parsed),
// matching the OpenAI/Fireworks behavior the existing parsing code expects.
function parseResponse(json) {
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
