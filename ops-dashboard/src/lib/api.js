let csrfToken = null
const API_PREFIX = '/admin-api'

async function parseResponse(response) {
  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json') ? await response.json() : await response.text()
  if (!response.ok) {
    const message = typeof body === 'object' && body?.error ? body.error : `Request failed: ${response.status}`
    const error = new Error(message)
    error.status = response.status
    error.body = body
    throw error
  }
  return body
}

export function setCsrfToken(value) {
  csrfToken = value || null
}

export async function apiFetch(path, options = {}) {
  if (String(path).startsWith('/api/')) {
    throw new Error(`Refusing product API request from admin dashboard: ${path}`)
  }
  const adminPath = String(path).startsWith(`${API_PREFIX}/`) ? path : `${API_PREFIX}${path.startsWith('/') ? path : `/${path}`}`
  const headers = new Headers(options.headers || {})
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (csrfToken && !['GET', 'HEAD'].includes(String(options.method || 'GET').toUpperCase())) {
    headers.set('X-CSRF-Token', csrfToken)
  }

  const response = await fetch(adminPath, {
    ...options,
    headers,
    credentials: 'same-origin',
  })
  return parseResponse(response)
}

export async function getAuthStatus() {
  return apiFetch('/auth/status')
}

export async function getSession() {
  const data = await apiFetch('/auth/session')
  setCsrfToken(data.session?.csrfToken)
  return data
}

export async function login(username, password) {
  const data = await apiFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
  setCsrfToken(data.session?.csrfToken)
  return data
}

export async function setupOwnerAuth(username, password, setupToken = '') {
  const headers = {}
  if (String(setupToken || '').trim()) {
    headers['X-YeneDesk-Setup-Token'] = String(setupToken).trim()
  }
  const data = await apiFetch('/auth/setup', {
    method: 'POST',
    headers,
    body: JSON.stringify({ username, password }),
  })
  setCsrfToken(data.session?.csrfToken)
  return data
}

export async function logout() {
  try {
    return await apiFetch('/auth/logout', { method: 'POST' })
  } finally {
    setCsrfToken(null)
  }
}

export function getSnapshot() {
  return apiFetch('/workspace/snapshot')
}

export function getCommandCenter() {
  return apiFetch('/control/summary')
}

export function getOwnerOverview() {
  return apiFetch('/owner/overview')
}

export function createDiagnosticBundle() {
  return apiFetch('/owner/diagnostic-bundle', { method: 'POST' })
}

export function parseAiFixerReply(reply) {
  return apiFetch('/owner/fixer/parse', {
    method: 'POST',
    body: JSON.stringify({ reply }),
  })
}

export function applyAiFixerSuggestion(suggestion, confirmation) {
  return apiFetch('/owner/fixer/apply', {
    method: 'POST',
    body: JSON.stringify({ suggestion, confirmation }),
  })
}

export function createOwnerEnrollment(target, options = {}) {
  return apiFetch('/owner/enrollments', {
    method: 'POST',
    body: JSON.stringify({ target, ...options }),
  })
}

export function ownerSetTelegramWebhook() {
  return apiFetch('/owner/telegram/set-webhook', { method: 'POST' })
}

export function startService(id, confirmation) {
  const body = confirmation ? { confirmation } : undefined
  return apiFetch(`/services/${encodeURIComponent(id)}/start`, {
    method: 'POST',
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
}

export function stopService(id) {
  return apiFetch(`/services/${encodeURIComponent(id)}/stop`, { method: 'POST' })
}

export function runJob(id) {
  return apiFetch(`/jobs/${encodeURIComponent(id)}/run`, { method: 'POST' })
}

export function getDeploymentStatus() {
  return apiFetch('/deployments/status')
}

export function runDeploymentPreflight(adapter = 'local') {
  return apiFetch('/deployments/preflight', {
    method: 'POST',
    body: JSON.stringify({ adapter }),
  })
}

export function runDeployment(adapter = 'local', confirmation = '') {
  return apiFetch('/deployments/deploy', {
    method: 'POST',
    body: JSON.stringify({ adapter, confirmation }),
  })
}

export function rollbackDeployment(note, confirmation = '') {
  return apiFetch('/deployments/rollback', {
    method: 'POST',
    body: JSON.stringify({ note, confirmation }),
  })
}

export function getCicdStatus() {
  return apiFetch('/ci/status')
}

export function triggerProductionDeploy(ref = 'main', confirmation = '') {
  return apiFetch('/ci/deploy', {
    method: 'POST',
    body: JSON.stringify({ ref, confirmation }),
  })
}

export function getIntegrationsStatus() {
  return apiFetch('/integrations/summary')
}

export function setTelegramWebhook(confirmation = '') {
  return apiFetch('/integrations/telegram/set-webhook', {
    method: 'POST',
    body: JSON.stringify({ confirmation }),
  })
}

export function deleteTelegramWebhook(dropPendingUpdates = false, confirmation = '') {
  return apiFetch('/integrations/telegram/delete-webhook', {
    method: 'POST',
    body: JSON.stringify({ dropPendingUpdates, confirmation }),
  })
}

export function testTelegramMessage() {
  return apiFetch('/integrations/telegram/test-message', { method: 'POST' })
}

export function testAiProvider() {
  return apiFetch('/integrations/ai/test', { method: 'POST' })
}

export function getAudit() {
  return apiFetch('/audit')
}

export function getBackups() {
  return apiFetch('/backups')
}

export function backupEnv(reason = 'manual') {
  return apiFetch('/config/env/backup', {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function restoreEnvBackup(path) {
  return apiFetch('/config/env/restore', {
    method: 'POST',
    body: JSON.stringify({ path }),
  })
}

export function getEnvConfig() {
  return apiFetch('/config/env')
}

export function saveEnvConfig(values) {
  return apiFetch('/config/env', {
    method: 'PUT',
    body: JSON.stringify({ values }),
  })
}
