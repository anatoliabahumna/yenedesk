import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

function toPositiveInteger(raw, fallback) {
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function toBoolean(raw, fallback = false) {
  if (raw === undefined || raw === null || raw === '') return fallback
  return ['1', 'true', 'yes', 'on'].includes(String(raw).trim().toLowerCase())
}

function isConfiguredPasswordHash(value) {
  const hash = String(value || '')
  if (hash.includes('replace_') || hash.includes('replace-')) return false
  const parts = hash.split('$')
  if (parts.length !== 5) return false
  const [scheme, algorithm, rawIterations, salt, digest] = parts
  const iterations = Number(rawIterations)
  return (
    scheme === 'pbkdf2' &&
    algorithm === 'sha512' &&
    Number.isSafeInteger(iterations) &&
    iterations >= 200_000 &&
    /^[A-Za-z0-9_-]{16,}$/.test(salt) &&
    /^[A-Za-z0-9_-]{64,}$/.test(digest)
  )
}

function isConfiguredSessionSecret(value) {
  const secret = String(value || '')
  if (secret.includes('replace-') || secret.includes('replace_')) return false
  return secret.length >= 32
}

function isConfiguredSetupToken(value) {
  const token = String(value || '')
  if (token.includes('replace-') || token.includes('replace_')) return false
  return token.length >= 24
}

function readAuthFile(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'))
  } catch {
    return {}
  }
}

export function getConfig(overrides = {}) {
  const repoRoot = path.resolve(
    overrides.repoRoot ||
      overrides.activeRepoPath ||
      process.env.YENEDESK_ADMIN_REPO_ROOT ||
      path.resolve(__dirname, '../..'),
  )
  const isProduction = overrides.isProduction ?? process.env.NODE_ENV === 'production'
  const dataDir = path.resolve(
    overrides.dataDir ||
      overrides.statePath ||
      process.env.YENEDESK_ADMIN_DATA_DIR ||
      (isProduction ? '/var/lib/yenedesk/ops-dashboard' : path.join(repoRoot, 'ops-dashboard', '.data')),
  )
  const authFilePath = path.resolve(
    overrides.authFilePath ||
      process.env.YENEDESK_ADMIN_AUTH_FILE ||
      path.join(dataDir, 'owner-auth.json'),
  )
  const authFile = readAuthFile(authFilePath)
  const envPasswordHash = process.env.YENEDESK_ADMIN_PASSWORD_HASH
  const envSessionSecret = process.env.YENEDESK_ADMIN_SESSION_SECRET

  return {
    repoRoot,
    workspacePath: repoRoot,
    activeRepoPath: repoRoot,
    dataDir,
    statePath: dataDir,
    host: overrides.host || process.env.YENEDESK_ADMIN_HOST || '127.0.0.1',
    port: toPositiveInteger(overrides.port || process.env.YENEDESK_ADMIN_PORT, 3020),
    authFilePath,
    username: overrides.username || process.env.YENEDESK_ADMIN_USERNAME || authFile.username || 'admin',
    passwordHash:
      overrides.passwordHash ??
      (isConfiguredPasswordHash(envPasswordHash) ? envPasswordHash : authFile.passwordHash ?? envPasswordHash ?? ''),
    sessionSecret:
      overrides.sessionSecret ??
      (isConfiguredSessionSecret(envSessionSecret) ? envSessionSecret : authFile.sessionSecret ?? envSessionSecret ?? ''),
    setupToken:
      overrides.setupToken ??
      (isConfiguredSetupToken(process.env.YENEDESK_ADMIN_SETUP_TOKEN) ? process.env.YENEDESK_ADMIN_SETUP_TOKEN : ''),
    sessionHours: toPositiveInteger(
      overrides.sessionHours || process.env.YENEDESK_ADMIN_SESSION_HOURS,
      8,
    ),
    isProduction,
    enableMutations: overrides.enableMutations ?? toBoolean(process.env.YENEDESK_ADMIN_ENABLE_MUTATIONS, false),
    actionConfirmation: overrides.actionConfirmation || process.env.YENEDESK_ADMIN_ACTION_CONFIRMATION || 'YENEDESK',
    githubRepo: String(overrides.githubRepo ?? process.env.YENEDESK_ADMIN_GITHUB_REPO ?? '').trim(),
    githubToken: String(overrides.githubToken ?? process.env.YENEDESK_ADMIN_GITHUB_TOKEN ?? '').trim(),
    githubDeployWorkflow: String(
      overrides.githubDeployWorkflow ?? process.env.YENEDESK_ADMIN_GITHUB_DEPLOY_WORKFLOW ?? 'deploy-production.yml',
    ).trim(),
    backendUrl: overrides.backendUrl || process.env.YENEDESK_BACKEND_URL || 'http://127.0.0.1:3010',
    frontendUrl: overrides.frontendUrl || process.env.YENEDESK_FRONTEND_URL || 'http://127.0.0.1:5173',
    apiKey: String(overrides.apiKey ?? process.env.YENEDESK_API_KEY ?? '').trim(),
    backendService: String(overrides.backendService ?? process.env.YENEDESK_ADMIN_BACKEND_SERVICE ?? 'yenedesk-backend').trim(),
    releaseStateDir:
      overrides.releaseStateDir || process.env.YENEDESK_ADMIN_RELEASE_STATE_DIR || '/opt/yenedesk/shared/release-state',
    backupDir: overrides.backupDir || process.env.YENEDESK_ADMIN_BACKUP_DIR || '/var/lib/yenedesk/backups',
    timeoutMs: toPositiveInteger(overrides.timeoutMs || process.env.YENEDESK_ADMIN_REQUEST_TIMEOUT_MS, 5000),
  }
}

export function getAuthStatus(config) {
  const hasPasswordHash = isConfiguredPasswordHash(config.passwordHash)
  const hasSessionSecret = isConfiguredSessionSecret(config.sessionSecret)
  return {
    configured: hasPasswordHash && hasSessionSecret,
    usernameConfigured: Boolean(config.username),
    passwordHashConfigured: hasPasswordHash,
    sessionSecretConfigured: hasSessionSecret,
    passwordAlgorithm: hasPasswordHash ? 'PBKDF2-SHA512' : null,
    sessionHours: config.sessionHours,
  }
}
