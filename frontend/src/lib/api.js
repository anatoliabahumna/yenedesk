const API_KEY = import.meta.env.VITE_API_KEY;

export function apiFetch(url, options = {}) {
  const headers = { ...options.headers };

  if (API_KEY) {
    headers['Authorization'] = `Bearer ${API_KEY}`;
  }

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  return fetch(url, { ...options, headers });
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
