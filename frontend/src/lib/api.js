import { isSupabaseConfigured, supabase } from './supabase'
import { publicConfigValue } from './runtime-config'

// 401 event bus: AuthProvider signs out the Supabase session when an API token
// is rejected anywhere in the product.
const unauthorizedListeners = new Set()
const UNAUTHORIZED_SAFE_PATH_PREFIXES = []

export function onUnauthorized(listener) {
  unauthorizedListeners.add(listener)
  return () => {
    unauthorizedListeners.delete(listener)
  }
}

function isUnauthorizedSafePath(url) {
  if (typeof url !== 'string') return false
  const pathname = url.startsWith('http') ? new URL(url).pathname : url
  return UNAUTHORIZED_SAFE_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))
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

function apiUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('/api')) return url
  const baseUrl = publicConfigValue('apiBaseUrl', 'VITE_API_BASE_URL')
  if (!baseUrl) return url
  return `${baseUrl.replace(/\/+$/, '')}${url}`
}

async function getAccessToken() {
  if (!isSupabaseConfigured || !supabase) return ''
  const { data, error } = await supabase.auth.getSession()
  if (error) return ''
  return data.session?.access_token || ''
}

export async function apiFetch(url, options = {}) {
  const headers = { ...options.headers };
  const resolvedUrl = apiUrl(url)

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (!headers.Authorization) {
    const token = await getAccessToken()
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
  }

  return fetch(resolvedUrl, {
    credentials: 'omit',
    ...options,
    headers,
  }).then((response) => {
    if (response.status === 401) {
      emitUnauthorized(resolvedUrl)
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
