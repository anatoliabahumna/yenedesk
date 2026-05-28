const { safeCompare } = require('./session');
const { usePostgresDataBackend } = require('./data-mode');

const MIN_TELEGRAM_WEBHOOK_SECRET_LENGTH = 16;

function isDisabled(value) {
  return ['0', 'false', 'no', 'off'].includes(String(value || '').trim().toLowerCase());
}

function telegramWebhooksEnabled(env = process.env) {
  return !isDisabled(env.TELEGRAM_WEBHOOKS_ENABLED);
}

function getTelegramWebhookSecret(env = process.env) {
  return String(env.TELEGRAM_WEBHOOK_SECRET || '').trim();
}

function telegramWebhookSecretSafetyError(env = process.env) {
  if (!shouldRequireTelegramWebhookSecret(env)) return null;
  const secret = getTelegramWebhookSecret(env);
  if (!secret) {
    return 'TELEGRAM_WEBHOOK_SECRET is required when Telegram webhooks are enabled in production/cloud mode.';
  }
  if (secret.length < MIN_TELEGRAM_WEBHOOK_SECRET_LENGTH) {
    return `TELEGRAM_WEBHOOK_SECRET must be at least ${MIN_TELEGRAM_WEBHOOK_SECRET_LENGTH} characters.`;
  }
  return null;
}

function shouldRequireTelegramWebhookSecret(env = process.env) {
  if (!telegramWebhooksEnabled(env)) return false;
  if (env.NODE_ENV === 'production') return true;
  return usePostgresDataBackend(env);
}

function assertTelegramWebhookSecretConfigured(env = process.env) {
  const error = telegramWebhookSecretSafetyError(env);
  if (error) throw new Error(error);
}

function telegramWebhookSecretPrecheck(req, res, next) {
  if (req.method !== 'POST') return next();
  if (!telegramWebhooksEnabled(process.env)) {
    return res.status(404).json({ error: 'Telegram webhooks are disabled.' });
  }

  const webhookSecret = getTelegramWebhookSecret(process.env);
  if (!webhookSecret) {
    return res.status(503).json({ error: 'Telegram webhook secret is not configured.' });
  }

  const incomingSecret = req.get('X-Telegram-Bot-Api-Secret-Token');
  if (!incomingSecret || !safeCompare(incomingSecret, webhookSecret)) {
    return res.status(401).json({ error: 'Invalid webhook secret' });
  }

  return next();
}

module.exports = {
  assertTelegramWebhookSecretConfigured,
  getTelegramWebhookSecret,
  shouldRequireTelegramWebhookSecret,
  telegramWebhookSecretSafetyError,
  telegramWebhookSecretPrecheck,
  telegramWebhooksEnabled,
};
