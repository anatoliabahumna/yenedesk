const {
  createIngestion,
  getIngestionById,
  isExpired,
  markIngestionStatus,
  setPreviewMessageId,
  applyIngestion,
} = require('./message-ingestions');
const {
  answerWorkspaceQueryWithFireworks,
  parseMessageWithFireworks,
} = require('./ai-workspace');
const { executeQuery } = require('./query-executor');
const {
  formatNaturalQueryFallback,
  formatQueryResponse,
} = require('./response-formatter');
const {
  answerTelegramCallbackQuery,
  buildPreviewKeyboard,
  editTelegramMessageText,
  sendTelegramMessage,
} = require('./telegram-api');
const { assertTelegramConfig, getTelegramConfig } = require('./config');
const { nowInTimezone, getUserTimezone } = require('../dates');
const db = require('../../database');

const RECENT_QUERY_WINDOW_MS = 15 * 60 * 1000;

// Recent-query context survives process restarts (the watchdog restarts
// backend regularly). Stored in SQLite keyed on chat_id; stale rows are
// treated as missing and replaced on write.
function getRecentQueryContext(chatId) {
  const key = String(chatId || '');
  if (!key) return null;

  const row = db
    .prepare(
      `SELECT question, query_json, data_json, answer, updated_at
       FROM telegram_recent_queries WHERE chat_id = ?`,
    )
    .get(key);

  if (!row) return null;

  const updatedAtMs = Date.parse(`${row.updated_at}Z`);
  if (Number.isNaN(updatedAtMs) || Date.now() - updatedAtMs > RECENT_QUERY_WINDOW_MS) {
    db.prepare('DELETE FROM telegram_recent_queries WHERE chat_id = ?').run(key);
    return null;
  }

  try {
    return {
      question: row.question,
      query: JSON.parse(row.query_json),
      data: JSON.parse(row.data_json),
      answer: row.answer,
      updatedAt: updatedAtMs,
    };
  } catch {
    db.prepare('DELETE FROM telegram_recent_queries WHERE chat_id = ?').run(key);
    return null;
  }
}

function rememberQueryContext(chatId, context) {
  const key = String(chatId || '');
  if (!key) return;

  db.prepare(
    `INSERT INTO telegram_recent_queries (chat_id, question, query_json, data_json, answer, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(chat_id) DO UPDATE SET
       question = excluded.question,
       query_json = excluded.query_json,
       data_json = excluded.data_json,
       answer = excluded.answer,
       updated_at = excluded.updated_at`,
  ).run(
    key,
    String(context?.question || ''),
    JSON.stringify(context?.query ?? null),
    JSON.stringify(context?.data ?? null),
    String(context?.answer || ''),
  );
}

function clearRecentQueryContext(chatId) {
  const key = String(chatId || '');
  if (!key) return;
  db.prepare('DELETE FROM telegram_recent_queries WHERE chat_id = ?').run(key);
}

function looksLikeFollowUpQuestion(text) {
  const normalized = String(text || '').trim().toLowerCase();
  if (!normalized) return false;

  const explicitWorkspaceTopic = /\b(reminder|reminders|task|tasks|note|notes|journal|journals|workout|workouts|fitness|expense|expenses|spend|spent|finance|meal|meals)\b/i;
  if (explicitWorkspaceTopic.test(normalized)) {
    return false;
  }

  if (normalized.split(/\s+/).length <= 6) {
    return /^(and\b|what about\b|how about\b|which\b|when\b|what time\b|is it\b|are they\b|do i\b|does it\b|them\b|that\b|those\b|it\b)/i.test(
      normalized,
    );
  }

  return /^(and\b|what about\b|how about\b)/i.test(normalized);
}

function mentionsReminder(text) {
  return /\breminder(s)?\b/i.test(String(text || ''));
}

function mentionsExplicitPeriod(text) {
  return /\b(today|tomorrow|yesterday|this week|this month|all time|all reminders|all of them)\b/i.test(
    String(text || ''),
  );
}

function normalizeQueryPayloadForMessage(text, payload) {
  if (!payload || payload.module !== 'notes' && payload.module !== 'tasks') {
    return payload;
  }

  if (!mentionsReminder(text)) {
    return payload;
  }

  const normalized = {
    ...payload,
    module: 'tasks',
  };

  if (!String(normalized.filter || '').trim()) {
    normalized.filter = 'reminder';
  }

  if (normalized.period === 'this_week' && !mentionsExplicitPeriod(text)) {
    normalized.period = 'all';
  }

  return normalized;
}

function isAuthorizedUser(userId) {
  if (userId === undefined || userId === null) return false;
  const { allowedUserId } = assertTelegramConfig();
  return String(userId) === String(allowedUserId);
}

function formatDueDate(value) {
  if (!value) return 'No due date';

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'No due date';

  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

function formatCurrency(amount) {
  return `$${Number(amount || 0).toFixed(2)}`;
}

function formatDraftAction(action, index) {
  if (action.kind === 'reminder') {
    return `${index}. Reminder: ${action.content} (${formatDueDate(action.due_date)})`;
  }

  if (action.kind === 'note' || action.kind === 'journal') {
    const label = action.kind === 'journal' ? 'Journal' : 'Note';
    const tags = action.tags?.length ? ` #${action.tags.join(' #')}` : '';
    return `${index}. ${label}: ${action.title}${tags}`;
  }

  if (action.kind === 'workout') {
    const parts = [action.type || 'Workout', action.date];
    if (action.duration_minutes) parts.push(`${action.duration_minutes}m`);
    if (action.calories_burned) parts.push(`${action.calories_burned} cal`);
    if (action.steps) parts.push(`${action.steps} steps`);
    return `${index}. Workout: ${parts.join(' · ')}`;
  }

  if (action.kind === 'expense') {
    const kindLabel = action.category_kind === 'income' ? 'Income' : 'Expense';
    const recurrence = action.recurrence_rule ? ` · repeats ${action.recurrence_rule}` : '';
    return `${index}. ${kindLabel}: ${formatCurrency(action.amount)} — ${action.category_name || action.category_hint} (${action.date})${recurrence}`;
  }

  if (action.kind === 'budget') {
    return `${index}. Budget: ${action.category_name} ${formatCurrency(action.amount)}${action.month ? ` (${action.month})` : ''}`;
  }

  if (action.kind === 'meal') {
    const note = action.note ? ` — ${action.note}` : '';
    return `${index}. Meal: ${action.type} on ${action.date}${note}`;
  }

  if (action.kind === 'task') {
    const typeLabel = action.type === 'focus' ? ' [focus]' : '';
    const recurrence = action.recurrence_rule ? ` · repeats ${action.recurrence_rule}` : '';
    return `${index}. Task: ${action.content}${typeLabel}${recurrence}`;
  }

  return `${index}. ${action.kind}: ${action.content || action.title || JSON.stringify(action)}`;
}

function formatPreviewMessage(actions, statusLabel = 'Confirm to save these items.') {
  const lines = ['Preview', ''];

  for (const [index, action] of actions.entries()) {
    lines.push(formatDraftAction(action, index + 1));
  }

  lines.push('', statusLabel);
  return lines.join('\n');
}

function parseCallbackData(value) {
  const [prefix, action, id] = String(value || '').split(':');

  if (prefix !== 'ingestion' || !['confirm', 'cancel'].includes(action) || !/^\d+$/.test(id)) {
    return null;
  }

  return {
    action,
    ingestionId: Number(id),
  };
}

/**
 * Convert a parsed tool result into the draftActions array format used by ingestions.
 */
function normalizeToDraftActions(parseResult) {
  if (Array.isArray(parseResult)) {
    return parseResult.flatMap((result) => normalizeToDraftActions(result));
  }

  if (parseResult.tool === 'capture_items') {
    // payload is already the items array
    return parseResult.payload;
  }

  // Map tool name to action kind
  const kindMap = {
    create_note: null,
    log_workout: 'workout',
    log_expense: 'expense',
    log_meal: 'meal',
    create_task: 'task',
    set_budget: 'budget',
  };

  if (parseResult.tool === 'create_note') {
    return [{ ...parseResult.payload }];
  }

  const kind = kindMap[parseResult.tool];
  if (!kind) return [];

  return [{ kind, ...parseResult.payload }];
}

async function replyTextOnly(message, dependencies) {
  await dependencies.sendMessage({
    chatId: message.chat.id,
    text: 'Text only for now. Send a plain text message and I will turn it into actions or answer questions about your workspace.',
  });
}

async function handleTelegramMessage(message, dependencies) {
  if (!isAuthorizedUser(message?.from?.id)) {
    return { ignored: true, reason: 'unauthorized' };
  }

  if (!message?.text?.trim()) {
    await replyTextOnly(message, dependencies);
    return { ignored: true, reason: 'non_text' };
  }

  try {
    const recentQuery = getRecentQueryContext(message.chat.id);

    if (recentQuery && looksLikeFollowUpQuestion(message.text)) {
      let text;

      try {
        text = await dependencies.answerWorkspaceQuery({
          question: message.text,
          query: recentQuery.query,
          data: recentQuery.data,
          history: {
            previousQuestion: recentQuery.question,
            previousAnswer: recentQuery.answer,
          },
        });
      } catch {
        text = dependencies.formatNaturalQueryFallback(recentQuery.query, recentQuery.data);
      }

      rememberQueryContext(message.chat.id, {
        question: message.text,
        query: recentQuery.query,
        data: recentQuery.data,
        answer: text,
      });

      await dependencies.sendMessage({
        chatId: message.chat.id,
        text,
      });

      return { query: true, module: recentQuery.query.module, followUp: true };
    }

    const parseResult = await dependencies.parseMessage(message.text);
    const parseResults = Array.isArray(parseResult) ? parseResult : [parseResult];
    const firstResult = parseResults[0] || { tool: null, payload: null, isQuery: false };

    // Conversational message — no tool called
    if (parseResults.every((result) => result.tool === null)) {
      const reply = firstResult.textContent || 'I could not turn that into an action. Rephrase it more directly and try again.';
      clearRecentQueryContext(message.chat.id);
      await dependencies.sendMessage({
        chatId: message.chat.id,
        text: reply,
      });
      return { ignored: true, reason: 'conversational' };
    }

    // Query — respond immediately, no confirmation needed
    if (parseResults.length === 1 && firstResult.isQuery) {
      const queryPayload = normalizeQueryPayloadForMessage(message.text, firstResult.payload);
      const timezone = getUserTimezone();
      const queryWithDateContext = {
        ...queryPayload,
        tz: timezone,
        today: nowInTimezone(timezone),
      };
      const data = dependencies.executeQuery(queryWithDateContext);
      let text;

      try {
        text = await dependencies.answerWorkspaceQuery({
          question: message.text,
          query: queryWithDateContext,
          data,
          history: recentQuery
            ? {
                previousQuestion: recentQuery.question,
                previousAnswer: recentQuery.answer,
              }
            : null,
        });
      } catch {
        text = dependencies.formatNaturalQueryFallback(firstResult.payload, data);
      }

      rememberQueryContext(message.chat.id, {
        question: message.text,
        query: queryWithDateContext,
        data,
        answer: text,
      });

      await dependencies.sendMessage({
        chatId: message.chat.id,
        text,
      });
      return { query: true, module: queryWithDateContext.module };
    }

    // Write operation — confirm/cancel flow
    const actions = normalizeToDraftActions(parseResults.filter((result) => !result.isQuery));
    if (!actions.length) {
      clearRecentQueryContext(message.chat.id);
      await dependencies.sendMessage({
        chatId: message.chat.id,
        text: 'I could not turn that into an action. Rephrase it more directly and try again.',
      });
      return { ignored: true, reason: 'no_actions' };
    }

    const ingestion = createIngestion({
      provider: 'telegram',
      providerUserId: message.from.id,
      providerChatId: message.chat.id,
      providerMessageId: message.message_id,
      rawText: message.text,
      draftActions: actions,
    });

    clearRecentQueryContext(message.chat.id);

    if (ingestion.preview_message_id) {
      return { ignored: true, reason: 'duplicate', ingestionId: ingestion.id };
    }

    const previewMessage = await dependencies.sendMessage({
      chatId: message.chat.id,
      text: formatPreviewMessage(actions),
      replyMarkup: buildPreviewKeyboard(ingestion.id),
    });

    setPreviewMessageId(ingestion.id, previewMessage.message_id);

    return { ingestionId: ingestion.id, status: 'pending' };
  } catch (error) {
    clearRecentQueryContext(message.chat.id);
    createIngestion({
      provider: 'telegram',
      providerUserId: message.from.id,
      providerChatId: message.chat.id,
      providerMessageId: message.message_id,
      rawText: message.text,
      draftActions: [],
      status: 'failed',
      errorMessage: error.message,
    });

    await dependencies.sendMessage({
      chatId: message.chat.id,
      text: 'The AI parser failed for that message. Nothing was created. Check the backend configuration and try again.',
    });

    return { ignored: true, reason: 'fireworks_error' };
  }
}

async function finishCallback({
  callbackQuery,
  ingestion,
  nextStatus,
  callbackText,
  footer,
  dependencies,
}) {
  await dependencies.answerCallbackQuery({
    callbackQueryId: callbackQuery.id,
    text: callbackText,
  });

  await dependencies.editMessageText({
    chatId: callbackQuery.message.chat.id,
    messageId: callbackQuery.message.message_id,
    text: formatPreviewMessage(ingestion.draft_actions, footer),
    replyMarkup: { inline_keyboard: [] },
  });

  return nextStatus;
}

async function handleTelegramCallback(callbackQuery, dependencies) {
  if (!isAuthorizedUser(callbackQuery?.from?.id)) {
    await dependencies.answerCallbackQuery({
      callbackQueryId: callbackQuery.id,
      text: 'You are not allowed to use this bot.',
      showAlert: true,
    });
    return { ignored: true, reason: 'unauthorized' };
  }

  const parsed = parseCallbackData(callbackQuery.data);
  if (!parsed) {
    await dependencies.answerCallbackQuery({
      callbackQueryId: callbackQuery.id,
      text: 'Unknown action.',
      showAlert: true,
    });
    return { ignored: true, reason: 'invalid_callback' };
  }

  const ingestion = getIngestionById(parsed.ingestionId);
  if (!ingestion) {
    await dependencies.answerCallbackQuery({
      callbackQueryId: callbackQuery.id,
      text: 'This preview is no longer available.',
      showAlert: true,
    });
    return { ignored: true, reason: 'missing_ingestion' };
  }

  if (isExpired(ingestion) && ingestion.status === 'pending') {
    markIngestionStatus(ingestion.id, 'expired');

    await dependencies.answerCallbackQuery({
      callbackQueryId: callbackQuery.id,
      text: 'This preview expired. Send the message again.',
      showAlert: true,
    });
    return { ignored: true, reason: 'expired' };
  }

  if (ingestion.status !== 'pending') {
    await dependencies.answerCallbackQuery({
      callbackQueryId: callbackQuery.id,
      text: `This preview is already ${ingestion.status}.`,
      showAlert: true,
    });
    return { ignored: true, reason: 'already_handled' };
  }

  if (parsed.action === 'cancel') {
    const cancelled = markIngestionStatus(ingestion.id, 'cancelled');

    return finishCallback({
      callbackQuery,
      ingestion: cancelled,
      nextStatus: 'cancelled',
      callbackText: 'Cancelled. Nothing was created.',
      footer: 'Cancelled. Nothing was created.',
      dependencies,
    });
  }

  try {
    const result = applyIngestion(ingestion.id);

    return finishCallback({
      callbackQuery,
      ingestion: result.ingestion,
      nextStatus: 'applied',
      callbackText: 'Saved.',
      footer: 'Saved to the workspace.',
      dependencies,
    });
  } catch (error) {
    const failed = markIngestionStatus(ingestion.id, 'failed', error.message);

    await dependencies.answerCallbackQuery({
      callbackQueryId: callbackQuery.id,
      text: 'Save failed. Nothing was created.',
      showAlert: true,
    });

    await dependencies.editMessageText({
      chatId: callbackQuery.message.chat.id,
      messageId: callbackQuery.message.message_id,
      text: formatPreviewMessage(failed.draft_actions, 'Save failed. Check the backend logs.'),
      replyMarkup: { inline_keyboard: [] },
    });

    return { ignored: true, reason: 'apply_failed' };
  }
}

async function handleTelegramUpdate(update, overrides = {}) {
  const dependencies = {
    parseMessage: (text) => parseMessageWithFireworks(text, overrides),
    answerWorkspaceQuery: ({ question, query, data, history }) =>
      answerWorkspaceQueryWithFireworks({ question, query, data, history }, overrides),
    sendMessage: (payload) => sendTelegramMessage({ ...payload, options: overrides }),
    editMessageText: (payload) => editTelegramMessageText({ ...payload, options: overrides }),
    answerCallbackQuery: (payload) =>
      answerTelegramCallbackQuery({ ...payload, options: overrides }),
    executeQuery,
    formatNaturalQueryFallback,
    formatQueryResponse,
  };

  if (update.message) {
    return handleTelegramMessage(update.message, dependencies);
  }

  if (update.callback_query) {
    return handleTelegramCallback(update.callback_query, dependencies);
  }

  return { ignored: true, reason: 'unsupported_update' };
}

module.exports = {
  formatDraftAction,
  formatPreviewMessage,
  handleTelegramUpdate,
  isAuthorizedUser,
  normalizeQueryPayloadForMessage,
  normalizeToDraftActions,
  parseCallbackData,
};
