const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTestApp } = require('./helpers/test-app');

function createReleaseFixture() {
  const releaseRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yenedesk-release-'));
  const sharedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yenedesk-shared-'));

  fs.mkdirSync(path.join(releaseRoot, 'backend'), { recursive: true });
  fs.mkdirSync(path.join(releaseRoot, 'frontend', 'dist'), { recursive: true });
  fs.writeFileSync(path.join(releaseRoot, 'backend', 'server.js'), 'module.exports = {};');
  fs.writeFileSync(path.join(releaseRoot, 'frontend', 'dist', 'index.html'), '<!doctype html>');
  fs.writeFileSync(path.join(sharedDir, 'backend.env'), 'NODE_ENV=production\n');

  return {
    releaseRoot,
    sharedEnvPath: path.join(sharedDir, 'backend.env'),
    cleanup() {
      fs.rmSync(releaseRoot, { recursive: true, force: true });
      fs.rmSync(sharedDir, { recursive: true, force: true });
    },
  };
}

test('GET /api/ready returns ok when release and integrations are configured', async () => {
  const fixture = createReleaseFixture();
  const context = createTestApp({
    env: {
      NODE_ENV: 'production',
      ADMIN_PASSWORD: 'correct horse battery staple',
      SESSION_SECRET: 'super-secret-session',
      FIREWORKS_API_KEY: 'fw_test',
      AI_PROVIDER: 'fireworks',
      AI_MODEL: 'accounts/fireworks/routers/kimi-k2p5-turbo',
      TELEGRAM_BOT_TOKEN: '12345:token',
      TELEGRAM_ALLOWED_USER_ID: '12345',
      TELEGRAM_WEBHOOK_SECRET: 'telegram-secret',
      APP_BASE_URL: 'https://bot.example.com',
      RELEASE_ROOT: fixture.releaseRoot,
      SHARED_ENV_PATH: fixture.sharedEnvPath,
    },
  });

  try {
    const response = await context.request.get('/api/ready');

    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'ok');
    assert.equal(response.body.checks.db.status, 'ok');
    assert.equal(response.body.checks.sessionAuth.status, 'ok');
    assert.equal(response.body.checks.ai.status, 'ok');
    assert.equal(response.body.checks.telegram.status, 'ok');
    assert.equal(response.body.checks.release.status, 'ok');
  } finally {
    fixture.cleanup();
    context.cleanup();
  }
});

test('GET /api/ready returns 503 with failing checks when production config is incomplete', async () => {
  const fixture = createReleaseFixture();
  const context = createTestApp({
    env: {
      NODE_ENV: 'production',
      RELEASE_ROOT: fixture.releaseRoot,
      SHARED_ENV_PATH: fixture.sharedEnvPath,
      ADMIN_PASSWORD: '',
      SESSION_SECRET: '',
      FIREWORKS_API_KEY: '',
      AI_PROVIDER: 'fireworks',
      AI_MODEL: '',
      TELEGRAM_BOT_TOKEN: '',
      TELEGRAM_ALLOWED_USER_ID: '',
      TELEGRAM_WEBHOOK_SECRET: '',
      APP_BASE_URL: '',
    },
  });

  try {
    const response = await context.request.get('/api/ready');

    assert.equal(response.status, 503);
    assert.equal(response.body.status, 'error');
    assert.equal(response.body.checks.db.status, 'ok');
    assert.equal(response.body.checks.sessionAuth.status, 'error');
    assert.equal(response.body.checks.ai.status, 'error');
    assert.equal(response.body.checks.telegram.status, 'error');
    assert.equal(response.body.checks.release.status, 'ok');
  } finally {
    fixture.cleanup();
    context.cleanup();
  }
});
