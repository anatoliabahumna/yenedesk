// 401 event bus — wired up by AuthProvider so that a single expired session
// anywhere in the app drops the user back to the login screen without every
// call site having to handle it explicitly.
const unauthorizedListeners = new Set()
const UNAUTHORIZED_SAFE_PATH_PREFIXES = ['/api/auth/login', '/api/auth/session']

export function onUnauthorized(listener) {
  unauthorizedListeners.add(listener)
  return () => {
    unauthorizedListeners.delete(listener)
  }
}

function isUnauthorizedSafePath(url) {
  if (typeof url !== 'string') return false
  return UNAUTHORIZED_SAFE_PATH_PREFIXES.some((prefix) => url.startsWith(prefix))
}

function emitUnauthorized(url) {
  if (isUnauthorizedSafePath(url)) return
  for (const listener of unauthorizedListeners) {
    try {
      listener()
    } catch (error) {
      console.error('Unauthorized listener threw:', error)
    }
  }
}

function readCookieValue(name) {
  if (typeof document === 'undefined') return ''
  return document.cookie
    .split(';')
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith(`${name}=`))
    ?.slice(name.length + 1) || ''
}

export function apiFetch(url, options = {}) {
  const headers = { ...options.headers };
  const method = String(options.method || 'GET').toUpperCase();

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !headers['X-CSRF-Token']) {
    const csrfToken = readCookieValue('yenedesk_csrf')
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken
    }
  }

  return fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers,
  }).then((response) => {
    if (response.status === 401) {
      emitUnauthorized(url)
    }
    return response
  });
}

export class ApiError extends Error {
  constructor(message, { status = 0, details = [], data = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
    this.data = data
  }
}

async function readResponseData(response) {
  if (response.status === 204) {
    return null
  }

  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    return response.json()
  }

  const text = await response.text()
  return text ? { error: text } : null
}

export async function createApiError(response, fallbackMessage) {
  const data = await readResponseData(response).catch(() => null)
  const message =
    typeof data?.error === 'string'
      ? data.error
      : fallbackMessage || `Request failed: ${response.status}`

  return new ApiError(message, {
    status: response.status,
    details: Array.isArray(data?.details) ? data.details : [],
    data,
  })
}

export async function apiRequest(url, options = {}, fallbackMessage) {
  const response = await apiFetch(url, options)
  const data = await readResponseData(response).catch(() => null)

  if (!response.ok) {
    const message =
      typeof data?.error === 'string'
        ? data.error
        : fallbackMessage || `Request failed: ${response.status}`

    throw new ApiError(message, {
      status: response.status,
      details: Array.isArray(data?.details) ? data.details : [],
      data,
    })
  }

  return { response, data }
}

export async function apiJson(url, options = {}, fallbackMessage) {
  const { data } = await apiRequest(url, options, fallbackMessage)
  return data
}

export function jsonRequest(method, body, options = {}) {
  return {
    ...options,
    method,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    body: JSON.stringify(body),
  }
}

export async function apiJsonRequest(url, { method = 'GET', body, ...options } = {}, fallbackMessage) {
  const requestOptions =
    body === undefined
      ? { ...options, method }
      : jsonRequest(method, body, options)

  return apiJson(url, requestOptions, fallbackMessage)
}
