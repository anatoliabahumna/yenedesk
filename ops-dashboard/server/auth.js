import crypto from 'node:crypto'

const HASH_ALGORITHM = 'sha512'
const HASH_PREFIX = `pbkdf2$${HASH_ALGORITHM}`
const DEFAULT_ITERATIONS = 310_000
const KEY_LENGTH = 64

function pbkdf2(password, salt, iterations) {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(password, salt, iterations, KEY_LENGTH, HASH_ALGORITHM, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export async function hashPassword(password, options = {}) {
  const iterations = options.iterations || DEFAULT_ITERATIONS
  const salt = options.salt || crypto.randomBytes(24).toString('base64url')
  const derived = await pbkdf2(String(password), salt, iterations)
  return `${HASH_PREFIX}$${iterations}$${salt}$${derived.toString('base64url')}`
}

export async function verifyPassword(password, encodedHash) {
  const parts = String(encodedHash || '').split('$')
  if (parts.length !== 5 || `${parts[0]}$${parts[1]}` !== HASH_PREFIX) return false

  const iterations = Number(parts[2])
  if (!Number.isSafeInteger(iterations) || iterations < 200_000) return false

  const expected = Buffer.from(parts[4], 'base64url')
  if (expected.length !== KEY_LENGTH) return false

  const actual = await pbkdf2(String(password), parts[3], iterations)
  return safeEqual(actual, expected)
}

export function parseCookies(cookieHeader = '') {
  const cookies = new Map()
  for (const part of String(cookieHeader).split(';')) {
    const [rawName, ...rawValue] = part.trim().split('=')
    if (!rawName || rawValue.length === 0) continue
    cookies.set(rawName, decodeURIComponent(rawValue.join('=')))
  }
  return cookies
}

export function createSessionManager(config) {
  const cookieName = 'yenedesk_admin_session'
  const sessions = new Map()
  const sessionMs = config.sessionHours * 60 * 60 * 1000

  function digestToken(token) {
    return crypto
      .createHmac('sha256', config.sessionSecret)
      .update(token)
      .digest('base64url')
  }

  function cleanup(now = Date.now()) {
    for (const [digest, session] of sessions.entries()) {
      if (session.expiresAt <= now) sessions.delete(digest)
    }
  }

  function create(username) {
    cleanup()
    const token = crypto.randomBytes(32).toString('base64url')
    const csrfToken = crypto.randomBytes(32).toString('base64url')
    const now = Date.now()
    const session = {
      username,
      csrfToken,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: now + sessionMs,
    }
    sessions.set(digestToken(token), session)
    return { token, session }
  }

  function read(req) {
    cleanup()
    const token = parseCookies(req.headers.cookie || '').get(cookieName)
    if (!token) return null

    const session = sessions.get(digestToken(token))
    if (!session) return null
    session.lastSeenAt = Date.now()
    return session
  }

  function destroy(req) {
    const token = parseCookies(req.headers.cookie || '').get(cookieName)
    if (token) sessions.delete(digestToken(token))
  }

  function cookieOptions(req) {
    const secure = req.secure || req.headers['x-forwarded-proto'] === 'https'
    return {
      httpOnly: true,
      sameSite: 'strict',
      secure,
      path: '/',
      maxAge: sessionMs,
    }
  }

  function setCookie(res, req, token) {
    res.cookie(cookieName, token, cookieOptions(req))
  }

  function clearCookie(res, req) {
    res.clearCookie(cookieName, {
      ...cookieOptions(req),
      maxAge: 0,
    })
  }

  function toClient(session) {
    return {
      username: session.username,
      csrfToken: session.csrfToken,
      expiresAt: new Date(session.expiresAt).toISOString(),
      lastSeenAt: new Date(session.lastSeenAt).toISOString(),
    }
  }

  return {
    cookieName,
    create,
    read,
    destroy,
    setCookie,
    clearCookie,
    toClient,
  }
}

export function createLoginLimiter() {
  const attempts = new Map()
  const windowMs = 15 * 60 * 1000
  const lockMs = 10 * 60 * 1000
  const maxAttempts = 5

  function keyFor(req, username) {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown'
    return `${ip}:${String(username || '').toLowerCase()}`
  }

  function isLimited(req, username) {
    const key = keyFor(req, username)
    const now = Date.now()
    const record = attempts.get(key)
    if (!record) return false
    if (record.lockedUntil && record.lockedUntil > now) return true
    if (record.firstAttemptAt + windowMs <= now) {
      attempts.delete(key)
      return false
    }
    return record.count >= maxAttempts
  }

  function recordFailure(req, username) {
    const key = keyFor(req, username)
    const now = Date.now()
    const current = attempts.get(key)
    const record =
      current && current.firstAttemptAt + windowMs > now
        ? current
        : { count: 0, firstAttemptAt: now, lockedUntil: null }
    record.count += 1
    if (record.count >= maxAttempts) {
      record.lockedUntil = now + lockMs
    }
    attempts.set(key, record)
  }

  function clear(req, username) {
    attempts.delete(keyFor(req, username))
  }

  return { isLimited, recordFailure, clear }
}
