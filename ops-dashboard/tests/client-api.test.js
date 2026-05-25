import assert from 'node:assert/strict'
import test from 'node:test'
import { setCsrfToken, setupOwnerAuth } from '../src/lib/api.js'

test('setupOwnerAuth sends the optional remote setup token header', async (t) => {
  const originalFetch = global.fetch
  let captured
  setCsrfToken(null)
  global.fetch = async (path, options) => {
    captured = { path, options, headers: Object.fromEntries(options.headers.entries()) }
    return new Response(JSON.stringify({ session: { csrfToken: 'next-csrf' } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  t.after(() => {
    global.fetch = originalFetch
    setCsrfToken(null)
  })

  await setupOwnerAuth('owner', 'long local admin password', '  setup-token-with-enough-entropy  ')

  assert.equal(captured.path, '/admin-api/auth/setup')
  assert.equal(captured.headers['x-yenedesk-setup-token'], 'setup-token-with-enough-entropy')
  assert.deepEqual(JSON.parse(captured.options.body), {
    username: 'owner',
    password: 'long local admin password',
  })
})
