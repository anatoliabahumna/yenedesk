const fs = require('node:fs');
const path = require('node:path');
const db = require('../database');
const { ping } = require('./postgres');
const { usePostgresDataBackend } = require('./data-mode');
const { hasSessionAuthConfigured } = require('./session');
const { getIntegrationStatus } = require('./integrations/config');
const { isSupabaseAuthConfigured } = require('./supabase-auth');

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
      return makeCheck('ok');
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

function checkAI() {
  if (usePostgresDataBackend()) return makeCheck('ok', 'user BYOK');
  const status = getIntegrationStatus().ai;
  return status.configured
    ? makeCheck('ok')
    : makeCheck('error', 'AI is not fully configured');
}

function checkTelegram() {
  if (usePostgresDataBackend()) return makeCheck('ok', 'user BYOK');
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
    ai: checkAI(),
    telegram: checkTelegram(),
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
