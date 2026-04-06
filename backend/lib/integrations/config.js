const { getSetting } = require('../settings-store');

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

function getFireworksConfig() {
  const apiKey = {
    value: getEnv('FIREWORKS_API_KEY'),
    source: hasEnv('FIREWORKS_API_KEY') ? 'env' : 'missing',
  };
  const model = getResolvedSetting('FIREWORKS_MODEL');

  return {
    apiKey: apiKey.value,
    model: model.value,
    sources: {
      apiKey: apiKey.source,
      model: model.source,
    },
  };
}

function getTelegramConfig() {
  const botToken = {
    value: getEnv('TELEGRAM_BOT_TOKEN'),
    source: hasEnv('TELEGRAM_BOT_TOKEN') ? 'env' : 'missing',
  };
  const allowedUserId = getResolvedSetting('TELEGRAM_ALLOWED_USER_ID');
  const webhookSecret = {
    value: getEnv('TELEGRAM_WEBHOOK_SECRET'),
    source: hasEnv('TELEGRAM_WEBHOOK_SECRET') ? 'env' : 'missing',
  };
  const appBaseUrl = getResolvedSetting('APP_BASE_URL');

  return {
    botToken: botToken.value,
    allowedUserId: allowedUserId.value,
    webhookSecret: webhookSecret.value,
    appBaseUrl: normalizeBaseUrl(appBaseUrl.value),
    sources: {
      botToken: botToken.source,
      allowedUserId: allowedUserId.source,
      webhookSecret: webhookSecret.source,
      appBaseUrl: appBaseUrl.source,
    },
  };
}

function getTelegramWebhookUrl() {
  const { appBaseUrl } = getTelegramConfig();
  return appBaseUrl ? `${appBaseUrl}/api/integrations/telegram/webhook` : '';
}

function getIntegrationStatus() {
  const fireworks = getFireworksConfig();
  const telegram = getTelegramConfig();

  return {
    fireworks: {
      configured: Boolean(fireworks.apiKey && fireworks.model),
      apiKeySet: Boolean(fireworks.apiKey),
      modelSet: Boolean(fireworks.model),
      model: fireworks.model || null,
      sources: fireworks.sources,
    },
    telegram: {
      configured: Boolean(
        telegram.botToken &&
          telegram.allowedUserId &&
          telegram.webhookSecret &&
          telegram.appBaseUrl,
      ),
      botTokenSet: Boolean(telegram.botToken),
      allowedUserIdSet: Boolean(telegram.allowedUserId),
      webhookSecretSet: Boolean(telegram.webhookSecret),
      appBaseUrlSet: Boolean(telegram.appBaseUrl),
      webhookUrl: getTelegramWebhookUrl() || null,
      appBaseUrl: telegram.appBaseUrl || null,
      sources: telegram.sources,
    },
  };
}

function getIntegrationConfigForUi() {
  const status = getIntegrationStatus();
  const fireworks = getFireworksConfig();
  const telegram = getTelegramConfig();

  return {
    fireworks: {
      model: fireworks.model,
      ...status.fireworks,
    },
    telegram: {
      allowedUserId: telegram.allowedUserId,
      appBaseUrl: telegram.appBaseUrl,
      ...status.telegram,
    },
  };
}

function assertFireworksConfig() {
  const config = getFireworksConfig();

  if (!config.apiKey || !config.model) {
    const error = new Error('Fireworks integration is not configured. Set FIREWORKS_API_KEY and FIREWORKS_MODEL.');
    error.status = 400;
    error.expose = true;
    throw error;
  }

  return config;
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
  assertFireworksConfig,
  assertTelegramConfig,
  getEnv,
  getIntegrationConfigForUi,
  getFireworksConfig,
  getIntegrationStatus,
  getTelegramConfig,
  getTelegramWebhookUrl,
  hasEnv,
  normalizeBaseUrl,
};
