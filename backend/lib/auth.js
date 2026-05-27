const { hasSessionAuthConfigured, readSessionFromRequest } = require('./session');
const { logger } = require('./logger');
const db = require('../database');
const { isDevelopmentAuthBypassEnabled } = require('./auth-policy');
const {
  isSupabaseAuthConfigured,
  supabaseAuthMiddleware,
} = require('./supabase-auth');

const API_KEY = String(process.env.API_KEY || '').trim();
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const AUTH_PROVIDER = String(process.env.AUTH_PROVIDER || '').trim().toLowerCase();

// When mounted at '/api', Express strips the mount prefix from req.path,
// so these paths must be relative to the mount point.
const PUBLIC_PATHS = ['/health', '/ready'];
const TELEGRAM_WEBHOOK_PATH = '/integrations/telegram/webhook';

if (!API_KEY && !isSupabaseAuthConfigured() && !hasSessionAuthConfigured(db)) {
  logger.warn('api auth is not configured; set YENEDESK_DEV_AUTH_BYPASS=1 only for local development bypass');
}

function shouldSkipAuth(req) {
  if (PUBLIC_PATHS.some((path) => req.path === path)) return true;
  return req.path === TELEGRAM_WEBHOOK_PATH && req.method === 'POST';
}

function authMiddleware(req, res, next) {
  if (shouldSkipAuth(req)) return next();

  if (AUTH_PROVIDER === 'supabase' || isSupabaseAuthConfigured()) {
    return supabaseAuthMiddleware(req, res, next);
  }

  const header = req.get('Authorization');
  if (API_KEY && header === `Bearer ${API_KEY}`) {
    req.auth = { type: 'api_key' };
    return next();
  }

  const session = readSessionFromRequest(req);
  if (session) {
    req.auth = { type: 'session', expiresAt: session.exp, csrf: session.csrf };
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const csrfToken = req.get('X-CSRF-Token');
      if (!session.csrf || csrfToken !== session.csrf) {
        return res.status(403).json({ error: 'CSRF token required' });
      }
    }
    return next();
  }

  if (!IS_PRODUCTION && isDevelopmentAuthBypassEnabled() && !API_KEY && !hasSessionAuthConfigured(db)) {
    req.auth = { type: 'development_bypass' };
    return next();
  }

  if (!API_KEY && !hasSessionAuthConfigured(db)) {
    return res.status(503).json({
      error: 'API auth is not configured.',
    });
  }

  return res.status(401).json({ error: 'Authentication required' });
}

module.exports = { authMiddleware };
