const { getTelegramConfig, getTelegramWebhookUrl } = require('./config');
const { fetchWithTimeout } = require('../http-client');

function createTelegramApiError(message, status = 502) {
  const error = new Error(message);
  error.status = status;
  error.expose = true;
  return error;
}

async function telegramRequest(method, payload = {}, options = {}) {
  const fetchImpl = options.fetchImpl || fetchWithTimeout;
  const token = options.token || getTelegramConfig().botToken;

  if (!token) {
    throw createTelegramApiError('Telegram bot token is not configured.', 400);
  }

  const response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  }, {
    timeoutMs: 10000,
  });

  if (!response.ok) {
    throw createTelegramApiError('Telegram API request failed.');
  }

  const data = await response.json();
  if (!data.ok) {
    throw createTelegramApiError('Telegram API request failed.');
  }

  return data.result;
}

function sendTelegramMessage({
  chatId,
  text,
  replyMarkup,
  options = {},
}) {
  return telegramRequest(
    'sendMessage',
    {
      chat_id: chatId,
      text,
      reply_markup: replyMarkup,
    },
    options,
  );
}

function editTelegramMessageText({
  chatId,
  messageId,
  text,
  replyMarkup,
  options = {},
}) {
  return telegramRequest(
    'editMessageText',
    {
      chat_id: chatId,
      message_id: messageId,
      text,
      reply_markup: replyMarkup,
    },
    options,
  );
}

function answerTelegramCallbackQuery({
  callbackQueryId,
  text,
  showAlert = false,
  options = {},
}) {
  return telegramRequest(
    'answerCallbackQuery',
    {
      callback_query_id: callbackQueryId,
      text,
      show_alert: showAlert,
    },
    options,
  );
}

function getTelegramUpdates({ offset = 0, timeout = 25, options = {} }) {
  return telegramRequest(
    'getUpdates',
    {
      offset,
      timeout,
      allowed_updates: ['message', 'callback_query'],
    },
    options,
  );
}

function getTelegramFile(fileId, options = {}) {
  return telegramRequest(
    'getFile',
    {
      file_id: fileId,
    },
    options,
  );
}

function encodeTelegramFilePath(filePath) {
  return String(filePath).split('/').map((part) => encodeURIComponent(part)).join('/');
}

async function downloadTelegramFile(file, options = {}) {
  const filePath = file?.file_path;
  if (!filePath) {
    throw createTelegramApiError('Telegram file path is missing.', 400);
  }

  const fetchImpl = options.fetchImpl || fetchWithTimeout;
  const token = options.token || getTelegramConfig().botToken;
  if (!token) {
    throw createTelegramApiError('Telegram bot token is not configured.', 400);
  }

  const response = await fetchImpl(
    `https://api.telegram.org/file/bot${token}/${encodeTelegramFilePath(filePath)}`,
    {},
    { timeoutMs: 10000 },
  );

  if (!response.ok) {
    throw createTelegramApiError('Telegram file download failed.');
  }

  return Buffer.from(await response.arrayBuffer());
}

function setTelegramWebhook(options = {}) {
  const config = getTelegramConfig();
  const url = options.url || getTelegramWebhookUrl();
  const secretToken = options.secretToken || config.webhookSecret;
  const missing = [];

  if (!url) missing.push('APP_BASE_URL');
  if (!secretToken) missing.push('TELEGRAM_WEBHOOK_SECRET');
  if (missing.length) {
    const error = new Error(`Telegram webhook is not configured. Missing: ${missing.join(', ')}`);
    error.status = 400;
    error.expose = true;
    throw error;
  }

  return telegramRequest(
    'setWebhook',
    {
      url,
      secret_token: secretToken,
      allowed_updates: ['message', 'callback_query'],
    },
    options,
  );
}

function deleteTelegramWebhook(options = {}) {
  return telegramRequest(
    'deleteWebhook',
    {
      drop_pending_updates: Boolean(options.dropPendingUpdates),
    },
    options,
  );
}

function getTelegramWebhookInfo(options = {}) {
  return telegramRequest('getWebhookInfo', {}, options);
}

function buildPreviewKeyboard(ingestionId) {
  return {
    inline_keyboard: [
      [
        {
          text: 'Confirm',
          callback_data: `ingestion:confirm:${ingestionId}`,
        },
        {
          text: 'Cancel',
          callback_data: `ingestion:cancel:${ingestionId}`,
        },
      ],
    ],
  };
}

module.exports = {
  answerTelegramCallbackQuery,
  buildPreviewKeyboard,
  deleteTelegramWebhook,
  downloadTelegramFile,
  editTelegramMessageText,
  getTelegramFile,
  getTelegramUpdates,
  getTelegramWebhookInfo,
  getTelegramWebhookUrl,
  sendTelegramMessage,
  setTelegramWebhook,
  telegramRequest,
};
