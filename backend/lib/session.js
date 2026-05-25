const crypto = require('crypto');

const SESSION_COOKIE_NAME = 'yenedesk_session';
const CSRF_COOKIE_NAME = 'yenedesk_csrf';
const DEFAULT_SESSION_TTL_HOURS = 12;
const ADMIN_CREDENTIALS_KEY = 'admin_credentials';
const ADMIN_PASSWORD_ITERATIONS = 210000;
const ADMIN_PASSWORD_KEYLEN = 64;
const ADMIN_PASSWORD_DIGEST = 'sha512';
let bootstrapLogged = false;

function base64UrlEncode(value) {
  return Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(value) {
  const normalized = String(value || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(`${normalized}${padding}`, 'base64').toString('utf8');
}

function safeCompare(left, right) {
  const leftBuffer = Buffer.from(String(left || ''));
  const rightBuffer = Buffer.from(String(right || ''));

  if (leftBuffer.length !== rightBuffer.length) return false;
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function getSessionSecret() {
  return String(process.env.SESSION_SECRET || '').trim();
}

function getBootstrapAdminPassword() {
  return String(process.env.ADMIN_PASSWORD || '').trim();
}

function getDefaultDb() {
  return require('../database');
}

function readAdminCredentials(db = getDefaultDb()) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(ADMIN_CREDENTIALS_KEY);
  if (!row?.value) return null;

  try {
    const parsed = JSON.parse(row.value);
    if (!parsed?.password_hash || !parsed?.salt || !parsed?.iterations) return null;
    return parsed;
  } catch {
    return null;
  }
}

function hashAdminPassword(plaintext, options = {}) {
  const salt = options.salt || crypto.randomBytes(32).toString('base64url');
  const iterations = options.iterations || ADMIN_PASSWORD_ITERATIONS;
  const passwordHash = crypto
    .pbkdf2Sync(String(plaintext || ''), salt, iterations, ADMIN_PASSWORD_KEYLEN, ADMIN_PASSWORD_DIGEST)
    .toString('base64url');

  return {
    username: 'admin',
    password_hash: passwordHash,
    salt,
    iterations,
    created_at: options.createdAt || new Date().toISOString(),
    updated_at: options.updatedAt || new Date().toISOString(),
  };
}

function storeAdminCredentials(plaintext, db = getDefaultDb()) {
  const existing = readAdminCredentials(db);
  const now = new Date().toISOString();
  const credentials = hashAdminPassword(plaintext, {
    createdAt: existing?.created_at || now,
    updatedAt: now,
  });

  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at
  `).run(ADMIN_CREDENTIALS_KEY, JSON.stringify(credentials));

  return credentials;
}

function ensureAdminCredentials(db = getDefaultDb(), logger) {
  const existing = readAdminCredentials(db);
  if (existing) return existing;

  const bootstrapPassword = getBootstrapAdminPassword();
  if (!bootstrapPassword) return null;

  const credentials = storeAdminCredentials(bootstrapPassword, db);
  if (logger && !bootstrapLogged) {
    logger.info('admin password hash bootstrapped from ADMIN_PASSWORD');
    bootstrapLogged = true;
  }
  return credentials;
}

function getSessionTtlMs() {
  const configuredTtl = Number(process.env.SESSION_TTL_HOURS || DEFAULT_SESSION_TTL_HOURS);
  const ttlHours = Number.isFinite(configuredTtl) && configuredTtl > 0 ? configuredTtl : DEFAULT_SESSION_TTL_HOURS;
  return Math.round(ttlHours * 60 * 60 * 1000);
}

function hasSessionAuthConfigured(db = getDefaultDb()) {
  if (!getSessionSecret()) return false;
  return Boolean(readAdminCredentials(db) || getBootstrapAdminPassword());
}

function verifyAdminPassword(plaintext, db = getDefaultDb(), logger) {
  const credentials = ensureAdminCredentials(db, logger);
  if (!credentials) return false;

  const candidate = crypto
    .pbkdf2Sync(
      String(plaintext || ''),
      credentials.salt,
      Number(credentials.iterations),
      ADMIN_PASSWORD_KEYLEN,
      ADMIN_PASSWORD_DIGEST,
    )
    .toString('base64url');

  return safeCompare(candidate, credentials.password_hash);
}

function parseCookieHeader(header) {
  const cookies = {};

  for (const part of String(header || '').split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex === -1) continue;

    const name = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();
    if (!name) continue;

    cookies[name] = decodeURIComponent(value);
  }

  return cookies;
}

function signValue(value) {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(value)
    .digest('base64url');
}

function createCsrfToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function createSessionPayload(now = Date.now()) {
  return {
    iat: now,
    exp: now + getSessionTtlMs(),
    csrf: createCsrfToken(),
  };
}

function createSessionToken(payload = createSessionPayload()) {
  const secret = getSessionSecret();

  if (!secret) {
    throw new Error('SESSION_SECRET is not configured.');
  }

  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signValue(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token) {
  const secret = getSessionSecret();
  if (!secret || !token || typeof token !== 'string') return null;

  const [encodedPayload, signature] = token.split('.');
  if (!encodedPayload || !signature) return null;

  const expectedSignature = signValue(encodedPayload);
  if (!safeCompare(signature, expectedSignature)) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    if (!Number.isFinite(payload?.exp) || payload.exp <= Date.now()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

function readSessionFromRequest(req) {
  const cookies = parseCookieHeader(req.get('Cookie'));
  return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
}

function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: getSessionTtlMs(),
  };
}

function getCsrfCookieOptions() {
  return {
    httpOnly: false,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: getSessionTtlMs(),
  };
}

function setSessionCookie(res, payload = createSessionPayload()) {
  const token = createSessionToken(payload);
  res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
  if (payload.csrf) {
    res.cookie(CSRF_COOKIE_NAME, payload.csrf, getCsrfCookieOptions());
  }
  return payload;
}

function clearSessionCookie(res) {
  const sessionOptions = getSessionCookieOptions();
  const csrfOptions = getCsrfCookieOptions();
  delete sessionOptions.maxAge;
  delete csrfOptions.maxAge;
  res.clearCookie(SESSION_COOKIE_NAME, sessionOptions);
  res.clearCookie(CSRF_COOKIE_NAME, csrfOptions);
}

module.exports = {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  ADMIN_CREDENTIALS_KEY,
  clearSessionCookie,
  createCsrfToken,
  createSessionPayload,
  createSessionToken,
  ensureAdminCredentials,
  getSessionSecret,
  getSessionTtlMs,
  hasSessionAuthConfigured,
  hashAdminPassword,
  parseCookieHeader,
  readSessionFromRequest,
  safeCompare,
  setSessionCookie,
  storeAdminCredentials,
  verifyAdminPassword,
  verifySessionToken,
};
