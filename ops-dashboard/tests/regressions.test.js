import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createActionManager, resolveCwd } from '../server/actions.js'
import { createApp } from '../server/app.js'
import { createAuditStore, validateAuditChain } from '../server/audit.js'
import { hashPassword } from '../server/auth.js'
import { getDockerRuntime } from '../server/deployment-manager.js'

async function withServer(app, callback) {
  const server = http.createServer(app)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  try {
    await callback(`http://127.0.0.1:${server.address().port}`)
  } finally {
    app.locals.shutdown?.()
    await new Promise((resolve) => server.close(resolve))
  }
}

async function request(baseUrl, pathName, options = {}) {
  const response = await fetch(`${baseUrl}${pathName}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  })
  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json') ? await response.json() : await response.text()
  return { response, body }
}

test('compose detection prefers docker-compose.yml over compose.yaml', async () => {
  const repoRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'compose-priority-'))
  await fs.writeFile(path.join(repoRoot, 'compose.yaml'), 'services: {}\n')
  await fs.writeFile(path.join(repoRoot, 'docker-compose.yml'), 'services: {}\n')

  const runtime = await getDockerRuntime({ activeRepoPath: repoRoot })

  assert.equal(path.basename(runtime.composePath), 'docker-compose.yml')
})

test('requireMutations rejects wrong confirmation after valid CSRF', async () => {
  const password = 'long local admin password'
  const passwordHash = await hashPassword(password)
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mutation-confirmation-'))
  const app = createApp({
    repoRoot: process.cwd(),
    dataDir,
    username: 'admin',
    passwordHash,
    sessionSecret: 'test-session-secret-that-is-long-enough-for-admin',
    enableMutations: true,
  })

  await withServer(app, async (baseUrl) => {
    const login = await request(baseUrl, '/admin-api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password }),
    })
    const cookie = login.response.headers.get('set-cookie').split(';')[0]
    const csrf = login.body.session.csrfToken
    const result = await request(baseUrl, '/admin-api/ci/deploy', {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({ ref: 'main', confirmation: 'WRONG' }),
    })

    assert.equal(result.response.status, 400)
    assert.match(result.body.error, /Confirmation phrase/)
  })
})

test('auth status public config does not expose action confirmation', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'public-config-'))
  const app = createApp({
    repoRoot: process.cwd(),
    dataDir,
    actionConfirmation: 'SECRET_CONFIRMATION_PHRASE',
  })

  await withServer(app, async (baseUrl) => {
    const result = await request(baseUrl, '/admin-api/auth/status')

    assert.equal(result.response.status, 200)
    assert.equal(result.body.config.actionConfirmation, undefined)
  })
})

test('audit validator reports a tampered middle line', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'audit-regression-'))
  const sessionSecret = 'audit-secret-with-more-than-32-characters'
  const store = createAuditStore({ dataDir, sessionSecret })
  await store.append({ action: 'first', detail: { id: 1 } })
  await store.append({ action: 'second', detail: { id: 2 } })
  await store.append({ action: 'third', detail: { id: 3 } })

  assert.equal((await validateAuditChain(store.filePath, sessionSecret)).ok, true)

  const lines = (await fs.readFile(store.filePath, 'utf8')).trim().split('\n')
  const event = JSON.parse(lines[1])
  event.detail = { id: crypto.randomUUID() }
  lines[1] = JSON.stringify(event)
  await fs.writeFile(store.filePath, `${lines.join('\n')}\n`)

  const validation = await validateAuditChain(store.filePath, sessionSecret)
  assert.equal(validation.ok, false)
  assert.equal(validation.errors.some((entry) => entry.line === 2), true)
})

test('path escape is rejected without spawning', async () => {
  const repoRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'path-escape-'))
  const manager = createActionManager({ repoRoot })

  assert.throws(() => resolveCwd(repoRoot, '../outside'), /escaped/)
  assert.equal(manager.startService('../../etc').status, 404)
  assert.equal(manager.listServices().every((service) => service.status === 'stopped'), true)
})
