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

function buildRequestBody({ model, system, messages, tools, toolChoice, temperature, maxTokens }) {
  // Anthropic only accepts user/assistant roles in `messages` — system goes top-level.
  const filtered = messages.filter((m) => m.role !== 'system');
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

module.exports = {
  ADAPTER_ID,
  endpointPath,
  buildHeaders,
  buildRequestBody,
  parseResponse,
  parseUsage,
};
