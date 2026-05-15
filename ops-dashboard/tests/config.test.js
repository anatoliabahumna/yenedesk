import assert from 'node:assert/strict'
import test from 'node:test'
import { hashPassword } from '../server/auth.js'
import { getAuthStatus } from '../server/config.js'

test('placeholder auth values are not treated as configured', () => {
  const status = getAuthStatus({
    username: 'admin',
    passwordHash: 'pbkdf2$sha512$310000$replace_salt$replace_hash',
    sessionSecret: 'replace-with-at-least-32-random-characters',
    sessionHours: 8,
  })

  assert.equal(status.configured, false)
  assert.equal(status.passwordHashConfigured, false)
  assert.equal(status.sessionSecretConfigured, false)
})

test('generated password hash plus random session secret is treated as configured', async () => {
  const status = getAuthStatus({
    username: 'admin',
    passwordHash: await hashPassword('a strong local admin password'),
    sessionSecret: 'random-session-secret-with-more-than-thirty-two-chars',
    sessionHours: 8,
  })

  assert.equal(status.configured, true)
  assert.equal(status.passwordHashConfigured, true)
  assert.equal(status.sessionSecretConfigured, true)
})
