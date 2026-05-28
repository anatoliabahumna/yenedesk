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

const backendRoot = path.resolve(__dirname, '..');

function clearReadinessModules() {
  for (const cacheKey of Object.keys(require.cache)) {
    if (cacheKey.startsWith(backendRoot) && !cacheKey.includes(`${path.sep}tests${path.sep}`)) {
      delete require.cache[cacheKey];
    }
  }
}

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports,
  };
}

function loadReadinessWithMocks(env = {}, { latestAppliedMigration = '20260528101000_deleted_accounts_tombstone' } = {}) {
  const previousEnv = new Map();
  for (const [key, value] of Object.entries(env)) {
    previousEnv.set(key, Object.prototype.hasOwnProperty.call(process.env, key) ? process.env[key] : undefined);
    if (value === undefined) delete process.env[key];
    else process.env[key] = String(value);
  }

  clearReadinessModules();
  installMock('../database', { prepare: () => ({ get: () => ({ ok: 1 }) }) });
  installMock('../lib/data-mode', { usePostgresDataBackend: () => true });
  installMock('../lib/postgres', {
    expectedDatabaseApiRole: () => 'yenedesk_api',
    ping: async () => true,
    assertDatabaseRoleSafety: async () => ({ currentUser: 'yenedesk_api', sessionUser: 'yenedesk_api' }),
    latestAppliedMigration: async () => latestAppliedMigration,
    runRlsReadinessProbe: async () => ({ isolated: true }),
  });
  installMock('../lib/session', { hasSessionAuthConfigured: () => true });
  installMock('../lib/integrations/config', { getIntegrationStatus: () => ({ ai: { configured: true }, telegram: { configured: true } }) });
  installMock('../lib/supabase-auth', {
    isSupabaseAuthConfigured: () => true,
  });
  installMock('../lib/supabase-auth-policy', {
    validateSupabaseAuthLaunchPolicy: () => ({ ok: true, failures: [] }),
  });
  installMock('../lib/telegram-webhook-secret', {
    shouldRequireTelegramWebhookSecret: () => false,
    telegramWebhookSecretSafetyError: () => null,
  });

  const readiness = require('../lib/readiness');
  return {
    readiness,
    cleanup() {
      clearReadinessModules();
      for (const [key, value] of previousEnv.entries()) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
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

test('readiness fails closed when cloud public runtime config would expose wrong or missing values', async () => {
  const fixture = createReleaseFixture();
  const { readiness, cleanup } = loadReadinessWithMocks({
    NODE_ENV: 'production',
    RELEASE_ROOT: fixture.releaseRoot,
    SHARED_ENV_PATH: fixture.sharedEnvPath,
    PUBLIC_API_BASE_URL: 'http://api.yenedesk.com',
    SUPABASE_URL: 'not-a-url',
    SUPABASE_PUBLISHABLE_KEY: 'sb_secret_wrong',
    TURNSTILE_SITE_KEY: '',
    USER_SECRETS_ENCRYPTION_KEY: '12345678901234567890123456789012',
    USER_SECRETS_ENCRYPTION_KEY_ID: 'primary',
  });

  try {
    const status = await readiness.getReadinessStatus();

    assert.equal(status.status, 'error');
    assert.equal(status.checks.publicRuntimeConfig.status, 'error');
    assert.match(status.checks.publicRuntimeConfig.detail, /must use https/);
    assert.match(status.checks.publicRuntimeConfig.detail, /Supabase secret key/);
  } finally {
    fixture.cleanup();
    cleanup();
  }
});

test('readiness fails closed when cloud recurrence is marked enabled without a scheduler worker', async () => {
  const fixture = createReleaseFixture();
  const { readiness, cleanup } = loadReadinessWithMocks({
    NODE_ENV: 'production',
    RELEASE_ROOT: fixture.releaseRoot,
    SHARED_ENV_PATH: fixture.sharedEnvPath,
    PUBLIC_API_BASE_URL: 'https://api.yenedesk.com',
    SUPABASE_URL: 'https://project.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    TURNSTILE_SITE_KEY: '0x4AAAA-test',
    USER_SECRETS_ENCRYPTION_KEY: '12345678901234567890123456789012',
    USER_SECRETS_ENCRYPTION_KEY_ID: 'primary',
    CLOUD_RECURRENCE_ENABLED: '1',
  });

  try {
    const status = await readiness.getReadinessStatus();

    assert.equal(status.status, 'error');
    assert.equal(status.checks.publicRuntimeConfig.status, 'ok');
    assert.equal(status.checks.scheduler.status, 'error');
    assert.match(status.checks.scheduler.detail, /no Postgres recurrence worker/);
  } finally {
    fixture.cleanup();
    cleanup();
  }
});

test('readiness fails closed when applied migrations lag the repo', async () => {
  const fixture = createReleaseFixture();
  const { readiness, cleanup } = loadReadinessWithMocks({
    NODE_ENV: 'production',
    RELEASE_ROOT: fixture.releaseRoot,
    SHARED_ENV_PATH: fixture.sharedEnvPath,
    PUBLIC_API_BASE_URL: 'https://api.yenedesk.com',
    SUPABASE_URL: 'https://project.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    TURNSTILE_SITE_KEY: '0x4AAAA-test',
    USER_SECRETS_ENCRYPTION_KEY: '12345678901234567890123456789012',
    USER_SECRETS_ENCRYPTION_KEY_ID: 'primary',
  }, { latestAppliedMigration: '20260526230000_public_cloud_launch' });

  try {
    const status = await readiness.getReadinessStatus();

    assert.equal(status.status, 'error');
    assert.equal(status.checks.migrations.status, 'error');
    assert.match(status.checks.migrations.detail, /Latest applied migration/);
  } finally {
    fixture.cleanup();
    cleanup();
  }
});

test('GET /api/ready returns 503 with failing checks when production config is incomplete', async () => {
  const fixture = createReleaseFixture();
  const context = createTestApp({
    env: {
      NODE_ENV: 'test',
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

test('GET /api/ready fails closed when Supabase Auth beta policy is not attested', async () => {
  const fixture = createReleaseFixture();
  const context = createTestApp({
    env: {
      NODE_ENV: 'test',
      AUTH_PROVIDER: 'supabase',
      SUPABASE_URL: 'https://project-ref.supabase.co',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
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

    assert.equal(response.status, 503);
    assert.equal(response.body.status, 'error');
    assert.equal(response.body.checks.sessionAuth.status, 'ok');
    assert.equal(response.body.checks.supabaseAuthPolicy.status, 'error');
    assert.match(response.body.checks.supabaseAuthPolicy.detail, /SUPABASE_AUTH_EMAIL_CONFIRMATION_REQUIRED/);
  } finally {
    fixture.cleanup();
    context.cleanup();
  }
});
