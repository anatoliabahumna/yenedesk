const { z } = require('zod');
const { chatComplete } = require('../ai/client');
const { getLocalDateString } = require('../dates');

// ---------------------------------------------------------------------------
// Zod schemas for validating AI-parsed payloads
// ---------------------------------------------------------------------------

const parsedItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('note'),
    title: z.string().trim().optional(),
    content: z.string().trim().min(1),
    tags: z.array(z.string().trim()).default([]),
  }),
  z.object({
    kind: z.literal('journal'),
    title: z.string().trim().optional(),
    content: z.string().trim().min(1),
    tags: z.array(z.string().trim()).default([]),
  }),
  z.object({
    kind: z.literal('reminder'),
    content: z.string().trim().min(1),
    due_date: z.string().trim().nullable().optional(),
    recurrence_rule: z.string().trim().nullable().optional(),
    subtasks: z.array(z.string().trim()).default([]),
  }),
]);

const parsedPayloadSchema = z.object({
  items: z.array(parsedItemSchema).default([]),
});

const workoutPayloadSchema = z.object({
  date: z.string().trim().min(1),
  type: z.enum(['Gym', 'Running', 'Cycling', 'Walking', 'Yoga', 'Sports']).default('Gym'),
  duration_minutes: z.number().int().nonnegative().default(0),
  calories_burned: z.number().int().nonnegative().default(0),
  steps: z.number().int().nonnegative().default(0),
  note: z.string().trim().optional().default(''),
});

const expensePayloadSchema = z.object({
  amount: z.number().positive(),
  date: z.string().trim().min(1),
  category_name: z.string().trim().optional(),
  category_hint: z.string().trim().optional(),
  category_kind: z.enum(['income', 'expense']).default('expense'),
  recurrence_rule: z.string().trim().nullable().optional(),
  note: z.string().trim().optional().default(''),
});

const mealPayloadSchema = z.object({
  date: z.string().trim().min(1),
  type: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).default('dinner'),
  note: z.string().trim().optional().default(''),
});

const taskPayloadSchema = z.object({
  content: z.string().trim().min(1),
  type: z.enum(['focus', 'general']).default('general'),
  due_date: z.string().trim().nullable().optional(),
  recurrence_rule: z.string().trim().nullable().optional(),
  parent_task_id: z.number().int().positive().nullable().optional(),
  subtasks: z.array(z.string().trim()).default([]),
});

const notePayloadSchema = z.object({
  kind: z.enum(['note', 'journal']).default('note'),
  title: z.string().trim().optional(),
  content: z.string().trim().min(1),
  tags: z.array(z.string().trim()).default([]),
});

const budgetPayloadSchema = z.object({
  category_name: z.string().trim().min(1),
  amount: z.number().nonnegative(),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
});

const queryPayloadSchema = z.object({
  module: z.enum(['tasks', 'notes', 'fitness', 'finance', 'meals']),
  period: z.enum(['today', 'tomorrow', 'yesterday', 'this_week', 'this_month', 'all']).default('this_week'),
  filter: z.string().trim().optional().default(''),
});

const answerQueryPayloadSchema = z.object({
  reply: z.string().trim().min(1),
});

// ---------------------------------------------------------------------------
// Tool definitions for Fireworks function calling
// ---------------------------------------------------------------------------

const CAPTURE_TOOL = {
  type: 'function',
  function: {
    name: 'capture_items',
    description:
      'Extract zero or more notes, journals, and reminders from a personal productivity message.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['items'],
      properties: {
        items: {
          type: 'array',
          items: {
            oneOf: [
              {
                type: 'object',
                additionalProperties: false,
                required: ['kind', 'title', 'content'],
                properties: {
                  kind: { type: 'string', enum: ['note'] },
                  title: { type: 'string' },
                  content: { type: 'string' },
                },
              },
              {
                type: 'object',
                additionalProperties: false,
                required: ['kind', 'title', 'content'],
                properties: {
                  kind: { type: 'string', enum: ['journal'] },
                  title: { type: 'string' },
                  content: { type: 'string' },
                },
              },
              {
                type: 'object',
                additionalProperties: false,
                required: ['kind', 'content', 'due_date'],
                properties: {
                  kind: { type: 'string', enum: ['reminder'] },
                  content: { type: 'string' },
                  due_date: {
                    anyOf: [
                      { type: 'string', description: 'ISO 8601 date or datetime string' },
                      { type: 'null' },
                    ],
                  },
                },
              },
            ],
          },
        },
      },
    },
  },
};

const LOG_WORKOUT_TOOL = {
  type: 'function',
  function: {
    name: 'log_workout',
    description: 'Log a fitness workout or exercise session with duration, calories, and steps.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['date', 'type'],
      properties: {
        date: { type: 'string', description: 'Date of workout in YYYY-MM-DD format' },
        type: { type: 'string', enum: ['Gym', 'Running', 'Cycling', 'Walking', 'Yoga', 'Sports'] },
        duration_minutes: { type: 'integer', description: 'Duration in minutes', default: 0 },
        calories_burned: { type: 'integer', description: 'Calories burned', default: 0 },
        steps: { type: 'integer', description: 'Step count', default: 0 },
        note: { type: 'string', description: 'Optional note about the session', default: '' },
      },
    },
  },
};

const LOG_EXPENSE_TOOL = {
  type: 'function',
  function: {
    name: 'log_expense',
    description: 'Log an income or expense transaction in the finance tracker. Add recurrence_rule when this should repeat.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['amount', 'date', 'category_name', 'category_kind'],
      properties: {
        amount: { type: 'number', description: 'Transaction amount (positive number)' },
        date: { type: 'string', description: 'Transaction date in YYYY-MM-DD format' },
        category_name: { type: 'string', description: 'Category name, e.g. Food, Transport, Salary' },
        category_hint: { type: 'string', description: 'Fuzzy category target when the exact category is unclear' },
        category_kind: { type: 'string', enum: ['income', 'expense'], description: 'Whether this is income or expense' },
        recurrence_rule: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'Optional recurrence DSL such as monthly:1@09:00' },
        note: { type: 'string', description: 'Optional transaction note', default: '' },
      },
    },
  },
};

const CREATE_NOTE_TOOL = {
  type: 'function',
  function: {
    name: 'create_note',
    description: 'Create a tagged note or journal entry.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'content'],
      properties: {
        kind: { type: 'string', enum: ['note', 'journal'], default: 'note' },
        title: { type: 'string' },
        content: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' }, default: [] },
      },
    },
  },
};

const LOG_MEAL_TOOL = {
  type: 'function',
  function: {
    name: 'log_meal',
    description: 'Log a meal plan entry for a specific date and meal type.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['date', 'type'],
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
        type: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
        note: { type: 'string', description: 'What was eaten or planned', default: '' },
      },
    },
  },
};

const CREATE_TASK_TOOL = {
  type: 'function',
  function: {
    name: 'create_task',
    description: 'Create a task, focus item, or reminder-like action with optional due date, subtasks, and recurrence.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['content'],
      properties: {
        content: { type: 'string', description: 'Task description' },
        type: { type: 'string', enum: ['focus', 'general'], default: 'general' },
        due_date: {
          anyOf: [
            { type: 'string', description: 'ISO 8601 date or datetime string' },
            { type: 'null' },
          ],
        },
        recurrence_rule: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'Optional recurrence DSL such as weekdays@08:30' },
        parent_task_id: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        subtasks: { type: 'array', items: { type: 'string' }, default: [] },
      },
    },
  },
};

const SET_BUDGET_TOOL = {
  type: 'function',
  function: {
    name: 'set_budget',
    description: 'Set a monthly budget for an expense category.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['category_name', 'amount'],
      properties: {
        category_name: { type: 'string' },
        amount: { type: 'number' },
        month: { type: 'string', description: 'YYYY-MM when specified, otherwise current month' },
      },
    },
  },
};

const QUERY_DATA_TOOL = {
  type: 'function',
  function: {
    name: 'query_data',
    description: 'Query and summarize workspace data. Use when the user asks a question about their data. Reminder questions belong to the tasks module because reminders are stored as tasks with type "reminder".',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['module'],
      properties: {
        module: { type: 'string', enum: ['tasks', 'notes', 'fitness', 'finance', 'meals'] },
        period: { type: 'string', enum: ['today', 'tomorrow', 'yesterday', 'this_week', 'this_month', 'all'], default: 'this_week' },
        filter: {
          type: 'string',
          description: 'Optional filter keyword or subtype. For tasks and notes, use a distinctive search term like "doctor" when the user asks about a specific item.',
          default: '',
        },
      },
    },
  },
};

const ANSWER_QUERY_TOOL = {
  type: 'function',
  function: {
    name: 'answer_query',
    description: 'Return the final user-facing reply for a workspace question.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['reply'],
      properties: {
        reply: {
          type: 'string',
          description: 'A concise natural-language answer safe to send directly to the user.',
        },
      },
    },
  },
};

const ALL_TOOLS = [CAPTURE_TOOL, CREATE_NOTE_TOOL, LOG_WORKOUT_TOOL, LOG_EXPENSE_TOOL, LOG_MEAL_TOOL, CREATE_TASK_TOOL, SET_BUDGET_TOOL, QUERY_DATA_TOOL];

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
    toolChoice: { type: 'function', function: { name: 'answer_query' } },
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
