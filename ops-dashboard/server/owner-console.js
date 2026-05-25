import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { FIELD_DEFINITIONS, PROVIDER_DEFAULTS, SUPPORTED_PROVIDERS } from './env-config.js'

const execFileAsync = promisify(execFile)

const OWNER_CONFIRMATION = {
  config: 'APPLY FIX',
  code: 'APPLY CODE FIX',
}

const PROVIDER_COPY = {
  openai: { name: 'OpenAI', url: 'https://platform.openai.com/api-keys', estimate: '$0.01-0.05 per 100 short replies' },
  anthropic: { name: 'Anthropic', url: 'https://console.anthropic.com/settings/keys', estimate: '$0.03-0.12 per 100 short replies' },
  fireworks: { name: 'Fireworks', url: 'https://fireworks.ai/account/api-keys', estimate: '$0.01-0.04 per 100 short replies' },
  together: { name: 'Together', url: 'https://api.together.xyz/settings/api-keys', estimate: '$0.01-0.05 per 100 short replies' },
  groq: { name: 'Groq', url: 'https://console.groq.com/keys', estimate: 'often free or very low cost for small usage' },
  openrouter: { name: 'OpenRouter', url: 'https://openrouter.ai/keys', estimate: 'depends on selected model' },
  deepseek: { name: 'DeepSeek', url: 'https://platform.deepseek.com/api_keys', estimate: '$0.01-0.03 per 100 short replies' },
  gemini: { name: 'Google Gemini', url: 'https://aistudio.google.com/app/apikey', estimate: '$0.01-0.05 per 100 short replies' },
  ollama: { name: 'Ollama', url: 'https://ollama.com/download', estimate: 'local computer cost only' },
  custom: { name: 'Custom', url: '', estimate: 'depends on your provider' },
}

function fieldValue(configEnv, key) {
  return configEnv?.fields?.find((field) => field.key === key)?.value || ''
}

function latestTest(integrations, type) {
  return integrations?.tests?.find((test) => test.type === type) || null
}

function normalizeStatus(status) {
  const raw = String(status || '').toLowerCase()
  if (['ok', 'passed', 'healthy', 'ready'].includes(raw)) return 'ok'
  if (['warning', 'degraded', 'missing_setup', 'not_connected', 'missing'].includes(raw)) return 'warning'
  if (['error', 'failed', 'offline', 'blocked', 'timed_out'].includes(raw)) return 'error'
  return raw || 'unknown'
}

function readinessFrom(snapshot) {
  const backendReady = snapshot?.health?.find((item) => item.id === 'backend-ready')
  const backendHealth = snapshot?.health?.find((item) => item.id === 'backend-health')
  const frontend = snapshot?.health?.find((item) => item.id === 'frontend')
  return {
    backendReady,
    backendHealth,
    frontend,
    backendOk: normalizeStatus(backendReady?.status || backendHealth?.status) === 'ok',
  }
}

function ownerStatus({ snapshot, integrations }) {
  const readiness = readinessFrom(snapshot)
  const telegram = integrations?.telegram || {}
  const ai = integrations?.ai || {}
  const aiTest = latestTest(integrations, 'ai')
  const telegramTest = latestTest(integrations, 'telegram')

  if (!readiness.backendOk) {
    return {
      level: 'red',
      sentence: 'YeneDesk is not answering reliably right now.',
      detail: readiness.backendReady?.detail || readiness.backendHealth?.detail || 'The backend readiness check did not pass.',
      lastRoundTripMs: null,
    }
  }
  if (!telegram.configured) {
    return {
      level: 'yellow',
      sentence: 'YeneDesk is running, but Telegram is not fully connected.',
      detail: 'Connect the bot and approve the first Telegram user before using it with customers.',
      lastRoundTripMs: telegramTest?.latencyMs || null,
    }
  }
  if (!ai.configured) {
    return {
      level: 'yellow',
      sentence: 'YeneDesk is running, but the AI provider is not ready.',
      detail: 'Paste an API key, choose a model, and send a test request.',
      lastRoundTripMs: aiTest?.latencyMs || null,
    }
  }
  const failedTest = [aiTest, telegramTest].find((test) => test?.status === 'failed')
  if (failedTest) {
    return {
      level: 'yellow',
      sentence: `YeneDesk is running, but the last ${failedTest.type} check failed.`,
      detail: failedTest.error || 'Open the AI Fixer to generate a diagnostic bundle.',
      lastRoundTripMs: null,
    }
  }
  const roundTrip = telegramTest?.latencyMs || aiTest?.latencyMs || null
  return {
    level: 'green',
    sentence: roundTrip
      ? `YeneDesk is healthy. Last test finished in ${(roundTrip / 1000).toFixed(1)} seconds.`
      : 'YeneDesk is healthy. Send a test message to record a round-trip time.',
    detail: 'Telegram and AI are configured, and backend readiness is passing.',
    lastRoundTripMs: roundTrip,
  }
}

function step(id, title, complete, detail, target) {
  return { id, title, status: complete ? 'complete' : 'todo', detail, target }
}

export function buildOwnerOverview({ authStatus, snapshot, deployments, integrations, configEnv, backups, auditEvents }) {
  const status = ownerStatus({ snapshot, integrations })
  const telegram = integrations?.telegram || {}
  const ai = integrations?.ai || {}
  const budgetCap = fieldValue(configEnv, 'AI_MONTHLY_BUDGET_USD')
  const alertsEnabled = ['true', '1', 'yes', 'on'].includes(fieldValue(configEnv, 'TELEGRAM_ALERTS_ENABLED').toLowerCase())
  const currentProvider = ai.provider || fieldValue(configEnv, 'AI_PROVIDER') || 'fireworks'
  const providerDefaults = PROVIDER_DEFAULTS[currentProvider] || PROVIDER_DEFAULTS.custom
  const onboardingSteps = [
    step('owner', 'Create your owner account', authStatus?.configured, 'Password login is ready for this console.', 'security'),
    step('place', 'Choose where YeneDesk lives', readinessFrom(snapshot).backendOk, 'Use this computer first, then move to a server when ready.', 'install'),
    step('telegram', 'Connect Telegram', telegram.botTokenSet && telegram.webhookSecretSet, 'Paste the token from BotFather and set the webhook.', 'settings'),
    step('ai', 'Connect AI', ai.configured, 'Paste an API key and send a short test request.', 'settings'),
    step('user', 'Approve your Telegram user', telegram.allowedUserIdSet, 'Message the bot once, then approve your Telegram ID.', 'settings'),
    step('proof', 'Confirm the first real test', Boolean(latestTest(integrations, 'telegram') || latestTest(integrations, 'ai')), 'Send a test message and watch the status turn green.', 'home'),
  ]

  return {
    generatedAt: new Date().toISOString(),
    status,
    onboarding: {
      complete: onboardingSteps.every((item) => item.status === 'complete'),
      steps: onboardingSteps,
      completedCount: onboardingSteps.filter((item) => item.status === 'complete').length,
      totalCount: onboardingSteps.length,
    },
    settings: {
      telegram: {
        configured: telegram.configured,
        botTokenSet: telegram.botTokenSet,
        allowedUserId: telegram.allowedUserId,
        webhookUrl: telegram.webhookUrl,
        webhookInfo: telegram.webhookInfo,
        lastTest: latestTest(integrations, 'telegram'),
      },
      ai: {
        configured: ai.configured,
        provider: currentProvider,
        providerName: PROVIDER_COPY[currentProvider]?.name || currentProvider,
        providerUrl: PROVIDER_COPY[currentProvider]?.url || '',
        model: ai.model || providerDefaults.model || '',
        baseURL: ai.baseURL || providerDefaults.baseURL || '',
        apiKeyEnvName: ai.apiKeyEnvName || providerDefaults.apiKeyEnv || 'AI_API_KEY',
        estimatedCost: PROVIDER_COPY[currentProvider]?.estimate || 'depends on usage',
        lastTest: latestTest(integrations, 'ai'),
      },
      budget: {
        capUsd: budgetCap,
        fallbackModel: fieldValue(configEnv, 'AI_BUDGET_FALLBACK_MODEL'),
        mode: fieldValue(configEnv, 'AI_BUDGET_MODE') || 'downgrade',
        todayLabel: 'not tracked yet',
      },
      alerts: {
        telegramEnabled: alertsEnabled,
      },
      providers: SUPPORTED_PROVIDERS.map((id) => ({
        id,
        name: PROVIDER_COPY[id]?.name || id,
        url: PROVIDER_COPY[id]?.url || '',
        estimate: PROVIDER_COPY[id]?.estimate || 'depends on usage',
        defaults: PROVIDER_DEFAULTS[id] || PROVIDER_DEFAULTS.custom,
      })),
    },
    install: {
      local: deployments?.environments?.local || null,
      docker: deployments?.environments?.docker || null,
      vps: deployments?.environments?.vps || null,
    },
    update: {
      currentVersion: deployments?.source?.shortCommit || deployments?.source?.commit?.slice(0, 12) || 'unknown',
      branch: deployments?.source?.branch || 'local checkout',
      available: false,
      changelog: 'No release feed is connected yet. This button is ready for the update workflow once a release source is configured.',
      lastKnownGood: deployments?.environments?.vps?.previousRelease || null,
      latestDeploy: deployments?.latestDeploy || null,
    },
    backups: {
      count: backups?.configBackups?.length || 0,
      latest: backups?.configBackups?.[0] || null,
    },
    recentAudit: (auditEvents || []).slice(0, 8),
  }
}

function redactField(field) {
  if (field.secret) return field.configured ? 'configured (secret redacted)' : 'missing'
  return field.value || 'not set'
}

function compactJson(value, max = 900) {
  const text = JSON.stringify(value || {}, null, 2)
  return text.length > max ? `${text.slice(0, max)}\n...truncated...` : text
}

function recentJobLines(snapshot) {
  return (snapshot?.jobs?.recent || [])
    .slice(0, 3)
    .flatMap((job) => String(job.output || '').split(/\r?\n/).filter(Boolean).slice(-6).map((line) => `${job.name}: ${line}`))
    .slice(-18)
}

export function buildDiagnosticMarkdown({ overview, snapshot, deployments, integrations, configEnv, auditEvents, backups }) {
  const readiness = readinessFrom(snapshot)
  const envLines = (configEnv?.fields || []).map((field) => `- ${field.label}: ${redactField(field)}`).join('\n')
  const auditLines = (auditEvents || []).slice(0, 12).map((event) => `- ${event.timestamp || event.createdAt || 'time not recorded'}: ${event.action} -> ${event.result}`).join('\n') || '- No audit events recorded.'
  const deployLines = (deployments?.history || []).slice(0, 5).map((item) => `- ${item.startedAt || item.createdAt}: ${item.environment || item.adapter} ${item.status}${item.commit ? ` (${item.commit.slice(0, 12)})` : ''}`).join('\n') || '- No deployments recorded.'
  const jobLines = recentJobLines(snapshot).map((line) => `- ${line}`).join('\n') || '- No recent job output recorded.'
  return [
    '# YeneDesk Diagnostic Bundle',
    '',
    'You are helping the owner of YeneDesk, a Telegram bot product. Here is what is wrong. Please propose a fix in one of three forms: (a) a config change I can make from the YeneDesk dashboard, (b) a code change as a unified diff that I can paste back, or (c) a short list of safe diagnostic steps. Do not propose anything that requires running arbitrary shell commands.',
    '',
    '## Current State',
    `- Generated: ${new Date().toISOString()}`,
    `- Owner-facing status: ${overview.status.sentence}`,
    `- Detail: ${overview.status.detail}`,
    `- Version: ${overview.update.currentVersion}`,
    `- Backend readiness: ${readiness.backendReady?.status || readiness.backendHealth?.status || 'unknown'} (${readiness.backendReady?.detail || readiness.backendHealth?.detail || 'no detail'})`,
    `- Frontend: ${readiness.frontend?.status || 'unknown'} (${readiness.frontend?.detail || 'no detail'})`,
    '',
    '## Integration State',
    `- Telegram configured: ${integrations?.telegram?.configured ? 'yes' : 'no'}`,
    `- Telegram webhook URL: ${integrations?.telegram?.webhookUrl || 'missing'}`,
    `- Telegram webhook info: ${compactJson(integrations?.telegram?.webhookInfo, 700)}`,
    `- AI provider: ${integrations?.ai?.provider || 'unknown'}`,
    `- AI model: ${integrations?.ai?.model || 'missing'}`,
    `- Last AI test: ${compactJson(latestTest(integrations, 'ai'), 500)}`,
    `- Last Telegram test: ${compactJson(latestTest(integrations, 'telegram'), 500)}`,
    '',
    '## Current Settings',
    envLines || '- No settings loaded.',
    '',
    '## Last Five Deploys',
    deployLines,
    '',
    '## Recent Logs',
    jobLines,
    '',
    '## Recent Audit Events',
    auditLines,
    '',
    '## Backups',
    `- Configuration backups available: ${backups?.configBackups?.length || 0}`,
    backups?.configBackups?.[0] ? `- Latest backup: ${backups.configBackups[0].createdAt}` : '- Latest backup: none',
  ].join('\n')
}

function stripQuotes(value) {
  const trimmed = String(value || '').trim().replace(/[.,;]+$/, '')
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) return trimmed.slice(1, -1)
  return trimmed
}

function extractDiff(reply) {
  const fenced = String(reply || '').match(/```(?:diff|patch)?\s*([\s\S]*?)```/i)
  if (fenced && /(^|\n)(diff --git|---\s+[ab]\/|\+\+\+\s+[ab]\/)/.test(fenced[1])) return fenced[1].trim()
  const raw = String(reply || '')
  const index = raw.search(/(^|\n)(diff --git|---\s+[ab]\/)/)
  return index >= 0 ? raw.slice(index).trim() : ''
}

function parseDiffFiles(diff) {
  const files = new Set()
  for (const match of diff.matchAll(/^diff --git a\/(.+?) b\/(.+)$/gm)) files.add(match[2])
  for (const match of diff.matchAll(/^\+\+\+\s+b\/(.+)$/gm)) if (match[1] !== '/dev/null') files.add(match[1])
  return [...files]
}

function parseConfigChanges(reply) {
  const changes = {}
  const supportedKeys = new Set(FIELD_DEFINITIONS.map((field) => field.key))
  for (const key of supportedKeys) {
    const assignment = new RegExp(`(?:^|[\\s\\x60])${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([A-Za-z0-9_./:@+-]+))`, 'i').exec(reply)
    if (assignment) changes[key] = stripQuotes(assignment[1] || assignment[2] || assignment[3])
  }
  const provider = /(?:switch|change|set)\s+(?:the\s+)?AI\s+provider\s+(?:to|as)\s+([a-z0-9_-]+)/i.exec(reply)
  if (provider) changes.AI_PROVIDER = provider[1].toLowerCase()
  const model = /(?:switch|change|set)\s+(?:the\s+)?AI\s+model\s+(?:to|as)\s+([A-Za-z0-9_./:@+-]+)/i.exec(reply)
  if (model) changes.AI_MODEL = model[1]
  const baseUrl = /(?:switch|change|set)\s+(?:the\s+)?AI\s+base\s+URL\s+(?:to|as)\s+(https?:\/\/\S+)/i.exec(reply)
  if (baseUrl) changes.AI_BASE_URL = stripQuotes(baseUrl[1])
  return Object.fromEntries(Object.entries(changes).filter(([key, value]) => supportedKeys.has(key) && String(value || '').trim()))
}

function parseSafeSteps(reply) {
  const steps = []
  for (const raw of String(reply || '').split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*]|\d+\.)\s*/, '').trim().toLowerCase()
    if (!line) continue
    if (line.includes('test') && line.includes('ai')) steps.push({ id: 'test-ai', label: 'Send a test request to the AI provider.', action: 'ai-test' })
    else if (line.includes('test') && line.includes('telegram')) steps.push({ id: 'test-telegram', label: 'Send a test message through Telegram.', action: 'telegram-test' })
    else if (line.includes('webhook')) steps.push({ id: 'set-webhook', label: 'Refresh the Telegram webhook from the dashboard.', action: 'telegram-webhook' })
    else if (line.includes('backup')) steps.push({ id: 'backup-config', label: 'Take a settings backup before changing anything else.', action: 'backup-config' })
  }
  return [...new Map(steps.map((item) => [item.id, item])).values()].slice(0, 5)
}

export function parseAiFixerReply(reply) {
  const text = String(reply || '').trim()
  const diff = extractDiff(text)
  if (diff) {
    return {
      kind: 'code_diff',
      title: 'The AI suggested a code change.',
      summary: `It changes ${parseDiffFiles(diff).length || 'one or more'} file(s). Review the diff before applying it.`,
      diff,
      files: parseDiffFiles(diff),
      confirmationPhrase: OWNER_CONFIRMATION.code,
    }
  }
  const changes = parseConfigChanges(text)
  if (Object.keys(changes).length) {
    return {
      kind: 'config_change',
      title: 'The AI suggested a settings change.',
      summary: 'These changes can be applied from the dashboard and rolled back from the settings backup.',
      changes,
      confirmationPhrase: OWNER_CONFIRMATION.config,
    }
  }
  const steps = parseSafeSteps(text)
  if (steps.length) {
    return { kind: 'diagnostic_steps', title: 'The AI suggested safe checks.', summary: 'Only dashboard allowlisted checks are shown here.', steps, confirmationPhrase: null }
  }
  return { kind: 'explanation', title: 'The AI replied with an explanation.', summary: text.slice(0, 900), confirmationPhrase: null }
}

export async function applyUnifiedDiff(config, diff) {
  if (!String(diff || '').trim()) throw new Error('No diff was provided.')
  const dir = path.join(config.statePath, 'fixer-diffs')
  await fs.mkdir(dir, { recursive: true })
  const filePath = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID()}.diff`)
  await fs.writeFile(filePath, diff, { mode: 0o600 })
  await execFileAsync('git', ['-C', config.activeRepoPath, 'apply', '--check', filePath], { timeout: 20_000, maxBuffer: 256 * 1024 })
  await execFileAsync('git', ['-C', config.activeRepoPath, 'apply', filePath], { timeout: 20_000, maxBuffer: 256 * 1024 })
  return { ok: true, path: filePath, files: parseDiffFiles(diff) }
}

export function ownerConfirmation(kind) {
  return OWNER_CONFIRMATION[kind]
}

export function buildEnrollmentInstructions({ target, token, id, controlPlaneUrl, image = 'ghcr.io/yenedesk/yenedesk:latest' }) {
  const safeTarget = ['vps', 'docker', 'local'].includes(target) ? target : 'vps'
  const cloudInit = [
    '#cloud-config',
    'package_update: true',
    'packages:',
    '  - ca-certificates',
    '  - curl',
    'runcmd:',
    '  - curl -fsSL https://get.docker.com | sh',
    `  - docker run -d --restart unless-stopped --name yenedesk -p 80:8080 -e YENEDESK_OWNER_CONTROL_PLANE=${controlPlaneUrl} -e YENEDESK_OWNER_ENROLLMENT_TOKEN=${token} ${image}`,
    `  - curl -fsS -X POST ${controlPlaneUrl}/admin-api/agent/enroll -H 'Content-Type: application/json' -d '{"token":"${token}","target":"vps"}' || true`,
  ].join('\n')
  const dockerCommand = `docker run -d --restart unless-stopped --name yenedesk -p 127.0.0.1:8080:8080 -e YENEDESK_OWNER_CONTROL_PLANE=${controlPlaneUrl} -e YENEDESK_OWNER_ENROLLMENT_TOKEN=${token} ${image}`
  const localCommand = `curl -fsSL ${controlPlaneUrl}/install/yenedesk.sh | YENEDESK_OWNER_CONTROL_PLANE=${controlPlaneUrl} YENEDESK_OWNER_ENROLLMENT_TOKEN=${token} sh`
  return {
    id,
    target: safeTarget,
    token,
    controlPlaneUrl,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    title: safeTarget === 'vps' ? 'Paste this into the provider User Data box' : safeTarget === 'docker' ? 'Run this with Docker Desktop' : 'Run this installer on this computer',
    script: safeTarget === 'vps' ? cloudInit : safeTarget === 'docker' ? dockerCommand : localCommand,
    checkpoints: ['Server created', 'YeneDesk installing', 'Console connected'],
  }
}
