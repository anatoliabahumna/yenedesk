const { chatComplete } = require('../ai/client');
const { getToolDefinitions } = require('../ai/tools/registry');
const captureTool = require('../ai/tools/capture');
const financeTools = require('../ai/tools/finance');
const fitnessTool = require('../ai/tools/fitness');
const mealsTool = require('../ai/tools/meals');
const notesTool = require('../ai/tools/notes');
const tasksTool = require('../ai/tools/tasks');
const queryTool = require('../ai/tools/query');
const answerTool = require('../ai/tools/answer');
const editTools = require('../ai/tools/edits');
const parsePrompt = require('../ai/prompts/parse');
const answerPrompt = require('../ai/prompts/answer');
const { getLocalDateString } = require('../dates');

// ---------------------------------------------------------------------------
// Zod schemas for validating AI-parsed payloads
// ---------------------------------------------------------------------------

const parsedPayloadSchema = captureTool.zodSchema;
const workoutPayloadSchema = fitnessTool.zodSchema;
const expensePayloadSchema = financeTools.expensePayloadSchema;
const mealPayloadSchema = mealsTool.zodSchema;
const taskPayloadSchema = tasksTool.zodSchema;
const notePayloadSchema = notesTool.zodSchema;
const budgetPayloadSchema = financeTools.budgetPayloadSchema;
const queryPayloadSchema = queryTool.zodSchema;
const answerQueryPayloadSchema = answerTool.zodSchema;

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

const ALL_TOOLS = getToolDefinitions({ purpose: 'parse' });
const ANSWER_QUERY_TOOL = getToolDefinitions({ purpose: 'answer' })[0];

// ---------------------------------------------------------------------------
// System prompt — built dynamically to inject today's date
// ---------------------------------------------------------------------------

function buildSystemPrompt() {
  const today = getLocalDateString();
  return `${parsePrompt.systemPrefix}\n\n${parsePrompt.todaySuffix(today)}`;
}

// ---------------------------------------------------------------------------
// Normalization helpers
// ---------------------------------------------------------------------------

function buildFallbackTitle(kind, content) {
  const firstLine = String(content || '')
    .trim()
    .split(/\n+/)[0]
    .replace(/\s+/g, ' ')
    .slice(0, 80);

  if (firstLine) return firstLine;

  const prefix = kind === 'journal' ? 'Journal Entry' : 'Untitled Note';
  return `${prefix} · ${new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date())}`;
}

function normalizeDueDate(value) {
  if (value === null || value === undefined || value === '') return null;

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function normalizeParsedItems(payload) {
  const parsed = parsedPayloadSchema.safeParse(payload);
  if (!parsed.success) return [];

  return parsed.data.items
    .map((item) => {
      if (item.kind === 'reminder') {
        const reminder = {
          kind: 'reminder',
          content: item.content.trim(),
          due_date: normalizeDueDate(item.due_date),
        };
        if (item.recurrence_rule) reminder.recurrence_rule = item.recurrence_rule;
        if (item.subtasks?.length) reminder.subtasks = item.subtasks;
        return reminder;
      }

      const note = {
        kind: item.kind,
        title: (item.title || '').trim() || buildFallbackTitle(item.kind, item.content),
        content: item.content.trim(),
      };
      if (item.tags?.length) note.tags = item.tags;
      return note;
    })
    .filter((item) => {
      if (item.kind === 'reminder') return Boolean(item.content);
      return Boolean(item.title && item.content);
    });
}

// ---------------------------------------------------------------------------
// Schema map for validating new tool payloads
// ---------------------------------------------------------------------------

const TOOL_SCHEMAS = {
  create_note: notePayloadSchema,
  log_workout: workoutPayloadSchema,
  log_expense: expensePayloadSchema,
  log_meal: mealPayloadSchema,
  create_task: taskPayloadSchema,
  set_budget: budgetPayloadSchema,
  query_data: queryPayloadSchema,
  ...editTools.payloadSchemas,
};

function defaultQueryPeriod(module) {
  return ['tasks', 'notes'].includes(module) ? 'all' : 'this_week';
}

function normalizeToolPayload(toolName, rawArgs) {
  if (toolName === 'capture_items') {
    return { tool: 'capture_items', payload: normalizeParsedItems(rawArgs), isQuery: false };
  }

  const schema = TOOL_SCHEMAS[toolName];
  if (!schema) return null;

  const normalizedArgs = toolName === 'query_data'
    ? {
        ...rawArgs,
        period: rawArgs?.period || defaultQueryPeriod(rawArgs?.module),
      }
    : rawArgs;

  const parsed = schema.safeParse(normalizedArgs);
  if (!parsed.success) return null;

  if (toolName === 'create_note') {
    const payload = parsed.data;
    return {
      tool: 'create_note',
      payload: {
        ...payload,
        kind: payload.kind || 'note',
        title: (payload.title || '').trim() || buildFallbackTitle(payload.kind || 'note', payload.content),
      },
      isQuery: false,
    };
  }

  return {
    tool: toolName,
    payload: parsed.data,
    isQuery: toolName === 'query_data',
  };
}

function getToolCalls(message) {
  if (Array.isArray(message?.toolCalls)) {
    return message.toolCalls.map((call) => ({
      name: call?.name,
      arguments: call?.arguments,
    }));
  }

  if (Array.isArray(message?.tool_calls)) {
    return message.tool_calls.map((call) => ({
      name: call?.function?.name,
      arguments: call?.function?.arguments,
    }));
  }

  return [];
}

// ---------------------------------------------------------------------------
// Parse the Fireworks response into a structured result
// ---------------------------------------------------------------------------

// Accepts either:
//   - the new neutral shape from lib/ai/client.js: { content, toolCalls: [{name,arguments}] }
//   - the legacy OpenAI message shape: { content, tool_calls: [{function:{name,arguments}}] }
// The legacy branch is kept so existing tests that mock OpenAI message shapes still pass.
function parseToolResponse(message) {
  const parsedResults = [];

  for (const call of getToolCalls(message)) {
    if (!call.name || !call.arguments) continue;
    try {
      const rawArgs = JSON.parse(call.arguments);
      const result = normalizeToolPayload(call.name, rawArgs);
      if (result) parsedResults.push(result);
    } catch {
      // Ignore malformed tool arguments and keep parsing remaining calls.
    }
  }

  if (parsedResults.length) return parsedResults;

  const textContent = message?.content || '';
  return [{ tool: null, payload: null, isQuery: false, textContent }];
}

const PROMPT_LEAK_PATTERNS = [
  /\bprovided JSON context\b/i,
  /\baccording to the rules\b/i,
  /\bthe user is asking\b/i,
  /\bthis means\b/i,
  /\bi should\b/i,
  /\bi can confidently say\b/i,
  /\bnever mention JSON\b/i,
  /\binternal implementation details\b/i,
];

function looksLikePromptLeak(value) {
  const text = String(value || '').trim();
  if (!text) return false;
  return PROMPT_LEAK_PATTERNS.some((pattern) => pattern.test(text));
}

function extractAnswerQueryReply(message) {
  const neutralCall = message?.toolCalls?.[0];
  const legacyCall = message?.tool_calls?.[0]?.function;
  const name = neutralCall?.name || legacyCall?.name;
  const argsString = neutralCall?.arguments || legacyCall?.arguments;

  if (name !== 'answer_query' || !argsString) return '';

  try {
    const rawArgs = JSON.parse(argsString);
    const parsed = answerQueryPayloadSchema.safeParse(rawArgs);
    return parsed.success ? parsed.data.reply : '';
  } catch {
    return '';
  }
}

async function answerWorkspaceQuery({
  question,
  query,
  data,
  history = null,
}, options = {}) {
  const today = getLocalDateString();
  const message = await chatComplete({
    system: answerPrompt.systemPrefix,
    messages: [
      {
        role: 'user',
        content: `${answerPrompt.todaySuffix(today)}\n\n${JSON.stringify({ question, query, data, history })}`,
      },
    ],
    tools: [ANSWER_QUERY_TOOL],
    toolChoice: { type: "function", function: { name: 'answer_query' } },
    temperature: 0.1,
    maxTokens: 220,
  }, options);

  const toolReply = extractAnswerQueryReply(message);
  if (toolReply) return toolReply;

  const content = message.content?.trim();
  if (!content) throw new Error('AI answer request returned empty content');
  if (looksLikePromptLeak(content)) throw new Error('AI answer request returned unsafe prompt text');

  return content;
}

// Back-compat alias — the rest of the codebase still imports this name.
const answerWorkspaceQueryWithFireworks = answerWorkspaceQuery;

// ---------------------------------------------------------------------------
// Main entry point: send message to Fireworks and parse the response
// ---------------------------------------------------------------------------

async function parseMessage(text, options = {}) {
  const today = getLocalDateString();
  const message = await chatComplete({
    system: parsePrompt.systemPrefix,
    messages: [{ role: 'user', content: `${parsePrompt.todaySuffix(today)}\n\n${text}` }],
    tools: ALL_TOOLS,
    toolChoice: 'auto',
    temperature: 0.1,
    maxTokens: 700,
  }, options);
  return parseToolResponse(message);
}

// Back-compat alias.
const parseMessageWithFireworks = parseMessage;

module.exports = {
  ALL_TOOLS,
  buildFallbackTitle,
  buildSystemPrompt,
  normalizeDueDate,
  normalizeParsedItems,
  normalizeToolPayload,
  getToolCalls,
  parseMessage,
  parseMessageWithFireworks, // alias, kept for back-compat
  parseToolResponse,
  // Schemas exported for testing
  workoutPayloadSchema,
  notePayloadSchema,
  expensePayloadSchema,
  budgetPayloadSchema,
  mealPayloadSchema,
  taskPayloadSchema,
  queryPayloadSchema,
  answerWorkspaceQuery,
  answerWorkspaceQueryWithFireworks, // alias, kept for back-compat
  looksLikePromptLeak,
};
