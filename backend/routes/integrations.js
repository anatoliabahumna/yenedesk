const express = require('express');
const { asyncRoute } = require('../lib/http-errors');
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
const { validate } = require('../validators/middleware');
const { updateIntegrationConfigSchema } = require('../validators/integrations');

const router = express.Router();

router.get('/status', (_req, res) => {
  res.json(getIntegrationStatus());
});

router.get('/config', (_req, res) => {
  res.json(getIntegrationConfigForUi());
});

router.put('/config', validate(updateIntegrationConfigSchema), (req, res) => {
  const { fireworks = {}, telegram = {} } = req.body;

  if (
    fireworks.apiKey !== undefined ||
    fireworks.clearApiKey ||
    telegram.botToken !== undefined ||
    telegram.clearBotToken ||
    telegram.webhookSecret !== undefined ||
    telegram.clearWebhookSecret
  ) {
    return res.status(400).json({
      error: 'Secrets can only be configured through backend environment variables.',
    });
  }

  const updates = {};

  if (fireworks.model !== undefined) {
    updates.FIREWORKS_MODEL = fireworks.model;
  }

  if (telegram.allowedUserId !== undefined) {
    updates.TELEGRAM_ALLOWED_USER_ID = telegram.allowedUserId;
  }

  if (telegram.appBaseUrl !== undefined) {
    updates.APP_BASE_URL = normalizeBaseUrl(telegram.appBaseUrl);
  }

  if (Object.keys(updates).length > 0) {
    saveSettings(updates);
  }

  return res.json(getIntegrationConfigForUi());
});

router.get('/telegram/webhook', asyncRoute(async (_req, res) => {
  const webhookInfo = await getTelegramWebhookInfo();
  return res.json({
    webhookUrl: getTelegramWebhookUrl() || null,
    webhookInfo,
  });
}));

router.post('/telegram/webhook/set', asyncRoute(async (_req, res) => {
  await setTelegramWebhook();
  const webhookInfo = await getTelegramWebhookInfo();

  return res.json({
    ok: true,
    webhookUrl: getTelegramWebhookUrl(),
    webhookInfo,
  });
}));

router.delete('/telegram/webhook', asyncRoute(async (_req, res) => {
  await deleteTelegramWebhook({ dropPendingUpdates: false });
  const webhookInfo = await getTelegramWebhookInfo();

  return res.json({
    ok: true,
    webhookUrl: getTelegramWebhookUrl() || null,
    webhookInfo,
  });
}));

router.post('/telegram/webhook', asyncRoute(async (req, res) => {
  const { webhookSecret } = assertTelegramConfig();
  const incomingSecret = req.get('X-Telegram-Bot-Api-Secret-Token');

  if (!incomingSecret || incomingSecret !== webhookSecret) {
    return res.status(401).json({ error: 'Invalid webhook secret' });
  }

  await handleTelegramUpdate(req.body);
  return res.json({ ok: true });
}));

module.exports = router;
