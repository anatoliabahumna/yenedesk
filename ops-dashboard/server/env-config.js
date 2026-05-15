import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

export const SUPPORTED_PROVIDERS = [
  'openai',
  'fireworks',
  'together',
  'groq',
  'openrouter',
  'deepseek',
  'ollama',
  'anthropic',
  'gemini',
  'custom',
]

export const PROVIDER_DEFAULTS = {
  openai: { baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKeyEnv: 'OPENAI_API_KEY' },
  fireworks: { baseURL: 'https://api.fireworks.ai/inference/v1', model: 'accounts/fireworks/models/llama-v3p1-70b-instruct', apiKeyEnv: 'FIREWORKS_API_KEY' },
  together: { baseURL: 'https://api.together.xyz/v1', model: 'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo', apiKeyEnv: 'TOGETHER_API_KEY' },
  groq: { baseURL: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', apiKeyEnv: 'GROQ_API_KEY' },
  openrouter: { baseURL: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-3.5-sonnet', apiKeyEnv: 'OPENROUTER_API_KEY' },
  deepseek: { baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKeyEnv: 'DEEPSEEK_API_KEY' },
  ollama: { baseURL: 'http://127.0.0.1:11434/v1', model: 'llama3.1', apiKeyEnv: null },
  custom: { baseURL: '', model: '', apiKeyEnv: 'AI_API_KEY' },
  anthropic: { baseURL: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-5', apiKeyEnv: 'ANTHROPIC_API_KEY' },
  gemini: { baseURL: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', apiKeyEnv: 'GEMINI_API_KEY' },
}

export const FIELD_DEFINITIONS = [
  { key: 'AI_PROVIDER', label: 'AI provider', group: 'AI', type: 'provider', secret: false },
  { key: 'AI_MODEL', label: 'Model', group: 'AI', type: 'text', secret: false },
  { key: 'AI_BASE_URL', label: 'Base URL', group: 'AI', type: 'url', secret: false },
  { key: 'AI_API_KEY', label: 'Generic AI API key', group: 'AI keys', type: 'secret', secret: true },
  { key: 'OPENAI_API_KEY', label: 'OpenAI API key', group: 'AI keys', type: 'secret', secret: true },
  { key: 'FIREWORKS_API_KEY', label: 'Fireworks API key', group: 'AI keys', type: 'secret', secret: true },
  { key: 'TOGETHER_API_KEY', label: 'Together API key', group: 'AI keys', type: 'secret', secret: true },
  { key: 'GROQ_API_KEY', label: 'Groq API key', group: 'AI keys', type: 'secret', secret: true },
  { key: 'OPENROUTER_API_KEY', label: 'OpenRouter API key', group: 'AI keys', type: 'secret', secret: true },
  { key: 'DEEPSEEK_API_KEY', label: 'DeepSeek API key', group: 'AI keys', type: 'secret', secret: true },
  { key: 'ANTHROPIC_API_KEY', label: 'Anthropic API key', group: 'AI keys', type: 'secret', secret: true },
  { key: 'GEMINI_API_KEY', label: 'Gemini API key', group: 'AI keys', type: 'secret', secret: true },
  { key: 'TELEGRAM_BOT_TOKEN', label: 'Telegram bot token', group: 'Telegram', type: 'secret', secret: true },
  { key: 'TELEGRAM_ALLOWED_USER_ID', label: 'Allowed Telegram user ID', group: 'Telegram', type: 'number-text', secret: false },
  { key: 'TELEGRAM_WEBHOOK_SECRET', label: 'Webhook secret', group: 'Telegram', type: 'secret', secret: true },
  { key: 'APP_BASE_URL', label: 'Public app base URL', group: 'Telegram', type: 'url', secret: false },
  { key: 'TELEGRAM_ALERTS_ENABLED', label: 'Telegram breakage alerts', group: 'Alerts', type: 'boolean', secret: false },
  { key: 'AI_MONTHLY_BUDGET_USD', label: 'Monthly AI budget cap', group: 'Budget', type: 'decimal', secret: false },
  { key: 'AI_BUDGET_FALLBACK_MODEL', label: 'Budget fallback model', group: 'Budget', type: 'text', secret: false },
  { key: 'AI_BUDGET_MODE', label: 'When the cap is reached', group: 'Budget', type: 'budget-mode', secret: false },
]

const FIELD_BY_KEY = new Map(FIELD_DEFINITIONS.map((field) => [field.key, field]))
const KEY_PATTERN = /^[A-Z][A-Z0-9_]*$/

function envPath(config) {
  return path.join(config.activeRepoPath, 'backend', '.env')
}

async function readTextIfExists(filePath) {
  try {
    return await fs.readFile(filePath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return ''
    throw error
  }
}

function unquote(value) {
  const trimmed = String(value || '').trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

export function parseEnv(text) {
  const lines = String(text || '').split(/\r?\n/)
  const values = new Map()
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const normalized = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed
    const equalsIndex = normalized.indexOf('=')
    if (equalsIndex <= 0) continue

    const key = normalized.slice(0, equalsIndex).trim()
    if (!KEY_PATTERN.test(key)) continue
    values.set(key, unquote(normalized.slice(equalsIndex + 1)))
  }
  return values
}

function redact(value) {
  const raw = String(value || '')
  if (!raw) return null
  return 'configured'
}

function quoteEnvValue(value) {
  const raw = String(value ?? '')
  if (!raw) return ''
  if (/^[A-Za-z0-9_./:@+-]+$/.test(raw)) return raw
  return JSON.stringify(raw)
}

function validateValue(field, value) {
  const raw = String(value ?? '').trim()
  if (raw.includes('\n') || raw.includes('\r') || raw.includes('\0')) {
    throw new Error(`${field.key} cannot contain newlines.`)
  }
  if (raw.length > 4096) {
    throw new Error(`${field.key} is too long.`)
  }
  if (field.type === 'provider' && raw && !SUPPORTED_PROVIDERS.includes(raw)) {
    throw new Error(`${field.key} must be one of: ${SUPPORTED_PROVIDERS.join(', ')}`)
  }
  if (field.type === 'url' && raw) {
    let parsed
    try {
      parsed = new URL(raw)
    } catch {
      throw new Error(`${field.key} must be a valid URL.`)
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error(`${field.key} must use http or https.`)
    }
  }
  if (field.type === 'number-text' && raw && !/^\d+$/.test(raw)) {
    throw new Error(`${field.key} must be numeric.`)
  }
  if (field.type === 'boolean' && raw && !['true', 'false', '1', '0', 'yes', 'no', 'on', 'off'].includes(raw.toLowerCase())) {
    throw new Error(`${field.key} must be true or false.`)
  }
  if (field.type === 'decimal' && raw && !/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`${field.key} must be a dollar amount, for example 20 or 20.00.`)
  }
  if (field.type === 'budget-mode' && raw && !['downgrade', 'hard-stop', 'notify-only'].includes(raw)) {
    throw new Error(`${field.key} must be downgrade, hard-stop, or notify-only.`)
  }
  return raw
}

function applyUpdates(originalText, updates) {
  const updateEntries = new Map()
  for (const [key, value] of Object.entries(updates || {})) {
    const field = FIELD_BY_KEY.get(key)
    if (!field) throw new Error(`Unsupported configuration key: ${key}`)
    updateEntries.set(key, validateValue(field, value))
  }

  const seen = new Set()
  const lines = String(originalText || '').split(/\r?\n/)
  const nextLines = []

  for (const line of lines) {
    const match = line.match(/^(\s*(?:export\s+)?)([A-Z][A-Z0-9_]*)(\s*=)(.*)$/)
    if (!match || !updateEntries.has(match[2])) {
      nextLines.push(line)
      continue
    }

    const key = match[2]
    seen.add(key)
    const value = updateEntries.get(key)
    if (value) {
      nextLines.push(`${match[1]}${key}${match[3]}${quoteEnvValue(value)}`)
    }
  }

  const additions = []
  for (const [key, value] of updateEntries.entries()) {
    if (!seen.has(key) && value) {
      additions.push(`${key}=${quoteEnvValue(value)}`)
    }
  }

  let output = nextLines.join('\n').replace(/\n+$/, '')
  if (additions.length) {
    output = `${output ? `${output}\n\n` : ''}# Managed by YeneDesk Admin\n${additions.join('\n')}`
  }
  return `${output}\n`
}

function summarizeUpdates(updates) {
  return Object.entries(updates || {}).map(([key, value]) => {
    const field = FIELD_BY_KEY.get(key)
    return {
      key,
      label: field?.label || key,
      secret: Boolean(field?.secret),
      action: value ? 'set' : 'clear',
      value: field?.secret ? null : String(value || ''),
    }
  })
}

export async function getBackendEnvConfig(config) {
  const filePath = envPath(config)
  const text = await readTextIfExists(filePath)
  const values = parseEnv(text)
  const activeProvider = values.get('AI_PROVIDER') || ''
  const activeDefaults = PROVIDER_DEFAULTS[activeProvider] || null

  return {
    path: filePath,
    exists: Boolean(text),
    supportedProviders: SUPPORTED_PROVIDERS,
    providerDefaults: PROVIDER_DEFAULTS,
    activeProvider,
    recommendedApiKeyEnv: activeDefaults?.apiKeyEnv || null,
    fields: FIELD_DEFINITIONS.map((field) => {
      const value = values.get(field.key) || ''
      return {
        ...field,
        value: field.secret ? '' : value,
        configured: Boolean(value),
        preview: field.secret ? redact(value) : null,
      }
    }),
  }
}

export async function updateBackendEnvConfig(config, updates) {
  const filePath = envPath(config)
  const original = await readTextIfExists(filePath)
  const next = applyUpdates(original, updates)
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.${process.pid}.tmp`
  await fs.writeFile(tempPath, next, { mode: 0o600 })
  await fs.rename(tempPath, filePath)
  await fs.chmod(filePath, 0o600)
  return getBackendEnvConfig(config)
}

export async function previewBackendEnvConfig(config, updates) {
  const original = await readTextIfExists(envPath(config))
  const next = applyUpdates(original, updates)
  return {
    path: envPath(config),
    changed: original !== next,
    changes: summarizeUpdates(updates),
  }
}

export async function backupBackendEnvConfig(config, stateStore = null, reason = 'manual') {
  const filePath = envPath(config)
  const original = await readTextIfExists(filePath)
  if (!original) return null

  const backupDir = path.join(config.statePath, 'config-backups')
  await fs.mkdir(backupDir, { recursive: true })
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const digest = crypto.createHash('sha256').update(original).digest('hex').slice(0, 12)
  const backupPath = path.join(backupDir, `backend-env-${timestamp}-${digest}.env`)
  await fs.writeFile(backupPath, original, { mode: 0o600 })
  await fs.chmod(backupPath, 0o600)

  const record = {
    path: backupPath,
    sourcePath: filePath,
    reason,
    sha256: crypto.createHash('sha256').update(original).digest('hex'),
    sizeBytes: Buffer.byteLength(original),
  }
  return stateStore ? stateStore.appendConfigBackup(record) : record
}

export async function restoreBackendEnvConfig(config, backupPath) {
  const resolvedBackup = path.resolve(String(backupPath || ''))
  const backupRoot = path.resolve(config.statePath, 'config-backups')
  if (resolvedBackup !== backupRoot && !resolvedBackup.startsWith(`${backupRoot}${path.sep}`)) {
    throw new Error('Backup path is outside the admin config backup directory.')
  }

  const text = await fs.readFile(resolvedBackup, 'utf8')
  const filePath = envPath(config)
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.${process.pid}.restore.tmp`
  await fs.writeFile(tempPath, text, { mode: 0o600 })
  await fs.rename(tempPath, filePath)
  await fs.chmod(filePath, 0o600)
  return getBackendEnvConfig(config)
}
