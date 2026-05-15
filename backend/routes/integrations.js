// Integrations routes.
//
// What's exposed to the iOS app:
//   GET  /api/integrations/status       — read-only AI + Telegram status
//   GET  /api/integrations/telegram/webhook — webhook info (read-only)
//
// What's exposed to Telegram itself:
//   POST /api/integrations/telegram/webhook — Telegram bot webhook receiver
//
// Admin operations (set/delete webhook, edit allowed user ID, change app base
// URL) are intentionally NOT exposed as HTTP endpoints. Use the CLI scripts in
// scripts/ for those. Anything that mutates server config or rotates a webhook
// shouldn't be one tap away on a phone.

const express = require('express');
const { asyncRoute } = require('../lib/http-errors');
const {
  getIntegrationStatus,
  assertTelegramConfig,
  getTelegramWebhookUrl,
} = require('../lib/integrations/config');
const { handleTelegramUpdate } = require('../lib/integrations/telegram-service');
const { getTelegramWebhookInfo } = require('../lib/integrations/telegram-api');
const { safeCompare } = require('../lib/session');

const router = express.Router();

router.get('/status', (_req, res) => {
  res.json(getIntegrationStatus());
});

router.get('/telegram/webhook', asyncRoute(async (_req, res) => {
  const webhookInfo = await getTelegramWebhookInfo().catch(() => null);
  return res.json({
    webhookUrl: getTelegramWebhookUrl() || null,
    webhookInfo,
  });
}));

router.post('/telegram/webhook', asyncRoute(async (req, res) => {
  const { webhookSecret } = assertTelegramConfig();
  const incomingSecret = req.get('X-Telegram-Bot-Api-Secret-Token');

  if (!incomingSecret || !safeCompare(incomingSecret, webhookSecret)) {
    return res.status(401).json({ error: 'Invalid webhook secret' });
  }

  await handleTelegramUpdate(req.body);
  return res.json({ ok: true });
}));

module.exports = router;
