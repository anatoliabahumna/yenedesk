export function runtimeConfig() {
  if (typeof window === 'undefined') return {}
  return window.__YENEDESK_CONFIG__ || {}
}

export function publicConfigValue(runtimeKey, viteKey, fallback = '') {
  const config = runtimeConfig()
  const runtimeValue = config[runtimeKey]
  if (typeof runtimeValue === 'string' && runtimeValue.trim()) return runtimeValue.trim()
  return String(import.meta.env[viteKey] || fallback || '').trim()
}
