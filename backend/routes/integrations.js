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
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { asyncRoute } = require('../lib/http-errors');
const {
  getIntegrationStatus,
  assertTelegramConfig,
  getTelegramWebhookUrl,
} = require('../lib/integrations/config');
const { handleTelegramUpdate } = require('../lib/integrations/telegram-service');
const { getTelegramWebhookInfo } = require('../lib/integrations/telegram-api');
const { safeCompare } = require('../lib/session');
const { checkTelegramUpdateRateLimit } = require('../lib/telegram-update-rate-limit');
const { logger } = require('../lib/logger');
const {
  deleteUserAISecret,
  deleteUserTelegramSecret,
  getUserAIStatus,
  getUserTelegramStatus,
  ownerIdFromRequest,
  saveUserAISecret,
  saveUserTelegramSecret,
} = require('../lib/user-secrets');

const router = express.Router();
const telegramWebhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: { error: 'Too many Telegram webhook requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const aiKeySchema = z.object({
  provider: z.enum(['openai', 'anthropic', 'gemini']),
  apiKey: z.string().trim().min(1),
  model: z.string().trim().optional(),
  baseURL: z.string().trim().url().optional(),
});

const telegramKeySchema = z.object({
  botToken: z.string().trim().min(1),
  botUsername: z.string().trim().optional(),
});

router.get('/status', (req, res) => {
  const ownerId = ownerIdFromRequest(req);
  res.json({
    ...getIntegrationStatus(),
    user: {
      ai: getUserAIStatus(ownerId),
      telegram: getUserTelegramStatus(ownerId),
    },
  });
});

router.put('/ai/key', (req, res) => {
  const parsed = aiKeySchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid AI key settings.' });
  }
  const ownerId = ownerIdFromRequest(req);
  saveUserAISecret(ownerId, parsed.data);
  return res.json({ ai: getUserAIStatus(ownerId) });
});

router.delete('/ai/key', (req, res) => {
  deleteUserAISecret(ownerIdFromRequest(req));
  return res.status(204).send();
});

router.put('/telegram/key', (req, res) => {
  const parsed = telegramKeySchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid Telegram key settings.' });
  }
  const ownerId = ownerIdFromRequest(req);
  saveUserTelegramSecret(ownerId, parsed.data);
  return res.json({ telegram: getUserTelegramStatus(ownerId) });
});

router.delete('/telegram/key', (req, res) => {
  deleteUserTelegramSecret(ownerIdFromRequest(req));
  return res.status(204).send();
});

router.get('/telegram/webhook', asyncRoute(async (_req, res) => {
  const webhookInfo = await getTelegramWebhookInfo().catch(() => null);
  return res.json({
    webhookUrl: getTelegramWebhookUrl() || null,
    webhookInfo,
  });
}));

router.post('/telegram/webhook', telegramWebhookLimiter, asyncRoute(async (req, res) => {
  const { webhookSecret } = assertTelegramConfig();
  const incomingSecret = req.get('X-Telegram-Bot-Api-Secret-Token');

  if (!incomingSecret || !safeCompare(incomingSecret, webhookSecret)) {
    return res.status(401).json({ error: 'Invalid webhook secret' });
  }

  const identityLimit = checkTelegramUpdateRateLimit(req.body);
  if (!identityLimit.allowed) {
    const retryAfterSeconds = identityLimit.retryAfterSeconds || 60;
    res.set('Retry-After', String(retryAfterSeconds));
    (req.logger || logger).warn({
      scope: identityLimit.scope,
      key_hash: identityLimit.keyHash,
      retry_after_seconds: retryAfterSeconds,
    }, 'telegram webhook identity rate limit exceeded');
    return res.status(429).json({ error: 'Too many Telegram webhook requests. Please try again later.' });
  }

  await handleTelegramUpdate(req.body);
  return res.json({ ok: true });
}));

module.exports = router;
