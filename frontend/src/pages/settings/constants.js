export const EMPTY_CONFIG = {
  ai: {
    provider: '',
    adapter: '',
    model: '',
    baseURL: '',
    configured: false,
    apiKeyConfigured: false,
    apiKeyEnvName: 'AI_API_KEY',
  },
  telegram: {
    configured: false,
    botTokenSet: false,
    allowedUserIdSet: false,
    webhookSecretSet: false,
    appBaseUrlSet: false,
    webhookUrl: null,
  },
}

export const SETTINGS_SECTIONS = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'core', label: 'Core' },
  { id: 'backups', label: 'Backups' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'security', label: 'Security' },
]

export const DEFAULT_CORE_SETTINGS = {
  'user.timezone': 'UTC',
  'user.locale': 'en',
  'finance.currency': 'USD',
  'journal.prompt': 'What happened today? What did you learn?',
  'backup.schedule': 'off',
}

export function normalizeConfig(nextConfig = {}) {
  return {
    ...EMPTY_CONFIG,
    ...nextConfig,
    ai: {
      ...EMPTY_CONFIG.ai,
      ...nextConfig.ai,
    },
    telegram: {
      ...EMPTY_CONFIG.telegram,
      ...nextConfig.telegram,
    },
  }
}

export function getSourceLabel(source) {
  if (source === 'saved') return 'Saved in workspace'
  if (source === 'env') return 'Using environment value'
  return 'Not set'
}

export function getProviderLabel(provider) {
  const value = String(provider || '').trim()
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : 'Not set'
}
