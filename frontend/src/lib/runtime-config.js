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

export function publicFeatureEnabled(featureName, fallback = true) {
  const features = runtimeConfig().features || {}
  const value = features[featureName]
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false
  }
  return Boolean(fallback)
}
