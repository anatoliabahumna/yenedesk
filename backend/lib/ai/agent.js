const { chatComplete: defaultChatComplete } = require('./client');
const { loadThread } = require('./conversations');
const { getToolDefinitions } = require('./tools/registry');
const answerTool = require('./tools/answer');
const parsePrompt = require('./prompts/parse');
const { getLocalDateString, getUserTimezone, nowInTimezone } = require('../dates');
const { normalizeToolPayload, getToolCalls } = require('../integrations/ai-workspace');
const {
  executeQuery,
  executeNotesSemantic,
  findRecentTransaction,
  findRecentTask,
  findRecentWorkout,
  findRecentMeal,
} = require('../integrations/query-executor');
const { createIngestion } = require('../integrations/message-ingestions');
const crypto = require('node:crypto');

const MAX_STEPS = 4; // max_steps
const FALLBACK_REPLY = 'I could not complete that request. Please try again with a more direct message.';
const AGENT_TOOLS = [
  ...getToolDefinitions({ purpose: 'parse' }),
  ...getToolDefinitions({ purpose: 'answer' }),
];
const LEGACY_HIDDEN_CONTEXT_PREFIX = 'Tool result for context:';
const EDIT_RESOLVERS = {
  edit_finance_transaction: findRecentTransaction,
  edit_task: findRecentTask,
  edit_workout: findRecentWorkout,
  delete_task: findRecentTask,
  delete_finance_transaction: findRecentTransaction,
  delete_meal: findRecentMeal,
};

const DEFAULT_WORKSPACE = {
  loadThread,
  executeQuery,
  executeNotesSemantic,
  createIngestion,
  findRecentTransaction,
  findRecentTask,
  findRecentWorkout,
  findRecentMeal,
};

function inputText(input) {
  if (typeof input === 'string') return input;
  return String(input?.text || '');
}

function inputValue(input, key) {
  if (input && typeof input === 'object') return input[key];
  return undefined;
}

function messageFromRow(row) {
  return {
    role: row.role === 'tool' ? 'user' : row.role,
    content: row.role === 'tool'
      ? `Tool result for ${row.tool_name || 'tool'}: ${row.tool_result_json || row.content || ''}`
      : String(row.content || ''),
  };
}

function isLegacyHiddenContextRow(row) {
  return row?.role === 'user' && String(row.content || '').startsWith(LEGACY_HIDDEN_CONTEXT_PREFIX);
}

function normalizedEphemeralMessages(messages) {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter((message) => message && ['system', 'user', 'assistant'].includes(message.role))
    .map((message) => ({
      role: message.role,
      content: String(message.content || ''),
    }))
    .filter((message) => message.content);
}

function providerOptions(options, surface) {
  const rest = { ...(options || {}) };
  delete rest.chatComplete;
  delete rest.providerUserId;
  delete rest.providerChatId;
  delete rest.providerMessageId;
  delete rest.today;
  delete rest.tz;
  delete rest.ephemeralMessages;
  const requestId = rest.requestId;

  return {
    ...rest,
    surface,
    requestId: requestId || 'agent',
    callPurpose: 'parse',
  };
}

function parseArguments(call) {
  try {
    return JSON.parse(call.arguments || '{}');
  } catch {
    return null;
  }
}

function parseAnswer(call) {
  const parsed = answerTool.zodSchema.safeParse(parseArguments(call));
  return parsed.success ? parsed.data.reply : '';
}

function withDateContext(payload, input, options) {
  const tz = inputValue(input, 'tz') || options?.tz || getUserTimezone();
  return {
    ...payload,
    tz,
    today: inputValue(input, 'today') || options?.today || nowInTimezone(tz),
  };
}

function toolResultMessage(name, payload, data) {
  return {
    role: 'user',
    content: `Tool result for ${name}: ${JSON.stringify({ query: payload, data })}`,
  };
}

function normalizeCall(call) {
  const args = parseArguments(call);
  if (!args) return null;
  return normalizeToolPayload(call.name, args);
}

function draftActionsForResult(result) {
  if (!result) return [];
  if (result.tool === 'capture_items') return result.payload;
  if (result.tool === 'create_note') return [{ ...result.payload }];

  const kindByTool = {
    log_workout: 'workout',
    log_expense: 'expense',
    log_meal: 'meal',
    create_task: 'task',
    set_budget: 'budget',
  };
  const kind = kindByTool[result.tool];
  return kind ? [{ kind, ...result.payload }] : [];
}

async function resolveMutationMatch({ toolName, payload, input, options, workspace }) {
  const resolver = EDIT_RESOLVERS[toolName];
  if (!resolver || !payload?.match) return null;
  const workspaceResolver = workspace?.[resolver.name] || resolver;

  const tz = inputValue(input, 'tz') || options?.tz || getUserTimezone();
  const target = await workspaceResolver({
    contains: payload.match.content_contains,
    withinDays: payload.match.recent_within_days,
    date: payload.match.date,
    today: inputValue(input, 'today') || options?.today || nowInTimezone(tz),
    tz,
  });
  if (!target) return { error: 'target_not_found' };

  const fields = { ...payload };
  delete fields.match;
  return {
    action: {
      kind: toolName,
      target_id: target.id,
      ...fields,
    },
  };
}

function createPreviewText(actions) {
  return `Preview ready for ${actions.length} item${actions.length === 1 ? '' : 's'}.`;
}

function looksLikeQuestion(text) {
  const normalized = String(text || '').trim().toLowerCase();
  if (!normalized) return false;
  if (/[?？]\s*$/.test(normalized)) return true;
  return /^(who|what|when|where|why|how|which|do|does|did|is|are|am|can|could|should|would|will)\b/.test(normalized);
}

function looksLikeCaptureIntent(text) {
  const normalized = String(text || '').trim().toLowerCase();
  if (!normalized || looksLikeQuestion(normalized)) return false;
  return /\b(add|create|log|record|remember|remind|note|journal|spent|paid|bought|had|ate|did|ran|walked|workout|task|todo|budget)\b/.test(normalized);
}

function fallbackProviderMessageId(surface, conversationId, input) {
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ surface, conversationId, text: inputText(input) }))
    .digest('hex')
    .slice(0, 16);
  return `${conversationId}:${hash}`;
}

async function stageMutation({ surface, conversationId, input, options, actions, workspace }) {
  if (surface === 'eval') {
    return {
      id: null,
      status: 'eval',
      draft_actions: actions,
    };
  }

  return workspace.createIngestion({
    provider: surface,
    providerUserId: options.providerUserId || surface,
    providerChatId: options.providerChatId || conversationId,
    providerMessageId: options.providerMessageId || options.requestId || fallbackProviderMessageId(surface, conversationId, input),
    rawText: inputText(input),
    draftActions: actions,
  });
}

async function completeStep({
  chatComplete,
  messages,
  options,
  surface,
  toolChoice,
  attachments,
  systemPrompt,
}) {
  return chatComplete({
    system: systemPrompt,
    messages,
    tools: AGENT_TOOLS,
    toolChoice,
    temperature: 0.1,
    maxTokens: 700,
    attachments,
  }, providerOptions(options, surface));
}

function buildSystemPrompt(options = {}) {
  const parts = [parsePrompt.systemPrefix];
  if (options.scope) {
    parts.push(`[Active module: ${options.scope.module}] [Current route: ${options.scope.route}]`);
  }
  return parts.join('\n\n');
}

async function runAgent({
  surface = 'system',
  conversationId,
  input,
  options = {},
} = {}) {
  if (!conversationId) {
    throw new Error('conversationId is required');
  }

  const chatComplete = options.chatComplete || defaultChatComplete;
  const workspace = options.workspace || DEFAULT_WORKSPACE;
  const text = inputText(input);
  const attachments = Array.isArray(inputValue(input, 'attachments')) ? inputValue(input, 'attachments') : [];
  const today = inputValue(input, 'today') || options.today || getLocalDateString();
  const systemPrompt = buildSystemPrompt(options);
  const messages = [];
  messages.push(
    ...(await workspace.loadThread(conversationId)).filter((row) => !isLegacyHiddenContextRow(row)).map(messageFromRow),
    ...normalizedEphemeralMessages(options.ephemeralMessages),
    { role: 'user', content: `${parsePrompt.todaySuffix(today)}\n\n${text}` }
  );
  const calls = [];
  let requiredRetryUsed = false;

  for (let step = 1; step <= MAX_STEPS; step += 1) {
    const stepAttachments = step === 1 ? attachments : [];
    let message = await completeStep({
      chatComplete,
      messages,
      options,
      surface,
      toolChoice: 'auto',
      attachments: stepAttachments,
      systemPrompt,
    });
    let toolCalls = getToolCalls(message);
    calls.push({ step, tool_calls: toolCalls.map((call) => call.name).filter(Boolean) });

    if (!toolCalls.length) {
      if (!requiredRetryUsed && looksLikeCaptureIntent(text)) {
        requiredRetryUsed = true;
        message = await completeStep({
          chatComplete,
          messages,
          options,
          surface,
          toolChoice: 'required',
          attachments: stepAttachments,
          systemPrompt,
        });
        toolCalls = getToolCalls(message);
        calls.push({
          step,
          retry: true,
          tool_calls: toolCalls.map((call) => call.name).filter(Boolean),
        });
        if (toolCalls.length) {
          // Fall through and dispatch the required-tool response below.
        } else {
          return { reply: String(message.content || '').trim() || FALLBACK_REPLY, calls };
        }
      } else {
        return { reply: String(message.content || '').trim() || FALLBACK_REPLY, calls };
      }
    }

    const draftActions = [];

    for (const call of toolCalls) {
      if (call.name === 'answer_query') {
        const reply = parseAnswer(call);
        return { reply: reply || FALLBACK_REPLY, calls };
      }

      if (call.name === 'query_data') {
        const normalized = normalizeCall(call);
        if (!normalized) {
          messages.push(toolResultMessage(call.name, {}, { error: 'Invalid query_data arguments' }));
          continue;
        }

        const query = withDateContext(normalized.payload, input, options);
        const data = await workspace.executeQuery(query);
        messages.push(toolResultMessage(call.name, query, data));
        continue;
      }

      if (call.name === 'search_notes_semantic') {
        const query = parseArguments(call) || {};
        const data = await workspace.executeNotesSemantic(query);
        messages.push(toolResultMessage(call.name, query, data));
        continue;
      }

      if (EDIT_RESOLVERS[call.name]) {
        const normalized = normalizeCall(call);
        if (!normalized) {
          messages.push(toolResultMessage(call.name, parseArguments(call) || {}, { error: 'invalid_arguments' }));
          continue;
        }

        const resolved = await resolveMutationMatch({
          toolName: call.name,
          payload: normalized.payload,
          input,
          options,
          workspace,
        });
        if (resolved?.error) {
          messages.push(toolResultMessage(call.name, normalized.payload, { error: resolved.error }));
          continue;
        }
        draftActions.push(resolved.action);
        continue;
      }

      draftActions.push(...draftActionsForResult(normalizeCall(call)));
    }

    if (draftActions.length) {
      const ingestion = await stageMutation({
        surface,
        conversationId,
        input,
        options,
        actions: draftActions,
        workspace,
      });
      return {
        reply: createPreviewText(draftActions),
        ingestionId: ingestion.id,
        draftActions,
        calls,
      };
    }
  }

  return { reply: FALLBACK_REPLY, calls };
}

module.exports = {
  runAgent,
};
