import fs from 'node:fs/promises'
import path from 'node:path'
import { parseEnv, PROVIDER_DEFAULTS, SUPPORTED_PROVIDERS } from './env-config.js'

const TELEGRAM_API = 'https://api.telegram.org'

async function readBackendEnv(config) {
  const filePath = path.join(config.activeRepoPath, 'backend', '.env')
  try {
    return parseEnv(await fs.readFile(filePath, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return new Map()
    throw error
  }
}

function pickFirst(...values) {
  for (const value of values) {
    const raw = String(value || '').trim()
    if (raw) return raw
  }
  return ''
}

function normalizeBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '')
}

function redact(value) {
  const raw = String(value || '')
  if (!raw) return null
  return 'configured'
}

function resolveAI(values) {
  const requested = pickFirst(values.get('AI_PROVIDER'), 'fireworks').toLowerCase()
  const provider = SUPPORTED_PROVIDERS.includes(requested) ? requested : 'fireworks'
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.custom
  const key = pickFirst(
    defaults.apiKeyEnv ? values.get(defaults.apiKeyEnv) : '',
    values.get('AI_API_KEY'),
  )
  const model = pickFirst(values.get('AI_MODEL'), defaults.model)
  const baseURL = normalizeBaseUrl(pickFirst(values.get('AI_BASE_URL'), defaults.baseURL))
  const adapter = provider === 'anthropic' ? 'anthropic' : provider === 'gemini' ? 'gemini' : 'openai-compatible'
  return {
    provider,
    adapter,
    model: model || null,
    baseURL: baseURL || null,
    apiKeyConfigured: Boolean(key) || provider === 'ollama',
    apiKeyPreview: key ? redact(key) : null,
    apiKeyEnvName: defaults.apiKeyEnv || 'AI_API_KEY',
    configured: Boolean(model && (key || provider === 'ollama')),
    key,
  }
}

function resolveTelegram(values) {
  const appBaseUrl = normalizeBaseUrl(values.get('APP_BASE_URL'))
  return {
    botToken: values.get('TELEGRAM_BOT_TOKEN') || '',
    botTokenPreview: redact(values.get('TELEGRAM_BOT_TOKEN')),
    allowedUserId: values.get('TELEGRAM_ALLOWED_USER_ID') || '',
    webhookSecret: values.get('TELEGRAM_WEBHOOK_SECRET') || '',
    webhookSecretPreview: redact(values.get('TELEGRAM_WEBHOOK_SECRET')),
    appBaseUrl,
    webhookUrl: appBaseUrl ? `${appBaseUrl}/api/integrations/telegram/webhook` : null,
  }
}

async function telegramRequest(token, method, payload = {}) {
  if (!token) {
    const error = new Error('Telegram bot token is not configured.')
    error.status = 400
    throw error
  }

  const response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.ok) {
    const error = new Error(data?.description || `Telegram API request failed (${response.status})`)
    error.status = response.status || 502
    throw error
  }
  return data.result
}

async function getTelegramWebhookInfo(telegram) {
  if (!telegram.botToken) return null
  return telegramRequest(telegram.botToken, 'getWebhookInfo')
}

function openAiCompatibleBody(ai) {
  return {
    model: ai.model,
    messages: [{ role: 'user', content: 'Reply with exactly: YeneDesk AI OK' }],
    temperature: 0,
    max_tokens: 8,
  }
}

async function testAI(ai) {
  if (!ai.configured) {
    const error = new Error(`AI is not configured. Set ${ai.apiKeyEnvName} and a model for ${ai.provider}.`)
    error.status = 400
    throw error
  }

  const started = Date.now()
  let endpoint = ''
  let headers = {}
  let body = null

  if (ai.adapter === 'anthropic') {
    endpoint = `${ai.baseURL}/messages`
    headers = {
      'Content-Type': 'application/json',
      'x-api-key': ai.key,
      'anthropic-version': '2023-06-01',
    }
    body = {
      model: ai.model,
      max_tokens: 8,
      temperature: 0,
      messages: [{ role: 'user', content: 'Reply with exactly: YeneDesk AI OK' }],
    }
  } else if (ai.adapter === 'gemini') {
    endpoint = `${ai.baseURL}/models/${encodeURIComponent(ai.model)}:generateContent?key=${encodeURIComponent(ai.key)}`
    headers = { 'Content-Type': 'application/json' }
    body = {
      contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: YeneDesk AI OK' }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 8 },
    }
  } else {
    endpoint = `${ai.baseURL}/chat/completions`
    headers = {
      'Content-Type': 'application/json',
      ...(ai.key ? { Authorization: `Bearer ${ai.key}` } : {}),
    }
    body = openAiCompatibleBody(ai)
  }

  let response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })
  } catch (error) {
    const wrapped = new Error(`AI request failed: ${error.message}`)
    wrapped.status = 400
    throw wrapped
  }
  const text = await response.text().catch(() => '')
  if (!response.ok) {
    const error = new Error(`AI request failed (${response.status})${text ? `: ${text.slice(0, 240)}` : ''}`)
    error.status = response.status
    throw error
  }

  return {
    ok: true,
    provider: ai.provider,
    model: ai.model,
    latencyMs: Date.now() - started,
  }
}

export function createIntegrationManager(config, stateStore) {
  async function getStatus() {
    const values = await readBackendEnv(config)
    const ai = resolveAI(values)
    const telegram = resolveTelegram(values)
    const webhookInfo = await getTelegramWebhookInfo(telegram).catch((error) => ({
      ok: false,
      error: error.message,
    }))
    const tests = await stateStore.listIntegrationTests(20)

    return {
      generatedAt: new Date().toISOString(),
      ai: {
        provider: ai.provider,
        adapter: ai.adapter,
        model: ai.model,
        baseURL: ai.baseURL,
        apiKeyConfigured: ai.apiKeyConfigured,
        apiKeyPreview: ai.apiKeyPreview,
        apiKeyEnvName: ai.apiKeyEnvName,
        configured: ai.configured,
        lastTest: tests.find((test) => test.type === 'ai') || null,
      },
      telegram: {
        configured: Boolean(telegram.botToken && telegram.allowedUserId && telegram.webhookSecret && telegram.appBaseUrl),
        botTokenSet: Boolean(telegram.botToken),
        botTokenPreview: telegram.botTokenPreview,
        allowedUserIdSet: Boolean(telegram.allowedUserId),
        allowedUserId: telegram.allowedUserId || null,
        webhookSecretSet: Boolean(telegram.webhookSecret),
        webhookSecretPreview: telegram.webhookSecretPreview,
        appBaseUrlSet: Boolean(telegram.appBaseUrl),
        webhookUrl: telegram.webhookUrl,
        webhookInfo,
        lastTest: tests.find((test) => test.type === 'telegram') || null,
      },
      tests,
    }
  }

  async function setTelegramWebhook() {
    const telegram = resolveTelegram(await readBackendEnv(config))
    if (!telegram.webhookUrl || !telegram.webhookSecret) {
      const error = new Error('APP_BASE_URL and TELEGRAM_WEBHOOK_SECRET are required to set the Telegram webhook.')
      error.status = 400
      throw error
    }
    const result = await telegramRequest(telegram.botToken, 'setWebhook', {
      url: telegram.webhookUrl,
      secret_token: telegram.webhookSecret,
      allowed_updates: ['message', 'callback_query'],
    })
    return { ok: true, result, webhookInfo: await getTelegramWebhookInfo(telegram) }
  }

  async function deleteTelegramWebhook({ dropPendingUpdates = false } = {}) {
    const telegram = resolveTelegram(await readBackendEnv(config))
    const result = await telegramRequest(telegram.botToken, 'deleteWebhook', {
      drop_pending_updates: Boolean(dropPendingUpdates),
    })
    return { ok: true, result, webhookInfo: await getTelegramWebhookInfo(telegram) }
  }

  async function testTelegramMessage() {
    const telegram = resolveTelegram(await readBackendEnv(config))
    if (!telegram.botToken) {
      const error = new Error('Telegram bot token is not configured.')
      error.status = 400
      throw error
    }
    if (!telegram.allowedUserId) {
      const error = new Error('TELEGRAM_ALLOWED_USER_ID is not configured.')
      error.status = 400
      throw error
    }
    const started = Date.now()
    const result = await telegramRequest(telegram.botToken, 'sendMessage', {
      chat_id: telegram.allowedUserId,
      text: `YeneDesk Telegram OK ${new Date().toISOString()}`,
    })
    return stateStore.appendIntegrationTest({
      type: 'telegram',
      status: 'passed',
      target: telegram.allowedUserId,
      latencyMs: Date.now() - started,
      resultId: result?.message_id || null,
    })
  }

  async function testAIProvider() {
    const ai = resolveAI(await readBackendEnv(config))
    try {
      const result = await testAI(ai)
      return stateStore.appendIntegrationTest({
        type: 'ai',
        status: 'passed',
        provider: ai.provider,
        model: ai.model,
        latencyMs: result.latencyMs,
      })
    } catch (error) {
      const record = await stateStore.appendIntegrationTest({
        type: 'ai',
        status: 'failed',
        provider: ai.provider,
        model: ai.model,
        error: error.message.slice(0, 300),
      })
      throw Object.assign(error, { testRecord: record })
    }
  }

  return {
    getStatus,
    setTelegramWebhook,
    deleteTelegramWebhook,
    testTelegramMessage,
    testAIProvider,
  }
}
