const captureTool = require('./tools/capture');
const financeTools = require('./tools/finance');
const fitnessTool = require('./tools/fitness');
const mealsTool = require('./tools/meals');
const notesTool = require('./tools/notes');
const tasksTool = require('./tools/tasks');
const queryTool = require('./tools/query');
const answerTool = require('./tools/answer');
const editTools = require('./tools/edits');

const parsedPayloadSchema = captureTool.zodSchema;
const workoutPayloadSchema = fitnessTool.zodSchema;
const expensePayloadSchema = financeTools.expensePayloadSchema;
const mealPayloadSchema = mealsTool.zodSchema;
const taskPayloadSchema = tasksTool.zodSchema;
const notePayloadSchema = notesTool.zodSchema;
const budgetPayloadSchema = financeTools.budgetPayloadSchema;
const queryPayloadSchema = queryTool.zodSchema;
const answerQueryPayloadSchema = answerTool.zodSchema;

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

function normalizeDateOnly(value) {
  if (value === null || value === undefined || value === '') {
    return new Date().toISOString().slice(0, 10);
  }
  const text = String(value).trim();
  const explicitDate = text.match(/^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/);
  if (explicitDate) return explicitDate[1];
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10);
  return parsed.toISOString().slice(0, 10);
}

function normalizeFinanceKind(item) {
  if (item.transactionType === 'income') return 'income';
  const text = `${item.category || ''} ${item.note || ''}`.toLowerCase();
  if (/\b(income|salary|revenue|paid me|received|deposit|refund)\b/.test(text)) return 'income';
  return 'expense';
}

function normalizeWorkoutType(value) {
  const text = String(value || '').trim().toLowerCase();
  if (text.includes('run')) return 'Running';
  if (text.includes('walk')) return 'Walking';
  if (text.includes('cycl') || text.includes('bike')) return 'Cycling';
  if (text.includes('yoga')) return 'Yoga';
  if (text.includes('sport')) return 'Sports';
  return 'Gym';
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

      if (item.kind === 'finance') {
        const categoryKind = normalizeFinanceKind(item);
        return {
          kind: 'expense',
          amount: item.amount,
          date: normalizeDateOnly(item.occurredAt),
          category_name: (item.category || '').trim() || undefined,
          category_kind: categoryKind,
          note: (item.note || '').trim(),
        };
      }

      if (item.kind === 'fitness') {
        const noteParts = [
          item.activity,
          item.distanceKm ? `${item.distanceKm} km` : '',
        ].filter(Boolean);
        return {
          kind: 'workout',
          date: normalizeDateOnly(item.occurredAt),
          type: normalizeWorkoutType(item.activity),
          duration_minutes: item.durationMin || 0,
          calories_burned: 0,
          steps: 0,
          note: noteParts.join(' · '),
        };
      }

      if (item.kind === 'meal') {
        return {
          kind: 'meal',
          date: normalizeDateOnly(item.plannedFor),
          type: item.slot || 'dinner',
          note: item.title,
        };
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
      if (item.kind === 'expense') return Number(item.amount) > 0;
      if (item.kind === 'workout') return Boolean(item.date && item.type);
      if (item.kind === 'meal') return Boolean(item.date && item.type);
      return Boolean(item.title && item.content);
    });
}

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

module.exports = {
  buildFallbackTitle,
  normalizeDueDate,
  normalizeParsedItems,
  normalizeToolPayload,
  getToolCalls,
  parseToolResponse,
  looksLikePromptLeak,
  extractAnswerQueryReply,
  workoutPayloadSchema,
  notePayloadSchema,
  expensePayloadSchema,
  budgetPayloadSchema,
  mealPayloadSchema,
  taskPayloadSchema,
  queryPayloadSchema,
};
