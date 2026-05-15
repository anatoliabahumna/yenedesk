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
  return `You are a personal workspace assistant. Today's date is ${today}.

You help the user manage their productivity workspace via natural language. You have access to these modules:

NOTES & JOURNALS — Use create_note for a single tagged note/journal, or capture_items when a message contains multiple notes/reminders:
- Notes: informational captures, plans, ideas, references. Always provide a short title.
- Journals: reflective or diary-like writing. Always provide a short title.
- Add tags when obvious, lowercase, without the # prefix.
- Reminders/tasks: future actions or follow-ups. Include due_date when clear, otherwise null. Use recurrence_rule for repeating obligations.

FITNESS — Use log_workout:
- Log workouts with type (Gym, Running, Cycling, Walking, Yoga, Sports), duration, calories, steps.
- Default to today's date if not specified.

FINANCE — Use log_expense:
- Log income or expense transactions with amount, category name, and whether it's income or expense.
- Use set_budget for messages like "set my food budget to 400".
- Default to today's date and "expense" category_kind if not specified.
- Use descriptive category names (Food, Transport, Entertainment, Salary, etc.).

MEALS — Use log_meal:
- Log what was eaten or planned for breakfast, lunch, dinner, or snack.
- Default to today's date. Put the food description in the note field.

TASKS — Use create_task:
- Create focus items or general tasks. Use type "focus" for important priorities.
- For reminders, use capture_items instead.

QUERIES — Use query_data:
- When the user asks a question about their data (spending, workouts, notes, etc.).
- Reminder questions always use the tasks module because reminders are stored in tasks with type "reminder".
- Default period: this_week for finance and fitness, all for tasks and notes.
- For questions about a specific task or reminder, query the tasks module and put the distinctive keyword in filter.
- Example: "When do I go to the doctor?" -> module: tasks, period: all, filter: "doctor".
- Example: "What are my reminders?" -> module: tasks, period: all, filter: "reminder".
- Example: "What reminders do I have tomorrow?" -> module: tasks, period: tomorrow, filter: "reminder".
- Use period "tomorrow" when the user explicitly asks about tomorrow.

Rules:
- Do not invent data that is not present in the message.
- Use the appropriate tool for every actionable message.
- If the message is conversational (greetings, thanks, small talk), respond naturally without using any tool.
- When dates are relative ("tomorrow", "yesterday", "last Monday"), resolve them relative to today (${today}).`;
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

function buildWorkspaceAnswerPrompt() {
  const today = getLocalDateString();
  return `You answer questions about a personal workspace using ONLY the provided JSON context. Today's date is ${today}.

Rules:
- Do not invent data or imply records that are not in the context.
- Answer naturally and concisely, like a helpful Telegram assistant.
- Resolve follow-up references like "it", "them", "that", and "what about tomorrow?" using the provided conversation context when available.
- If one record clearly answers the question, respond directly instead of summarizing the whole module.
- For a reminder timing question, answer with the due time only when that is enough. Example: "Tomorrow at 8."
- Prefer relative phrasing like today, tomorrow, and yesterday when it is obvious from the provided dates.
- If the answer is missing from the context, say you could not find it.
- Never mention JSON, tools, internal rules, or internal implementation details.
- Return only the final user-facing answer through the answer_query tool.`;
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
  const message = await chatComplete({
    system: buildWorkspaceAnswerPrompt(),
    messages: [
      {
        role: 'user',
        content: JSON.stringify({ question, query, data, history }),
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
  const message = await chatComplete({
    system: buildSystemPrompt(),
    messages: [{ role: 'user', content: text }],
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
