const test = require('node:test');
const assert = require('node:assert/strict');

test('assertCloudDataModeSafety refuses production Supabase without DATABASE_URL', () => {
  const { assertCloudDataModeSafety } = require('../lib/data-mode');
  assert.throws(
    () => assertCloudDataModeSafety({
      NODE_ENV: 'production',
      AUTH_PROVIDER: 'supabase',
      DATA_BACKEND: '',
      DATABASE_URL: '',
    }),
    /DATABASE_URL is required/,
  );
});

test('assertCloudDataModeSafety accepts explicit Postgres cloud mode with DATABASE_URL', () => {
  const { assertCloudDataModeSafety, usePostgresDataBackend } = require('../lib/data-mode');
  const env = {
    NODE_ENV: 'production',
    AUTH_PROVIDER: 'supabase',
    DATA_BACKEND: 'postgres',
    DATABASE_URL: 'postgresql://yenedesk_api:secret@example.test/postgres',
  };
  assert.doesNotThrow(() => assertCloudDataModeSafety(env));
  assert.equal(usePostgresDataBackend(env), true);
});

test('telegramWebhookSecretPrecheck rejects missing and wrong secrets before route handling', () => {
  const {
    assertTelegramWebhookSecretConfigured,
    telegramWebhookSecretPrecheck,
  } = require('../lib/telegram-webhook-secret');
  const originalSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const originalEnabled = process.env.TELEGRAM_WEBHOOKS_ENABLED;
  try {
    assert.throws(
      () => assertTelegramWebhookSecretConfigured({
        NODE_ENV: 'production',
        TELEGRAM_WEBHOOKS_ENABLED: '1',
        TELEGRAM_WEBHOOK_SECRET: 'short',
      }),
      /at least 16 characters/,
    );

    delete process.env.TELEGRAM_WEBHOOKS_ENABLED;
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    let statusCode;
    let body;
    const res = {
      status(code) {
        statusCode = code;
        return res;
      },
      json(payload) {
        body = payload;
      },
    };
    const req = { method: 'POST', get: () => undefined };
    telegramWebhookSecretPrecheck(req, res, () => {
      throw new Error('precheck should not pass without a configured secret');
    });
    assert.equal(statusCode, 503);
    assert.deepEqual(body, { error: 'Telegram webhook secret is not configured.' });

    process.env.TELEGRAM_WEBHOOK_SECRET = 'correct-secret-for-test';
    telegramWebhookSecretPrecheck(req, res, () => {
      throw new Error('precheck should not pass with a missing request secret');
    });
    assert.equal(statusCode, 401);
    assert.deepEqual(body, { error: 'Invalid webhook secret' });

    let passed = false;
    telegramWebhookSecretPrecheck({ method: 'POST', get: () => 'correct-secret-for-test' }, res, () => {
      passed = true;
    });
    assert.equal(passed, true);
  } finally {
    if (originalSecret === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET;
    else process.env.TELEGRAM_WEBHOOK_SECRET = originalSecret;
    if (originalEnabled === undefined) delete process.env.TELEGRAM_WEBHOOKS_ENABLED;
    else process.env.TELEGRAM_WEBHOOKS_ENABLED = originalEnabled;
  }
});
