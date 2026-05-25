import { apiJsonRequest } from '@/lib/api'

const memoryStorage = new Map()

function safeStorageGet(key) {
  try {
    return globalThis.localStorage?.getItem(key) ?? memoryStorage.get(key) ?? null
  } catch {
    return memoryStorage.get(key) ?? null
  }
}

function safeStorageSet(key, value) {
  memoryStorage.set(key, value)
  try {
    globalThis.localStorage?.setItem(key, value)
  } catch {
    // In-memory fallback is enough for restricted browser contexts.
  }
}

function safeStorageRemove(key) {
  memoryStorage.delete(key)
  try {
    globalThis.localStorage?.removeItem(key)
  } catch {
    // In-memory fallback is already cleared.
  }
}

function randomDeviceId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID()
  }

  const bytes = new Uint8Array(16)
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'))
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}`
}

export function getDeviceId() {
  let deviceId = safeStorageGet('yenedesk_device_id')
  if (!deviceId) {
    deviceId = randomDeviceId()
    safeStorageSet('yenedesk_device_id', deviceId)
  }
  return deviceId
}

export function getActiveConvId() {
  return safeStorageGet('yenedesk_active_conv')
}

export function setActiveConvId(id) {
  if (id) {
    safeStorageSet('yenedesk_active_conv', String(id))
  } else {
    safeStorageRemove('yenedesk_active_conv')
  }
}

export function clearActiveConvId() {
  safeStorageRemove('yenedesk_active_conv')
}

export function listConversations({ limit = 25, offset = 0 } = {}) {
  const query = new URLSearchParams({ limit, offset }).toString()
  return apiJsonRequest(`/api/ai/conversations?${query}`, {
    headers: getDeskHeaders()
  })
}

export function getMessages(id, { before, limit = 50 } = {}) {
  const params = new URLSearchParams({ limit })
  if (before) params.append('before', before)
  const query = params.toString()
  return apiJsonRequest(`/api/ai/conversations/${id}/messages?${query}`, {
    headers: getDeskHeaders()
  })
}

export function createNewConversation({ title = null } = {}) {
  return apiJsonRequest('/api/ai/conversations', {
    method: 'POST',
    headers: getDeskHeaders(),
    body: { title }
  })
}

export function renameConversation(id, title) {
  return apiJsonRequest(`/api/ai/conversations/${id}`, {
    method: 'PATCH',
    headers: getDeskHeaders(),
    body: { title }
  })
}

export function deleteConversation(id) {
  return apiJsonRequest(`/api/ai/conversations/${id}`, {
    method: 'DELETE',
    headers: getDeskHeaders()
  })
}

export function getDeskHeaders(opts = {}) {
  const headers = {
    ...opts.headers,
    'X-YeneDesk-Device-Id': getDeviceId()
  }
  const activeConvId = getActiveConvId()
  if (activeConvId) {
    headers['X-YeneDesk-Conversation-Id'] = activeConvId
  }
  return headers
}
