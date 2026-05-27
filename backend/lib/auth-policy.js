const { hasSessionAuthConfigured } = require('./session');
const { isSupabaseAuthConfigured } = require('./supabase-auth');

function isTruthy(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase());
}

function normalizedHost(host) {
  return String(host || '').trim().toLowerCase().replace(/^\[(.*)\]$/, '$1');
}

function isLoopbackHost(host) {
  const normalized = normalizedHost(host);
  if (!normalized || normalized === 'localhost' || normalized === '::1') return true;
  if (normalized.startsWith('127.')) return true;
  if (normalized.startsWith('::ffff:127.')) return true;
  return false;
}

function isDevelopmentAuthBypassEnabled(env = process.env) {
  return env.NODE_ENV !== 'production' && isTruthy(env.YENEDESK_DEV_AUTH_BYPASS);
}

function hasConfiguredApiAuth(env = process.env, db) {
  return Boolean(String(env.API_KEY || '').trim()) || isSupabaseAuthConfigured() || hasSessionAuthConfigured(db);
}

function assertSafeDevAuthListen({ host, env = process.env, db, logger } = {}) {
  if (env.NODE_ENV === 'production') return;
  if (!isDevelopmentAuthBypassEnabled(env)) return;
  if (hasConfiguredApiAuth(env, db)) return;
  if (isLoopbackHost(host || '127.0.0.1')) return;

  const message = 'Refusing to start unauthenticated development API on a non-loopback host. Bind HOST to 127.0.0.1 or configure API_KEY/session auth.';
  if (logger && typeof logger.error === 'function') logger.error({ host }, message);
  throw new Error(message);
}

module.exports = {
  assertSafeDevAuthListen,
  hasConfiguredApiAuth,
  isDevelopmentAuthBypassEnabled,
  isLoopbackHost,
};
