const express = require('express');
const rateLimit = require('express-rate-limit');
const { validate } = require('../validators/middleware');
const { loginSchema } = require('../validators/auth');
const {
  clearSessionCookie,
  getAdminPassword,
  hasSessionAuthConfigured,
  readSessionFromRequest,
  safeCompare,
  setSessionCookie,
} = require('../lib/session');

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
  const session = readSessionFromRequest(req);
  const authConfigured = hasSessionAuthConfigured();

  res.set('Cache-Control', 'no-store');
  return res.json({
    authenticated: Boolean(session) || (!IS_PRODUCTION && !authConfigured),
    expiresAt: session ? new Date(session.exp).toISOString() : null,
    authMode: session ? 'session' : !IS_PRODUCTION && !authConfigured ? 'development_bypass' : 'login',
  });
});

router.post('/login', loginLimiter, validate(loginSchema), (req, res) => {
  if (!hasSessionAuthConfigured()) {
    if (!IS_PRODUCTION) {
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
  if (!safeCompare(password, getAdminPassword())) {
    return res.status(401).json({ error: 'Invalid password' });
  }

  const payload = setSessionCookie(res);

  res.set('Cache-Control', 'no-store');
  return res.json({
    authenticated: true,
    expiresAt: new Date(payload.exp).toISOString(),
  });
});

router.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  return res.status(204).send();
});

module.exports = router;
