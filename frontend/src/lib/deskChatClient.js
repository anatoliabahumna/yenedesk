import { apiJsonRequest } from '@/lib/api'

export function getDeviceId() {
  let deviceId = localStorage.getItem('yenedesk_device_id')
  if (!deviceId) {
    deviceId = crypto.randomUUID()
    localStorage.setItem('yenedesk_device_id', deviceId)
  }
  return deviceId
}

export function getActiveConvId() {
  return localStorage.getItem('yenedesk_active_conv')
}

export function setActiveConvId(id) {
  if (id) {
    localStorage.setItem('yenedesk_active_conv', id)
  } else {
    localStorage.removeItem('yenedesk_active_conv')
  }
}

export function clearActiveConvId() {
  localStorage.removeItem('yenedesk_active_conv')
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
    body: JSON.stringify({ title })
  })
}

export function renameConversation(id, title) {
  return apiJsonRequest(`/api/ai/conversations/${id}`, {
    method: 'PATCH',
    headers: getDeskHeaders(),
    body: JSON.stringify({ title })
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
