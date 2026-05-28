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
  user: {
    ai: {
      configured: false,
      provider: '',
      adapter: '',
      model: '',
      baseURL: '',
      apiKeyConfigured: false,
      source: 'missing',
    },
    telegram: {
      configured: false,
      botTokenSet: false,
      botUsername: '',
      source: 'missing',
    },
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
  { id: 'integrations', label: 'Integrations' },
  { id: 'operations', label: 'Operations' },
]

export const DEFAULT_CORE_SETTINGS = {
  'user.timezone': 'UTC',
  'user.locale': 'en',
  'finance.currency': 'USD',
  'journal.prompt': 'What happened today? What did you learn?',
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
    user: {
      ...EMPTY_CONFIG.user,
      ...nextConfig.user,
      ai: {
        ...EMPTY_CONFIG.user.ai,
        ...nextConfig.user?.ai,
      },
      telegram: {
        ...EMPTY_CONFIG.user.telegram,
        ...nextConfig.user?.telegram,
      },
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
  if (value.toLowerCase() === 'openai') return 'OpenAI'
  if (value.toLowerCase() === 'anthropic') return 'Anthropic'
  if (value.toLowerCase() === 'gemini') return 'Gemini'
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : 'Not set'
}
