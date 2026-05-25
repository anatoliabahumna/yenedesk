import compression from 'compression'
import express from 'express'
import rateLimit from 'express-rate-limit'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createActionManager } from './actions.js'
import { createAuditStore } from './audit.js'
import { createAuditLogger } from './audit-log.js'
import { createLoginLimiter, createSessionManager, hashPassword, verifyPassword } from './auth.js'
import { createCicdManager } from './cicd-manager.js'
import { getAuthStatus, getConfig } from './config.js'
import { createDeploymentManager } from './deployment-manager.js'
import {
  backupBackendEnvConfig,
  getBackendEnvConfig,
  previewBackendEnvConfig,
  restoreBackendEnvConfig,
  updateBackendEnvConfig,
} from './env-config.js'
import { createIntegrationManager } from './integration-manager.js'
import {
  applyUnifiedDiff,
  buildDiagnosticMarkdown,
  buildEnrollmentInstructions,
  buildOwnerOverview,
  ownerConfirmation,
  parseAiFixerReply,
} from './owner-console.js'
import {
  jsonParser,
  requireConfiguredAuth,
  requireCsrf,
  requireMutations,
  requireSameOrigin,
  requireSession,
  securityHeaders,
} from './security.js'
import { createStateStore } from './state-store.js'
import { getWorkspaceSnapshot } from './workspace.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')
const ADMIN_PREFIX = '/admin-api'

// Mutation policy: every mutating /admin-api route must use
// requireMutationConfirmation unless it appears here with a rationale.
export const READ_ONLY_OR_AUTH_ROUTES = new Map([
  ['POST /admin-api/auth/setup', 'first-run auth setup before a session exists'],
  ['POST /admin-api/auth/login', 'establishes the owner session'],
  ['POST /admin-api/agent/enroll', 'enrollment token exchange before a session exists'],
  ['POST /admin-api/auth/logout', 'destroys only the current authenticated session'],
  ['POST /admin-api/owner/diagnostic-bundle', 'read-only diagnostic snapshot'],
  ['POST /admin-api/owner/fixer/parse', 'parses supplied text without side effects'],
  ['POST /admin-api/config/env/preview', 'computes a config diff without writing'],
  ['POST /admin-api/deployments/preflight', 'read-only deployment preflight'],
])

function publicConfig(config) {
  return {
    backendUrl: config.backendUrl,
    frontendUrl: config.frontendUrl,
    apiKeyConfigured: Boolean(config.apiKey),
    mutationsEnabled: config.enableMutations,
    dataDir: config.dataDir,
    repoRoot: config.repoRoot,
    releaseStateDir: config.releaseStateDir,
    backupDir: config.backupDir,
    githubConfigured: Boolean(config.githubRepo && config.githubToken),
    githubRepo: config.githubRepo || null,
  }
}

function badRequestMessages(error) {
  return (
    error.message?.includes('Unsupported configuration key') ||
    error.message?.includes('must') ||
    error.message?.includes('cannot') ||
    error.message?.includes('Backup path')
  )
}

function normalizeRemoteAddress(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, '$1')
    .replace(/^::ffff:/, '')
}

function isLocalRequest(req) {
  const address = normalizeRemoteAddress(req.ip || req.socket?.remoteAddress)
  return (
    address === 'localhost' ||
    address === '::1' ||
    address.startsWith('127.')
  )
}

function safeTokenMatches(actual, expected) {
  if (!expected || !actual) return false
  const actualBuffer = Buffer.from(String(actual))
  const expectedBuffer = Buffer.from(String(expected))
  return actualBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(actualBuffer, expectedBuffer)
}

function canRunFirstSetup(req, config) {
  if (isLocalRequest(req)) return true
  return safeTokenMatches(req.get('X-YeneDesk-Setup-Token'), config.setupToken)
}

export function createApp(overrides = {}) {
  const config = getConfig(overrides)
  const currentAuthStatus = () => getAuthStatus(config)
  const app = express()
  const sessionManager = createSessionManager(config)
  const loginLimiter = createLoginLimiter()
  const expressLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Try again later.' },
  })
  const stateStore = createStateStore(config)
  const auditStore = createAuditStore(config)
  const audit = createAuditLogger(auditStore)
  const actionManager = createActionManager(config, { stateStore, audit })
  const deploymentManager = createDeploymentManager(config, stateStore)
  const cicdManager = createCicdManager(config, stateStore, deploymentManager)
  const integrationManager = createIntegrationManager(config, stateStore)
  const requireMutationConfirmation = requireMutations(config)
  requireMutationConfirmation.isMutationConfirmation = true

  app.disable('x-powered-by')
  app.set('trust proxy', 'loopback')
  app.use(securityHeaders(config))
  app.use(compression())
  app.use(jsonParser())
  app.use(ADMIN_PREFIX, (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    next()
  })

  app.get(`${ADMIN_PREFIX}/auth/status`, (req, res) => {
    res.json({ auth: currentAuthStatus(), config: publicConfig(config) })
  })

  app.post(`${ADMIN_PREFIX}/auth/setup`, async (req, res, next) => {
    try {
      if (currentAuthStatus().configured) {
        return res.status(409).json({ error: 'Owner account is already configured.' })
      }
      if (!canRunFirstSetup(req, config)) {
        return res.status(403).json({
          error: 'Owner setup must be completed locally or with a valid setup token.',
        })
      }
      const username = String(req.body?.username || 'owner').trim()
      const password = String(req.body?.password || '')
      if (!/^[A-Za-z0-9_.@-]{3,64}$/.test(username)) {
        return res.status(400).json({ error: 'Use a simple owner name with 3-64 letters, numbers, dots, dashes, or underscores.' })
      }
      if (password.length < 12) {
        return res.status(400).json({ error: 'Use at least 12 characters for the owner password.' })
      }
      const authRecord = {
        username,
        passwordHash: await hashPassword(password),
        sessionSecret: crypto.randomBytes(48).toString('base64url'),
        createdAt: new Date().toISOString(),
      }
      await fs.mkdir(path.dirname(config.authFilePath), { recursive: true })
      const tempPath = `${config.authFilePath}.${process.pid}.tmp`
      await fs.writeFile(tempPath, JSON.stringify(authRecord, null, 2), { mode: 0o600 })
      await fs.rename(tempPath, config.authFilePath)
      await fs.chmod(config.authFilePath, 0o600)
      config.username = authRecord.username
      config.passwordHash = authRecord.passwordHash
      config.sessionSecret = authRecord.sessionSecret
      const { token, session } = sessionManager.create(config.username)
      sessionManager.setCookie(res, req, token)
      req.adminSession = session
      await audit.log(req, 'auth.setup', 'ok', { username })
      return res.json({ session: sessionManager.toClient(session), auth: currentAuthStatus(), config: publicConfig(config) })
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/auth/login`, requireConfiguredAuth(config), expressLoginLimiter, async (req, res) => {
    const username = String(req.body?.username || '')
    const password = String(req.body?.password || '')

    if (loginLimiter.isLimited(req, username)) {
      return res.status(429).json({ error: 'Too many login attempts. Try again later.' })
    }

    const usernameMatches = username === config.username
    const passwordMatches = await verifyPassword(password, config.passwordHash)
    if (!usernameMatches || !passwordMatches) {
      loginLimiter.recordFailure(req, username)
      await audit.log(req, 'auth.login', 'error', { username })
      return res.status(401).json({ error: 'Invalid credentials' })
    }

    loginLimiter.clear(req, username)
    const { token, session } = sessionManager.create(config.username)
    sessionManager.setCookie(res, req, token)
    req.adminSession = session
    await audit.log(req, 'auth.login', 'ok', { username })
    return res.json({ session: sessionManager.toClient(session), config: publicConfig(config) })
  })

  app.get(`${ADMIN_PREFIX}/auth/session`, requireConfiguredAuth(config), (req, res) => {
    const session = sessionManager.read(req)
    res.json({
      session: session ? sessionManager.toClient(session) : null,
      auth: currentAuthStatus(),
      config: session ? publicConfig(config) : null,
    })
  })

  app.post(`${ADMIN_PREFIX}/agent/enroll`, async (req, res, next) => {
    try {
      const token = String(req.body?.token || '').trim()
      if (!token) return res.status(400).json({ error: 'Enrollment token is required.' })
      const enrollments = await stateStore.listOwnerEnrollments(100)
      const enrollment = enrollments.find((item) => item.token === token)
      if (!enrollment) return res.status(404).json({ error: 'Enrollment token was not found or has expired.' })
      const updated = await stateStore.updateOwnerEnrollment(enrollment.id, {
        status: 'connected',
        connectedAt: new Date().toISOString(),
        instance: {
          target: req.body?.target || enrollment.target,
          version: req.body?.version || null,
          url: req.body?.url || null,
        },
      })
      await audit.log(req, 'agent.enroll', 'ok', { target: updated.target })
      res.json({ ok: true, enrollment: { id: updated.id, status: updated.status, connectedAt: updated.connectedAt } })
    } catch (error) {
      next(error)
    }
  })

  const authenticated = [requireConfiguredAuth(config), requireSession(sessionManager)]
  app.post(`${ADMIN_PREFIX}/auth/logout`, authenticated, requireCsrf, (req, res) => {
    audit.log(req, 'auth.logout', 'ok').catch(() => {})
    sessionManager.destroy(req)
    sessionManager.clearCookie(res, req)
    res.json({ ok: true })
  })

  app.use(ADMIN_PREFIX, authenticated, requireSameOrigin, requireCsrf)

  async function loadOwnerContext({ auditLimit = 50, backupLimit = 20 } = {}) {
    const [snapshot, deployments, integrations, configEnv, backups, auditEvents] = await Promise.all([
      getWorkspaceSnapshot(config, currentAuthStatus(), actionManager),
      deploymentManager.getStatus(),
      integrationManager.getStatus(),
      getBackendEnvConfig(config),
      stateStore.listConfigBackups(backupLimit),
      auditStore.list(auditLimit),
    ])
    const overview = buildOwnerOverview({
      authStatus: currentAuthStatus(),
      snapshot,
      deployments,
      integrations,
      configEnv,
      backups: { configBackups: backups },
      auditEvents,
    })
    return { overview, snapshot, deployments, integrations, configEnv, backups, auditEvents }
  }

  app.get(`${ADMIN_PREFIX}/owner/overview`, async (req, res, next) => {
    try {
      const context = await loadOwnerContext()
      res.json({ overview: context.overview, configEnv: context.configEnv })
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/owner/diagnostic-bundle`, async (req, res, next) => {
    try {
      const context = await loadOwnerContext({ auditLimit: 80, backupLimit: 20 })
      const markdown = buildDiagnosticMarkdown({
        ...context,
        backups: { configBackups: context.backups },
      })
      await audit.log(req, 'owner.diagnostic-bundle', 'ok', { status: context.overview.status.level })
      res.json({
        generatedAt: new Date().toISOString(),
        filename: `yenedesk-diagnostic-${new Date().toISOString().slice(0, 10)}.md`,
        markdown,
        status: context.overview.status,
      })
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/owner/fixer/parse`, async (req, res, next) => {
    try {
      const suggestion = parseAiFixerReply(req.body?.reply || '')
      await audit.log(req, 'owner.fixer.parse', 'ok', { kind: suggestion.kind })
      res.json({ suggestion })
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/owner/fixer/apply`, requireMutationConfirmation, async (req, res, next) => {
    try {
      const suggestion = req.body?.suggestion || {}
      const confirmation = String(req.body?.confirmation || '')
      if (suggestion.kind === 'config_change') {
        if (confirmation !== ownerConfirmation('config')) {
          return res.status(400).json({ error: 'Type APPLY FIX to apply this settings change.' })
        }
        await backupBackendEnvConfig(config, stateStore, 'before-ai-fixer')
        const result = await updateBackendEnvConfig(config, suggestion.changes || {})
        await audit.log(req, 'owner.fixer.apply-config', 'ok', { keys: Object.keys(suggestion.changes || {}) })
        return res.json({ ok: true, kind: suggestion.kind, config: result })
      }
      if (suggestion.kind === 'code_diff') {
        if (confirmation !== ownerConfirmation('code')) {
          return res.status(400).json({ error: 'Type APPLY CODE FIX to apply this code change.' })
        }
        const result = await applyUnifiedDiff(config, suggestion.diff || '')
        await audit.log(req, 'owner.fixer.apply-diff', 'ok', { files: result.files })
        return res.json({ ok: true, kind: suggestion.kind, result })
      }
      return res.status(400).json({ error: 'This AI reply does not contain an applyable dashboard fix.' })
    } catch (error) {
      await audit.log(req, 'owner.fixer.apply', 'error', { error: error.message }).catch(() => {})
      if (badRequestMessages(error)) return res.status(400).json({ error: error.message })
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/owner/enrollments`, requireMutationConfirmation, async (req, res, next) => {
    try {
      const target = String(req.body?.target || 'vps')
      const token = crypto.randomBytes(24).toString('base64url')
      const record = await stateStore.appendOwnerEnrollment({
        target,
        token,
        status: 'waiting',
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      })
      const controlPlaneUrl = String(req.body?.controlPlaneUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '')
      const instructions = buildEnrollmentInstructions({
        target,
        token,
        id: record.id,
        controlPlaneUrl,
        image: req.body?.image,
      })
      await audit.log(req, 'owner.enrollment.create', 'ok', { target })
      res.json({ enrollment: { ...record, token: undefined }, instructions })
    } catch (error) {
      next(error)
    }
  })

  app.get(`${ADMIN_PREFIX}/control/summary`, async (req, res, next) => {
    try {
      const [snapshot, deployments, integrations, cicd, jobs, auditEvents] = await Promise.all([
        getWorkspaceSnapshot(config, currentAuthStatus(), actionManager),
        deploymentManager.getStatus(),
        integrationManager.getStatus(),
        cicdManager.getStatus(),
        actionManager.listJobs(),
        auditStore.list(50),
      ])
      const readiness = snapshot.health?.find((item) => item.id === 'backend-ready')
      const integrationIssue = !integrations.telegram.configured
        ? 'Telegram needs setup'
        : !integrations.ai.configured
          ? 'AI provider needs setup'
          : null
      const recommendedAction =
        readiness?.status !== 'ok'
          ? 'Open diagnostics and fix backend readiness'
          : integrationIssue || 'YeneDesk is ready for routine operation'
      res.json({
        generatedAt: new Date().toISOString(),
        config: publicConfig(config),
        overallStatus:
          readiness?.status === 'ok' && integrations.telegram.configured && integrations.ai.configured
            ? 'healthy'
            : 'needs_attention',
        recommendedAction,
        snapshot,
        deployments,
        integrations,
        cicd,
        jobs,
        audit: auditEvents,
      })
    } catch (error) {
      next(error)
    }
  })

  app.get(`${ADMIN_PREFIX}/workspace/snapshot`, async (req, res, next) => {
    try {
      res.json(await getWorkspaceSnapshot(config, currentAuthStatus(), actionManager))
    } catch (error) {
      next(error)
    }
  })

  app.get(`${ADMIN_PREFIX}/status`, async (req, res, next) => {
    try {
      res.json(await deploymentManager.checkLocalHealth())
    } catch (error) {
      next(error)
    }
  })

  app.get(`${ADMIN_PREFIX}/services`, async (req, res, next) => {
    try {
      res.json({ services: actionManager.listServices(), jobs: await actionManager.listJobs() })
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/services/:id/start`, requireMutationConfirmation, async (req, res) => {
    const result = actionManager.startService(req.params.id)
    await audit.log(req, 'service.start', result.status < 300 ? 'ok' : 'error', {
      service: req.params.id,
      status: result.status,
    })
    res.status(result.status).json(result.body)
  })

  app.post(`${ADMIN_PREFIX}/services/:id/stop`, requireMutationConfirmation, async (req, res) => {
    const result = actionManager.stopService(req.params.id)
    await audit.log(req, 'service.stop', result.status < 300 ? 'ok' : 'error', {
      service: req.params.id,
      status: result.status,
    })
    res.status(result.status).json(result.body)
  })

  app.get(`${ADMIN_PREFIX}/jobs`, async (req, res, next) => {
    try {
      res.json({ jobs: await actionManager.listJobs() })
    } catch (error) {
      next(error)
    }
  })

  app.get(`${ADMIN_PREFIX}/jobs/:id`, async (req, res, next) => {
    try {
      const jobs = await actionManager.listJobs()
      const job = jobs.find((entry) => entry.id === req.params.id || entry.actionId === req.params.id)
      if (!job) return res.status(404).json({ error: 'Unknown job' })
      return res.json({ job })
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/jobs/:id/run`, requireMutationConfirmation, async (req, res) => {
    const result = actionManager.runJob(req.params.id)
    await audit.log(req, 'job.run', result.status < 300 ? 'ok' : 'error', {
      job: req.params.id,
      status: result.status,
    })
    res.status(result.status).json(result.body)
  })

  app.get(`${ADMIN_PREFIX}/config/env`, async (req, res, next) => {
    try {
      res.json(await getBackendEnvConfig(config))
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/config/env/preview`, async (req, res, next) => {
    try {
      res.json(await previewBackendEnvConfig(config, req.body?.values || {}))
    } catch (error) {
      if (badRequestMessages(error)) return res.status(400).json({ error: error.message })
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/config/env/backup`, requireMutationConfirmation, async (req, res, next) => {
    try {
      const backup = await backupBackendEnvConfig(config, stateStore, req.body?.reason || 'manual')
      await audit.log(req, 'config.backup', backup ? 'ok' : 'warning', { backup })
      res.json({ backup })
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/config/env/restore`, requireMutationConfirmation, async (req, res, next) => {
    try {
      await backupBackendEnvConfig(config, stateStore, 'before-restore')
      const restored = await restoreBackendEnvConfig(config, req.body?.path)
      await audit.log(req, 'config.restore', 'ok', { path: req.body?.path })
      res.json(restored)
    } catch (error) {
      if (badRequestMessages(error)) return res.status(400).json({ error: error.message })
      next(error)
    }
  })

  app.put(`${ADMIN_PREFIX}/config/env`, requireMutationConfirmation, async (req, res, next) => {
    try {
      await backupBackendEnvConfig(config, stateStore, 'before-save')
      const keys = Object.keys(req.body?.values || {})
      const result = await updateBackendEnvConfig(config, req.body?.values || {})
      await audit.log(req, 'config.update', 'ok', { keys })
      res.json(result)
    } catch (error) {
      await audit.log(req, 'config.update', 'error', { error: error.message }).catch(() => {})
      if (badRequestMessages(error)) return res.status(400).json({ error: error.message })
      next(error)
    }
  })

  app.get(`${ADMIN_PREFIX}/deployments/status`, async (req, res, next) => {
    try {
      res.json(await deploymentManager.getStatus())
    } catch (error) {
      next(error)
    }
  })

  app.get(`${ADMIN_PREFIX}/deployments/history`, async (req, res, next) => {
    try {
      res.json({ deployments: await stateStore.listDeployments(100) })
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/deployments/preflight`, async (req, res, next) => {
    try {
      const adapter = req.body?.adapter || 'local'
      const result = await deploymentManager.preflight(adapter)
      await audit.log(req, 'deployment.preflight', result.status === 'failed' ? 'error' : 'ok', {
        adapter,
        status: result.status,
      })
      res.json(result)
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/deployments/deploy`, requireMutationConfirmation, async (req, res, next) => {
    try {
      const adapter = req.body?.adapter || 'local'
      const result = await deploymentManager.deploy(adapter)
      await audit.log(req, 'deployment.deploy', result.status === 'failed' ? 'error' : 'ok', {
        adapter,
        deploymentId: result.id,
        status: result.status,
      })
      res.status(result.status === 'failed' ? 400 : 202).json({ deployment: result })
    } catch (error) {
      await audit.log(req, 'deployment.deploy', 'error', { adapter: req.body?.adapter, error: error.message }).catch(() => {})
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/deployments/rollback`, requireMutationConfirmation, async (req, res, next) => {
    try {
      const note = String(req.body?.note || '').trim()
      if (!note) return res.status(400).json({ error: 'Rollback note is required.' })
      const result = await deploymentManager.rollbackPrevious(note)
      await audit.log(req, 'deployment.rollback', result.status === 'failed' || result.status === 'blocked' ? 'error' : 'ok', {
        deploymentId: result.id,
        status: result.status,
      })
      res.status(result.status === 'passed' ? 202 : 400).json({ deployment: result })
    } catch (error) {
      await audit.log(req, 'deployment.rollback', 'error', { error: error.message }).catch(() => {})
      next(error)
    }
  })

  app.get(`${ADMIN_PREFIX}/ci/status`, async (req, res, next) => {
    try {
      res.json(await cicdManager.getStatus())
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/ci/deploy`, requireMutationConfirmation, async (req, res) => {
    try {
      const ref = String(req.body?.ref || 'main').trim() || 'main'
      const result = await cicdManager.triggerProductionDeploy(ref)
      await audit.log(req, 'ci.deploy', 'ok', { ref, deploymentId: result.deploymentId })
      res.status(202).json(result)
    } catch (error) {
      await audit.log(req, 'ci.deploy', 'error', { ref: req.body?.ref, error: error.message }).catch(() => {})
      res.status(error.status || 502).json({ error: error.message, deploymentId: error.deploymentId || null })
    }
  })

  app.get(`${ADMIN_PREFIX}/integrations/summary`, async (req, res, next) => {
    try {
      res.json(await integrationManager.getStatus())
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/integrations/telegram/set-webhook`, requireMutationConfirmation, async (req, res) => {
    try {
      const result = await integrationManager.setTelegramWebhook()
      await audit.log(req, 'integration.telegram.set-webhook', 'ok', { webhookInfo: result.webhookInfo })
      res.json(result)
    } catch (error) {
      await audit.log(req, 'integration.telegram.set-webhook', 'error', { error: error.message }).catch(() => {})
      res.status(error.status || 500).json({ error: error.message })
    }
  })

  app.post(`${ADMIN_PREFIX}/integrations/telegram/delete-webhook`, requireMutationConfirmation, async (req, res) => {
    try {
      const result = await integrationManager.deleteTelegramWebhook({
        dropPendingUpdates: Boolean(req.body?.dropPendingUpdates),
      })
      await audit.log(req, 'integration.telegram.delete-webhook', 'ok', {
        dropPendingUpdates: Boolean(req.body?.dropPendingUpdates),
      })
      res.json(result)
    } catch (error) {
      await audit.log(req, 'integration.telegram.delete-webhook', 'error', { error: error.message }).catch(() => {})
      res.status(error.status || 500).json({ error: error.message })
    }
  })

  app.post(`${ADMIN_PREFIX}/integrations/telegram/test-message`, requireMutationConfirmation, async (req, res) => {
    try {
      const result = await integrationManager.testTelegramMessage()
      await audit.log(req, 'integration.telegram.test-message', 'ok', { testId: result.id })
      res.json({ test: result })
    } catch (error) {
      await audit.log(req, 'integration.telegram.test-message', 'error', { error: error.message }).catch(() => {})
      res.status(error.status || 500).json({ error: error.message })
    }
  })

  app.post(`${ADMIN_PREFIX}/integrations/ai/test`, requireMutationConfirmation, async (req, res) => {
    try {
      const result = await integrationManager.testAIProvider()
      await audit.log(req, 'integration.ai.test', 'ok', { testId: result.id, provider: result.provider })
      res.json({ test: result })
    } catch (error) {
      await audit.log(req, 'integration.ai.test', 'error', { error: error.message }).catch(() => {})
      res.status(error.status || 500).json({ error: error.message, test: error.testRecord || null })
    }
  })

  app.get(`${ADMIN_PREFIX}/audit`, async (req, res, next) => {
    try {
      res.json({ audit: await auditStore.list(100), validation: await auditStore.validate() })
    } catch (error) {
      next(error)
    }
  })

  app.get(`${ADMIN_PREFIX}/backups`, async (req, res, next) => {
    try {
      res.json({ configBackups: await stateStore.listConfigBackups(50) })
    } catch (error) {
      next(error)
    }
  })

  app.post(`${ADMIN_PREFIX}/support-bundle`, requireMutationConfirmation, async (req, res, next) => {
    try {
      const [snapshot, deployments, integrations, auditEvents, backups] = await Promise.all([
        getWorkspaceSnapshot(config, currentAuthStatus(), actionManager),
        deploymentManager.getStatus(),
        integrationManager.getStatus(),
        auditStore.list(50),
        stateStore.listConfigBackups(20),
      ])
      await audit.log(req, 'support-bundle.create', 'ok')
      res.json({
        generatedAt: new Date().toISOString(),
        snapshot,
        deployments,
        integrations,
        audit: auditEvents,
        backups,
      })
    } catch (error) {
      next(error)
    }
  })

  const distPath = path.join(projectRoot, 'dist')
  const assetsPath = path.join(distPath, 'assets')
  app.use(express.static(distPath, {
    index: false,
    maxAge: 0,
    setHeaders(res) {
      res.setHeader('Cache-Control', 'no-store')
    },
  }))

  app.get('/assets/:file', async (req, res, next) => {
    const extension = path.extname(req.params.file)
    if (!['.css', '.js'].includes(extension)) return next()

    try {
      const entries = await fs.readdir(assetsPath)
      const current = entries.find((entry) => entry.endsWith(extension))
      if (!current) return next()
      res.setHeader('Cache-Control', 'no-store')
      return res.sendFile(path.join(assetsPath, current))
    } catch {
      return next()
    }
  })

  app.get('*', (req, res, next) => {
    if (req.path.startsWith(`${ADMIN_PREFIX}/`)) return next()
    res.setHeader('Cache-Control', 'no-store')
    res.sendFile(path.join(distPath, 'index.html'), (error) => {
      if (error) next()
    })
  })

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found' })
  })

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    console.error('[admin-api]', error)
    res.status(500).json({ error: 'Internal server error' })
  })

  app.locals.shutdown = actionManager.shutdown
  app.locals.config = config
  return app
}
