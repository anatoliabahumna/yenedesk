import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createApp } from '../server/app.js'
import { hashPassword } from '../server/auth.js'

async function withServer(app, callback) {
  const server = http.createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    await callback(`http://127.0.0.1:${port}`)
  } finally {
    app.locals.shutdown?.()
    await new Promise((resolve) => server.close(resolve))
  }
}

async function request(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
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

test('server refuses protected APIs when admin auth is not configured', async () => {
  const app = createApp({
    repoRoot: process.cwd(),
    username: 'admin',
    passwordHash: '',
    sessionSecret: '',
    isProduction: false,
  })

  await withServer(app, async (baseUrl) => {
    const status = await request(baseUrl, '/admin-api/auth/status')
    assert.equal(status.response.status, 200)
    assert.equal(status.body.auth.configured, false)

    const login = await request(baseUrl, '/admin-api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'anything' }),
    })
    assert.equal(login.response.status, 503)

    const snapshot = await request(baseUrl, '/admin-api/workspace/snapshot')
    assert.equal(snapshot.response.status, 503)
  })
})

test('first-run setup rejects remote requests without a setup token', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'remote-setup-gate-'))
  const app = createApp({
    repoRoot: process.cwd(),
    dataDir,
    username: 'admin',
    passwordHash: '',
    sessionSecret: '',
    setupToken: 'setup-token-with-enough-entropy',
    isProduction: false,
  })

  await withServer(app, async (baseUrl) => {
    const blocked = await request(baseUrl, '/admin-api/auth/setup', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '203.0.113.10' },
      body: JSON.stringify({ username: 'admin', password: 'long local admin password' }),
    })
    const allowed = await request(baseUrl, '/admin-api/auth/setup', {
      method: 'POST',
      headers: {
        'X-Forwarded-For': '203.0.113.10',
        'X-YeneDesk-Setup-Token': 'setup-token-with-enough-entropy',
      },
      body: JSON.stringify({ username: 'admin', password: 'long local admin password' }),
    })

    assert.equal(blocked.response.status, 403)
    assert.equal(allowed.response.status, 200)
    assert.equal(allowed.body.auth.configured, true)
  })
})

test('session auth protects snapshot and CSRF protects mutations', async () => {
  const passwordHash = await hashPassword('long local admin password')
  const app = createApp({
    repoRoot: process.cwd(),
    username: 'admin',
    passwordHash,
    sessionSecret: 'test-session-secret-that-is-long-enough-for-admin',
    isProduction: false,
  })

  await withServer(app, async (baseUrl) => {
    const blocked = await request(baseUrl, '/admin-api/workspace/snapshot')
    assert.equal(blocked.response.status, 401)

    const emptySession = await request(baseUrl, '/admin-api/auth/session')
    assert.equal(emptySession.response.status, 200)
    assert.equal(emptySession.body.session, null)

    const login = await request(baseUrl, '/admin-api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'long local admin password' }),
    })
    assert.equal(login.response.status, 200)
    assert.ok(login.body.session.csrfToken)

    const cookie = login.response.headers.get('set-cookie').split(';')[0]
    assert.equal(login.response.headers.get('set-cookie').includes('Secure'), false)

    const snapshot = await request(baseUrl, '/admin-api/workspace/snapshot', {
      headers: { Cookie: cookie },
    })
    assert.equal(snapshot.response.status, 200)
    assert.equal(snapshot.body.workspace.exists, true)

    const noCsrf = await request(baseUrl, '/admin-api/jobs/backend-tests/run', {
      method: 'POST',
      headers: { Cookie: cookie },
    })
    assert.equal(noCsrf.response.status, 403)

    const unknownJob = await request(baseUrl, '/admin-api/jobs/not-registered/run', {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'X-CSRF-Token': login.body.session.csrfToken,
      },
    })
    assert.equal(unknownJob.response.status, 403)
  })
})

test('control panel APIs expose deployment, integration, backups, and audit state', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'yenedesk-admin-control-'))
  const activeRepoPath = path.join(root, 'YeneDesk')
  const backendPath = path.join(activeRepoPath, 'backend')
  const statePath = path.join(root, 'state')
  await fs.mkdir(backendPath, { recursive: true })
  await fs.writeFile(
    path.join(backendPath, '.env'),
    [
      'AI_PROVIDER=ollama',
      'AI_MODEL=llama3.1',
      'AI_BASE_URL=http://127.0.0.1:11434/v1',
      'APP_BASE_URL=https://bot.example.com',
    ].join('\n'),
  )

  const passwordHash = await hashPassword('long local admin password')
  const app = createApp({
    repoRoot: activeRepoPath,
    statePath,
    enableMutations: true,
    username: 'admin',
    passwordHash,
    sessionSecret: 'test-session-secret-that-is-long-enough-for-admin',
    isProduction: false,
  })

  await withServer(app, async (baseUrl) => {
    const login = await request(baseUrl, '/admin-api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'long local admin password' }),
    })
    assert.equal(login.response.status, 200)
    const cookie = login.response.headers.get('set-cookie').split(';')[0]
    const csrf = login.body.session.csrfToken

    const authHeaders = {
      Cookie: cookie,
      'X-CSRF-Token': csrf,
    }

    const deployment = await request(baseUrl, '/admin-api/deployments/status', { headers: { Cookie: cookie } })
    assert.equal(deployment.response.status, 200)
    assert.equal(deployment.body.environments.local.id, 'local')
    assert.equal(deployment.body.environments.docker.id, 'docker')
    assert.equal(deployment.body.environments.vps.id, 'vps')

    const integrations = await request(baseUrl, '/admin-api/integrations/summary', { headers: { Cookie: cookie } })
    assert.equal(integrations.response.status, 200)
    assert.equal(integrations.body.ai.provider, 'ollama')
    assert.equal(integrations.body.ai.configured, true)
    assert.equal(integrations.body.telegram.botTokenSet, false)

    const preflight = await request(baseUrl, '/admin-api/deployments/preflight', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ adapter: 'local' }),
    })
    assert.equal(preflight.response.status, 200)
    assert.equal(preflight.body.adapter, 'local')

    const backup = await request(baseUrl, '/admin-api/config/env/backup', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ reason: 'test', confirmation: 'YENEDESK' }),
    })
    assert.equal(backup.response.status, 200)
    assert.ok(backup.body.backup.path.includes('config-backups'))

    const backups = await request(baseUrl, '/admin-api/backups', { headers: { Cookie: cookie } })
    assert.equal(backups.response.status, 200)
    assert.equal(backups.body.configBackups.length, 1)

    const rollback = await request(baseUrl, '/admin-api/deployments/rollback', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ note: '', confirmation: 'YENEDESK' }),
    })
    assert.equal(rollback.response.status, 400)

    const audit = await request(baseUrl, '/admin-api/audit', { headers: { Cookie: cookie } })
    assert.equal(audit.response.status, 200)
    assert.ok(audit.body.audit.some((event) => event.action === 'deployment.preflight'))
    assert.ok(audit.body.audit.some((event) => event.action === 'config.backup'))
  })
})
