const express = require('express');
const {
  getIntegrationStatus,
  getIntegrationConfigForUi,
  assertTelegramConfig,
  getTelegramWebhookUrl,
  normalizeBaseUrl,
} = require('../lib/integrations/config');
const { handleTelegramUpdate } = require('../lib/integrations/telegram-service');
const {
  setTelegramWebhook,
  deleteTelegramWebhook,
  getTelegramWebhookInfo,
} = require('../lib/integrations/telegram-api');
const { saveSettings } = require('../lib/settings-store');

const router = express.Router();

function getObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value;
}

function readStringField(source, key, fallback, maxLength) {
  if (!Object.prototype.hasOwnProperty.call(source, key)) {
    return fallback;
  }

  const normalized = String(source[key] ?? '').trim();
  if (normalized.length > maxLength) {
    const error = new Error(`${key} is too long.`);
    error.status = 400;
    throw error;
  }

  return normalized;
}

router.get('/status', (_req, res) => {
  res.json(getIntegrationStatus());
});

router.get('/config', (_req, res) => {
  res.json(getIntegrationConfigForUi());
});

router.put('/config', (req, res) => {
  try {
    const rawBody =
      typeof req.body === 'string'
        ? JSON.parse(req.body || '{}')
        : getObject(req.body);
    const currentConfig = getIntegrationConfigForUi();
    const fireworks = getObject(rawBody.fireworks);
    const telegram = getObject(rawBody.telegram);

    const nextFireworksApiKey = readStringField(
      fireworks,
      'apiKey',
      currentConfig.fireworks.apiKey || '',
      500,
    );
    const nextFireworksModel = readStringField(
      fireworks,
      'model',
      currentConfig.fireworks.model || '',
      200,
    );
    const nextBotToken = readStringField(
      telegram,
      'botToken',
      currentConfig.telegram.botToken || '',
      200,
    );
    const nextAllowedUserId = readStringField(
      telegram,
      'allowedUserId',
      currentConfig.telegram.allowedUserId || '',
      100,
    );
    const nextWebhookSecret = readStringField(
      telegram,
      'webhookSecret',
      currentConfig.telegram.webhookSecret || '',
      200,
    );
    const normalizedAppBaseUrl = normalizeBaseUrl(
      readStringField(
        telegram,
        'appBaseUrl',
        currentConfig.telegram.appBaseUrl || '',
        500,
      ),
    );

    if (normalizedAppBaseUrl) {
      try {
        const url = new URL(normalizedAppBaseUrl);
        if (!['http:', 'https:'].includes(url.protocol)) {
          throw new Error('unsupported');
        }
      } catch {
        return res.status(400).json({ error: 'App base URL must be a valid http or https URL.' });
      }
    }

    saveSettings({
      FIREWORKS_API_KEY: nextFireworksApiKey,
      FIREWORKS_MODEL: nextFireworksModel,
      TELEGRAM_BOT_TOKEN: nextBotToken,
      TELEGRAM_ALLOWED_USER_ID: nextAllowedUserId,
      TELEGRAM_WEBHOOK_SECRET: nextWebhookSecret,
      APP_BASE_URL: normalizedAppBaseUrl,
    });

    return res.json(getIntegrationConfigForUi());
  } catch (error) {
    const status = error.status || 400;
    return res.status(status).json({
      error: status === 400 ? error.message || 'Invalid integration configuration payload.' : 'Failed to save integration settings.',
    });
  }
});

router.get('/telegram/webhook', async (_req, res) => {
  try {
    const webhookInfo = await getTelegramWebhookInfo();
    return res.json({
      webhookUrl: getTelegramWebhookUrl() || null,
      webhookInfo,
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.post('/telegram/webhook/set', async (_req, res) => {
  try {
    await setTelegramWebhook();
    const webhookInfo = await getTelegramWebhookInfo();

    return res.json({
      ok: true,
      webhookUrl: getTelegramWebhookUrl(),
      webhookInfo,
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.delete('/telegram/webhook', async (_req, res) => {
  try {
    await deleteTelegramWebhook({ dropPendingUpdates: false });
    const webhookInfo = await getTelegramWebhookInfo();

    return res.json({
      ok: true,
      webhookUrl: getTelegramWebhookUrl() || null,
      webhookInfo,
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.post('/telegram/webhook', async (req, res) => {
  try {
    const { webhookSecret } = assertTelegramConfig();
    const incomingSecret = req.get('X-Telegram-Bot-Api-Secret-Token');

    if (!incomingSecret || incomingSecret !== webhookSecret) {
      return res.status(401).json({ error: 'Invalid webhook secret' });
    }

    await handleTelegramUpdate(req.body);
    return res.json({ ok: true });
  } catch (error) {
    console.error('Telegram webhook handling failed:', error);
    return res.status(500).json({ error: error.message });
  }
});

module.exports = router;
