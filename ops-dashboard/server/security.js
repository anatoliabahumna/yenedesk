import express from 'express'
import crypto from 'node:crypto'
import { getAuthStatus } from './config.js'

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export function securityHeaders(config) {
  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'",
        "img-src 'self' data:",
        "font-src 'self' data:",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "connect-src 'self'",
      ].join('; '),
    )
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains')
    }
    next()
  }
}

export function requireConfiguredAuth(config) {
  return (req, res, next) => {
    if (getAuthStatus(config).configured) return next()
    return res.status(503).json({
      error: 'Admin authentication is not configured.',
      setupRequired: true,
    })
  }
}

export function requireSession(sessionManager) {
  return (req, res, next) => {
    const session = sessionManager.read(req)
    if (!session) {
      return res.status(401).json({ error: 'Authentication required' })
    }
    req.adminSession = session
    next()
  }
}

export function requireCsrf(req, res, next) {
  if (!MUTATING_METHODS.has(req.method)) return next()
  const expected = req.adminSession?.csrfToken
  const actual = req.get('X-CSRF-Token')
  const expectedBuffer = Buffer.from(String(expected || ''))
  const actualBuffer = Buffer.from(String(actual || ''))
  if (
    !expected ||
    !actual ||
    expectedBuffer.length !== actualBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, actualBuffer)
  ) {
    return res.status(403).json({ error: 'CSRF token required' })
  }
  next()
}

export function requireSameOrigin(req, res, next) {
  if (!MUTATING_METHODS.has(req.method)) return next()
  const origin = req.get('Origin')
  const referer = req.get('Referer')
  const expectedOrigin = `${req.protocol}://${req.get('host')}`

  if (origin && origin !== expectedOrigin) {
    return res.status(403).json({ error: 'Same-origin request required' })
  }

  if (!origin && referer) {
    let parsed
    try {
      parsed = new URL(referer)
    } catch {
      return res.status(403).json({ error: 'Same-origin request required' })
    }
    if (parsed.origin !== expectedOrigin) {
      return res.status(403).json({ error: 'Same-origin request required' })
    }
  }

  next()
}

export function requireMutations(config) {
  return (req, res, next) => {
    if (!config.enableMutations) return res.status(403).json({ error: 'Admin mutations are disabled' })
    if (String(req.body?.confirmation || '') !== config.actionConfirmation) {
      return res.status(400).json({ error: 'Confirmation phrase did not match' })
    }
    next()
  }
}

export function jsonParser() {
  return express.json({
    limit: '128kb',
    strict: true,
  })
}
