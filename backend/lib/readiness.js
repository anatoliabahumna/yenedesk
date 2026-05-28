const fs = require('node:fs');
const path = require('node:path');
const db = require('../database');
const {
  assertDatabaseRoleSafety,
  expectedDatabaseApiRole,
  latestAppliedMigration,
  ping,
  runRlsReadinessProbe,
} = require('./postgres');
const { usePostgresDataBackend } = require('./data-mode');
const { hasSessionAuthConfigured } = require('./session');
const { getIntegrationStatus } = require('./integrations/config');
const { isSupabaseAuthConfigured } = require('./supabase-auth');
const { validateSupabaseAuthLaunchPolicy } = require('./supabase-auth-policy');
const {
  shouldRequireTelegramWebhookSecret,
  telegramWebhookSecretSafetyError,
} = require('./telegram-webhook-secret');
const { validateUserSecretKeyConfig } = require('./secret-keys');

const DEFAULT_RELEASE_ROOT = '/opt/yenedesk/current';
const DEFAULT_SHARED_ENV_PATH = '/opt/yenedesk/shared/backend.env';

function getReleaseRoot() {
  return path.resolve(process.env.RELEASE_ROOT || DEFAULT_RELEASE_ROOT);
}

function getSharedEnvPath() {
  return path.resolve(process.env.SHARED_ENV_PATH || DEFAULT_SHARED_ENV_PATH);
}

function makeCheck(status, detail = null) {
  return detail ? { status, detail } : { status };
}

async function checkDatabase() {
  try {
    if (usePostgresDataBackend()) {
      await ping();
      const role = await assertDatabaseRoleSafety();
      const rls = await runRlsReadinessProbe();
      return makeCheck('ok', {
        apiRole: expectedDatabaseApiRole(),
        currentUser: role.currentUser,
        sessionUser: role.sessionUser,
        rlsProbe: rls,
      });
    }
    db.prepare('SELECT 1 AS ok').get();
    return makeCheck('ok');
  } catch (error) {
    return makeCheck('error', error?.message || 'Database query failed');
  }
}

function checkSessionAuth() {
  if (isSupabaseAuthConfigured()) return makeCheck('ok', 'supabase');
  return hasSessionAuthConfigured()
    ? makeCheck('ok')
    : makeCheck('error', 'ADMIN_PASSWORD or SESSION_SECRET is missing');
}

function checkSupabaseAuthPolicy() {
  if (!usePostgresDataBackend() && !isSupabaseAuthConfigured()) return makeCheck('ok', 'not required');
  if (!isSupabaseAuthConfigured()) return makeCheck('error', 'Supabase Auth is not configured');

  const policy = validateSupabaseAuthLaunchPolicy(process.env);
  return policy.ok
    ? makeCheck('ok', {
      confirmedEmail: true,
      captcha: true,
      jwtExpirySeconds: Number(process.env.SUPABASE_AUTH_JWT_EXPIRY_SECONDS),
      reviewedAt: process.env.SUPABASE_AUTH_SETTINGS_REVIEWED_AT,
    })
    : makeCheck('error', policy.failures.join('; '));
}

function checkAI() {
  if (usePostgresDataBackend()) return makeCheck('ok', 'user BYOK');
  const status = getIntegrationStatus().ai;
  return status.configured
    ? makeCheck('ok')
    : makeCheck('error', 'AI is not fully configured');
}

function checkCloudPublicRuntimeConfig() {
  if (!usePostgresDataBackend()) return makeCheck('ok', 'local mode');

  const failures = [];
  const apiBaseUrl = process.env.PUBLIC_API_BASE_URL || process.env.APP_BASE_URL || '';
  const supabaseUrl = process.env.SUPABASE_URL || '';
  const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '';

  for (const [name, value] of [
    ['PUBLIC_API_BASE_URL or APP_BASE_URL', apiBaseUrl],
    ['SUPABASE_URL', supabaseUrl],
    ['SUPABASE_PUBLISHABLE_KEY or SUPABASE_ANON_KEY', supabasePublishableKey],
    ['TURNSTILE_SITE_KEY', process.env.TURNSTILE_SITE_KEY || ''],
  ]) {
    if (!String(value).trim()) failures.push(`${name} is missing from public runtime config`);
  }

  for (const [name, value] of [
    ['PUBLIC_API_BASE_URL or APP_BASE_URL', apiBaseUrl],
    ['SUPABASE_URL', supabaseUrl],
  ]) {
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== 'https:') failures.push(`${name} must use https`);
    } catch {
      failures.push(`${name} is not a valid URL`);
    }
  }

  if (/^sb_secret_/i.test(supabasePublishableKey)) {
    failures.push('Supabase secret key must not be exposed through /env.js');
  }

  return failures.length
    ? makeCheck('error', failures.join('; '))
    : makeCheck('ok', {
      apiBaseUrl,
      supabaseUrl,
      recurrenceFeature: false,
      weatherFeature: false,
    });
}

function checkCloudScheduler() {
  if (!usePostgresDataBackend()) return makeCheck('ok', 'local SQLite scheduler');
  const recurrenceEnabled = /^(1|true|yes|enabled)$/i.test(
    String(process.env.CLOUD_RECURRENCE_ENABLED || process.env.ENABLE_CLOUD_RECURRENCE || '').trim(),
  );
  return recurrenceEnabled
    ? makeCheck('error', 'Cloud recurrence is marked enabled, but no Postgres recurrence worker is shipped in this beta.')
    : makeCheck('ok', 'cloud recurrence disabled');
}

function expectedMigrationVersion() {
  const candidates = [
    process.env.MIGRATIONS_DIR,
    path.join(getReleaseRoot(), 'supabase', 'migrations'),
    path.resolve(__dirname, '..', '..', 'supabase', 'migrations'),
  ].filter(Boolean);

  for (const migrationsDir of candidates) {
    if (!fs.existsSync(migrationsDir)) continue;
    const migrations = fs.readdirSync(migrationsDir)
      .filter((name) => /^\d+.*\.sql$/i.test(name))
      .sort();
    if (migrations.length) return migrations[migrations.length - 1].replace(/\.sql$/i, '');
  }
  return null;
}

async function checkMigrationVersion() {
  if (!usePostgresDataBackend()) return makeCheck('ok', 'local SQLite migrations');

  const expected = expectedMigrationVersion();
  if (!expected) return makeCheck('error', 'No Supabase migration files found for readiness comparison.');

  try {
    const applied = await latestAppliedMigration();
    if (applied !== expected) {
      return makeCheck('error', `Latest applied migration is ${applied || '<none>'}; expected ${expected}.`);
    }
    return makeCheck('ok', { latest: applied });
  } catch (error) {
    return makeCheck('error', error?.message || 'Unable to read migration version.');
  }
}

function checkUserSecretsEncryption() {
  if (!usePostgresDataBackend()) return makeCheck('ok', 'local mode');

  const config = validateUserSecretKeyConfig(process.env);
  return config.ok
    ? makeCheck('ok', {
      activeKeyId: config.activeKeyId,
      keyCount: config.keyCount,
    })
    : makeCheck('error', config.error);
}

function checkTelegram() {
  if (usePostgresDataBackend()) {
    if (shouldRequireTelegramWebhookSecret()) {
      const error = telegramWebhookSecretSafetyError();
      if (error) return makeCheck('error', error);
    }
    return makeCheck('ok', 'user BYOK');
  }
  const status = getIntegrationStatus().telegram;
  return status.configured
    ? makeCheck('ok')
    : makeCheck('error', 'Telegram is not fully configured');
}

function checkReleaseStructure() {
  const releaseRoot = getReleaseRoot();
  const requiredPaths = [
    releaseRoot,
    path.join(releaseRoot, 'backend', 'server.js'),
    path.join(releaseRoot, 'frontend', 'dist', 'index.html'),
    getSharedEnvPath(),
  ];

  const missing = requiredPaths.filter((filePath) => !fs.existsSync(filePath));
  if (missing.length) {
    return makeCheck('error', `Missing release files: ${missing.join(', ')}`);
  }

  return makeCheck('ok', releaseRoot);
}

async function getReadinessStatus() {
  const checks = {
    db: await checkDatabase(),
    sessionAuth: checkSessionAuth(),
    supabaseAuthPolicy: checkSupabaseAuthPolicy(),
    userSecretsEncryption: checkUserSecretsEncryption(),
    publicRuntimeConfig: checkCloudPublicRuntimeConfig(),
    ai: checkAI(),
    telegram: checkTelegram(),
    scheduler: checkCloudScheduler(),
    migrations: await checkMigrationVersion(),
    release: checkReleaseStructure(),
  };

  const hasErrors = Object.values(checks).some((check) => check.status !== 'ok');

  return {
    status: hasErrors ? 'error' : 'ok',
    checks,
  };
}

module.exports = {
  DEFAULT_RELEASE_ROOT,
  DEFAULT_SHARED_ENV_PATH,
  getReadinessStatus,
  getReleaseRoot,
  getSharedEnvPath,
};
