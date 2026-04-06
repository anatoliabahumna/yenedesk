const crypto = require('crypto');

const SESSION_COOKIE_NAME = 'yenedesk_session';
const DEFAULT_SESSION_TTL_HOURS = 12;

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

function getAdminPassword() {
  return String(process.env.ADMIN_PASSWORD || '').trim();
}

function getSessionTtlMs() {
  const configuredTtl = Number(process.env.SESSION_TTL_HOURS || DEFAULT_SESSION_TTL_HOURS);
  const ttlHours = Number.isFinite(configuredTtl) && configuredTtl > 0 ? configuredTtl : DEFAULT_SESSION_TTL_HOURS;
  return Math.round(ttlHours * 60 * 60 * 1000);
}

function hasSessionAuthConfigured() {
  return Boolean(getAdminPassword() && getSessionSecret());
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

function createSessionPayload(now = Date.now()) {
  return {
    iat: now,
    exp: now + getSessionTtlMs(),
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

function setSessionCookie(res, payload = createSessionPayload()) {
  const token = createSessionToken(payload);
  res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
  return payload;
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());
}

module.exports = {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  createSessionPayload,
  createSessionToken,
  getAdminPassword,
  getSessionSecret,
  getSessionTtlMs,
  hasSessionAuthConfigured,
  parseCookieHeader,
  readSessionFromRequest,
  safeCompare,
  setSessionCookie,
  verifySessionToken,
};
