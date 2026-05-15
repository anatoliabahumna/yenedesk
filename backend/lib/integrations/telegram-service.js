const {
  createIngestion,
  getIngestionById,
  isExpired,
  markIngestionStatus,
  setPreviewMessageId,
  applyIngestion,
} = require('./message-ingestions');
const {
  answerTelegramCallbackQuery,
  buildPreviewKeyboard,
  editTelegramMessageText,
  sendTelegramMessage,
} = require('./telegram-api');
const { assertTelegramConfig } = require('./config');
const { runAgent } = require('../ai/agent');
const { normalizeTelegramInput } = require('./input-normalizer');
const {
  appendMessage,
  getOrCreateConversation,
} = require('../ai/conversations');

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

async function sendAndRememberAssistant(dependencies, conversation, payload) {
  const sent = await dependencies.sendMessage(payload);
  dependencies.appendMessage(conversation.id, {
    role: 'assistant',
    content: payload.text,
  });
  return sent;
}

function hasToolCall(result, name) {
  return (result.calls || []).some((call) => (call.tool_calls || []).includes(name));
}

function userMessageContent(input) {
  const text = String(input?.text || '').trim();
  if (text) return text;
  if ((input?.attachments || []).some((attachment) => attachment.type === 'image')) {
    return '[image attachment]';
  }
  return '';
}

async function handleTelegramMessage(message, dependencies) {
  if (!isAuthorizedUser(message?.from?.id)) {
    return { ignored: true, reason: 'unauthorized' };
  }

  let conversation = null;
  let input = null;

  try {
    input = await dependencies.normalizeInput(message);
    conversation = dependencies.getOrCreateConversation({
      surface: 'telegram',
      externalKey: message.chat.id,
    });
    dependencies.appendMessage(conversation.id, {
      role: 'user',
      content: userMessageContent(input),
    });
    const result = await dependencies.runAgent({
      surface: 'telegram',
      conversationId: conversation.id,
      input,
      options: dependencies.agentOptions(message),
    });

    if (!result.ingestionId) {
      const reply = result.reply || 'I could not complete that request.';
      await sendAndRememberAssistant(dependencies, conversation, {
        chatId: message.chat.id,
        text: reply,
      });
      return hasToolCall(result, 'query_data')
        ? { query: true }
        : { ignored: true, reason: 'conversational' };
    }

    const ingestion = dependencies.getIngestionById(result.ingestionId);
    if (!ingestion) {
      throw new Error(`Agent returned unknown ingestion ${result.ingestionId}`);
    }

    const actions = result.draftActions || ingestion?.draft_actions || [];

    if (ingestion.preview_message_id) {
      return { ignored: true, reason: 'duplicate', ingestionId: ingestion.id };
    }

    const previewText = actions.length ? formatPreviewMessage(actions) : result.reply;
    const previewMessage = await sendAndRememberAssistant(dependencies, conversation, {
      chatId: message.chat.id,
      text: previewText,
      replyMarkup: buildPreviewKeyboard(result.ingestionId),
    });

    dependencies.setPreviewMessageId(result.ingestionId, previewMessage.message_id);

    return { ingestionId: result.ingestionId, status: 'pending' };
  } catch (error) {
    createIngestion({
      provider: 'telegram',
      providerUserId: message.from.id,
      providerChatId: message.chat.id,
      providerMessageId: message.message_id,
      rawText: input?.text || message.text || message.caption || '',
      draftActions: [],
      status: 'failed',
      errorMessage: error.message,
    });

    const errorText = 'The AI parser failed for that message. Nothing was created. Check the backend configuration and try again.';
    await dependencies.sendMessage({
      chatId: message.chat.id,
      text: errorText,
    });
    if (conversation) {
      dependencies.appendMessage(conversation.id, {
        role: 'assistant',
        content: errorText,
      });
    }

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
  const { runAgent: runAgentOverride, ...agentOverrides } = overrides;
  const dependencies = {
    runAgent: runAgentOverride || runAgent,
    normalizeInput: (message) => normalizeTelegramInput(message, agentOverrides),
    agentOptions: (message) => ({
      ...agentOverrides,
      providerUserId: message.from.id,
      providerChatId: message.chat.id,
      providerMessageId: message.message_id,
      requestId: `telegram:${message.chat.id}:${message.message_id}`,
    }),
    sendMessage: (payload) => sendTelegramMessage({ ...payload, options: overrides }),
    editMessageText: (payload) => editTelegramMessageText({ ...payload, options: overrides }),
    answerCallbackQuery: (payload) =>
      answerTelegramCallbackQuery({ ...payload, options: overrides }),
    appendMessage,
    getOrCreateConversation,
    getIngestionById,
    setPreviewMessageId,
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
  parseCallbackData,
};
