import assert from 'node:assert/strict'
import test from 'node:test'
import { hashPassword, parseCookies, verifyPassword } from '../server/auth.js'

test('hashPassword returns a PBKDF2-SHA512 hash and verifyPassword accepts only the original password', async () => {
  const hash = await hashPassword('correct horse battery staple')

  assert.match(hash, /^pbkdf2\$sha512\$310000\$/)
  assert.equal(await verifyPassword('correct horse battery staple', hash), true)
  assert.equal(await verifyPassword('wrong password', hash), false)
})

test('parseCookies reads URL-encoded cookie values without exposing missing entries', () => {
  const cookies = parseCookies('one=1; session=abc%2Fdef; empty=')

  assert.equal(cookies.get('one'), '1')
  assert.equal(cookies.get('session'), 'abc/def')
  assert.equal(cookies.has('missing'), false)
})
