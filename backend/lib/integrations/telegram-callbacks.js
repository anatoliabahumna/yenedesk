const crypto = require('node:crypto');
const { safeCompare } = require('../session');

function callbackMac(action, ingestionId, secret) {
  return crypto
    .createHmac('sha256', String(secret))
    .update(`ingestion:${action}:${ingestionId}`)
    .digest('base64url')
    .slice(0, 16);
}

function buildCallbackData(action, ingestionId, secret) {
  if (!secret) {
    throw new Error('TELEGRAM_WEBHOOK_SECRET is required to sign callback data.');
  }
  if (!['confirm', 'cancel'].includes(action) || !/^\d+$/.test(String(ingestionId))) {
    throw new Error('Invalid Telegram callback action.');
  }
  return `ingestion:${action}:${ingestionId}:${callbackMac(action, ingestionId, secret)}`;
}

function parseCallbackData(value, secret) {
  const [prefix, action, id, mac] = String(value || '').split(':');
  if (prefix !== 'ingestion' || !['confirm', 'cancel'].includes(action) || !/^\d+$/.test(id) || !mac || !secret) {
    return null;
  }
  const expected = callbackMac(action, id, secret);
  if (!safeCompare(mac, expected)) return null;
  return { action, ingestionId: Number(id) };
}

module.exports = {
  buildCallbackData,
  parseCallbackData,
};
