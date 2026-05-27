const express = require('express');
const rateLimit = require('express-rate-limit');
const { validate } = require('../validators/middleware');
const { loginSchema } = require('../validators/auth');
const { authMiddleware } = require('../lib/auth');
const {
  CSRF_COOKIE_NAME,
  clearSessionCookie,
  createCsrfToken,
  hasSessionAuthConfigured,
  parseCookieHeader,
  readSessionFromRequest,
  safeCompare,
  setSessionCookie,
  storeAdminCredentials,
  verifyAdminPassword,
} = require('../lib/session');
const db = require('../database');
const { logger } = require('../lib/logger');
const { isDevelopmentAuthBypassEnabled } = require('../lib/auth-policy');

const router = express.Router();
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many login attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/session', (req, res) => {
  let session = readSessionFromRequest(req);
  const authConfigured = hasSessionAuthConfigured(db);
  const cookies = parseCookieHeader(req.get('Cookie'));

  if (session && (!session.csrf || cookies[CSRF_COOKIE_NAME] !== session.csrf)) {
    session = setSessionCookie(res, {
      iat: session.iat,
      exp: session.exp,
      csrf: session.csrf || createCsrfToken(),
    });
  }

  res.set('Cache-Control', 'no-store');
  return res.json({
    authenticated: Boolean(session) || (!IS_PRODUCTION && isDevelopmentAuthBypassEnabled() && !authConfigured),
    expiresAt: session ? new Date(session.exp).toISOString() : null,
    authMode: session ? 'session' : !IS_PRODUCTION && isDevelopmentAuthBypassEnabled() && !authConfigured ? 'development_bypass' : 'login',
  });
});

router.get('/me', authMiddleware, (req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json({
    id: req.user?.id || null,
    email: req.user?.email || null,
    authMode: req.auth?.type || null,
  });
});

router.post('/login', loginLimiter, validate(loginSchema), (req, res) => {
  if (!hasSessionAuthConfigured(db)) {
    if (!IS_PRODUCTION && isDevelopmentAuthBypassEnabled()) {
      return res.json({
        authenticated: true,
        expiresAt: null,
        authMode: 'development_bypass',
      });
    }

    return res.status(503).json({
      error: 'Browser session auth is not configured.',
    });
  }

  const { password } = req.body;
  if (!verifyAdminPassword(password, db, logger)) {
    return res.status(401).json({ error: 'Invalid password' });
  }

  const payload = setSessionCookie(res);

  res.set('Cache-Control', 'no-store');
  return res.json({
    authenticated: true,
    expiresAt: new Date(payload.exp).toISOString(),
  });
});

router.post('/change-password', (req, res) => {
  const session = readSessionFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Authentication required' });
  const csrfToken = req.get('X-CSRF-Token');
  if (!session.csrf || !csrfToken || !safeCompare(csrfToken, session.csrf)) {
    return res.status(403).json({ error: 'CSRF token required' });
  }

  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required.' });
  }

  if (!verifyAdminPassword(currentPassword, db, logger)) {
    return res.status(401).json({ error: 'Invalid password' });
  }

  storeAdminCredentials(newPassword, db);
  return res.json({ ok: true });
});

router.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  return res.status(204).send();
});

module.exports = router;
