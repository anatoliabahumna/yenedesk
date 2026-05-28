const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildCallbackData,
  parseCallbackData,
} = require('../lib/integrations/telegram-callbacks');

test('Telegram callback data requires a valid HMAC', () => {
  const signed = buildCallbackData('confirm', 42, 'webhook-secret');

  assert.deepEqual(parseCallbackData(signed, 'webhook-secret'), {
    action: 'confirm',
    ingestionId: 42,
  });
  assert.equal(parseCallbackData('ingestion:confirm:42', 'webhook-secret'), null);
  assert.equal(parseCallbackData(signed.replace(/.$/, 'x'), 'webhook-secret'), null);
  assert.equal(parseCallbackData(signed, 'different-secret'), null);
});
