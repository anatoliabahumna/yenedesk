// Read-only integrations status for the iOS app + Telegram secret accessors
// for the webhook code path. Editable knobs (model, base URL, etc.) live in
// env vars and (optionally) the app_settings table — see lib/ai/config.js.
//
// Nothing in this file persists secrets, and no GET response includes them.

const { getSetting } = require('../settings-store');
const { getAIStatus, getActiveAIConfig } = require('../ai/config');

function getEnv(name) {
  return String(process.env[name] || '').trim();
}

function hasEnv(name) {
  return Boolean(getEnv(name));
}

function normalizeBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function getResolvedSetting(name) {
  return getSetting(name, getEnv(name));
}

function getTelegramConfig() {
  const botToken = getEnv('TELEGRAM_BOT_TOKEN');
  const allowedUserId = getResolvedSetting('TELEGRAM_ALLOWED_USER_ID').value;
  const webhookSecret = getEnv('TELEGRAM_WEBHOOK_SECRET');
  const appBaseUrl = normalizeBaseUrl(getResolvedSetting('APP_BASE_URL').value);
  return { botToken, allowedUserId, webhookSecret, appBaseUrl };
}

function getTelegramWebhookUrl() {
  const { appBaseUrl } = getTelegramConfig();
  return appBaseUrl ? `${appBaseUrl}/api/integrations/telegram/webhook` : '';
}

function getTelegramStatus() {
  const cfg = getTelegramConfig();
  return {
    configured: Boolean(cfg.botToken && cfg.allowedUserId && cfg.webhookSecret && cfg.appBaseUrl),
    botTokenSet: Boolean(cfg.botToken),
    allowedUserIdSet: Boolean(cfg.allowedUserId),
    webhookSecretSet: Boolean(cfg.webhookSecret),
    appBaseUrlSet: Boolean(cfg.appBaseUrl),
    webhookUrl: getTelegramWebhookUrl() || null,
  };
}

// Returned by GET /api/integrations/status and /config. Strictly read-only —
// designed for the iOS Settings screen to show "configured / missing" without
// exposing secrets or letting the client edit anything important.
function getIntegrationStatus() {
  return {
    ai: getAIStatus(),
    telegram: getTelegramStatus(),
  };
}

function assertTelegramConfig({ requireAppBaseUrl = false } = {}) {
  const config = getTelegramConfig();
  const missing = [];
  if (!config.botToken) missing.push('TELEGRAM_BOT_TOKEN');
  if (!config.allowedUserId) missing.push('TELEGRAM_ALLOWED_USER_ID');
  if (!config.webhookSecret) missing.push('TELEGRAM_WEBHOOK_SECRET');
  if (requireAppBaseUrl && !config.appBaseUrl) missing.push('APP_BASE_URL');
  if (missing.length) {
    const error = new Error(`Telegram integration is not configured. Missing: ${missing.join(', ')}`);
    error.status = 400;
    error.expose = true;
    throw error;
  }
  return config;
}

module.exports = {
  assertTelegramConfig,
  getEnv,
  hasEnv,
  getIntegrationStatus,
  getTelegramConfig,
  getTelegramWebhookUrl,
  normalizeBaseUrl,
  // Re-export for code paths still resolving "the model" via app_settings + env.
  getActiveAIConfig,
};
