// Resolve the active AI provider, model, base URL, and API key.
//
// PRECEDENCE (highest first):
//   1. Provider-specific env (e.g. FIREWORKS_API_KEY) — chosen by AI_PROVIDER
//   2. Generic env (AI_API_KEY, AI_MODEL, AI_BASE_URL)
//   3. app_settings table (mutable from the app at runtime; non-secrets only)
//   4. Adapter defaults
//
// Secrets (API keys) are env-only — never persisted to app_settings, never
// returned by any GET endpoint. Provider, model, and base URL are stored in
// app_settings so they can be hot-swapped without a server restart.

const { getSetting } = require('../settings-store');

const SUPPORTED_PROVIDERS = ['openai', 'fireworks', 'together', 'groq', 'openrouter', 'deepseek', 'ollama', 'anthropic', 'gemini', 'custom'];

const ADAPTER_BY_PROVIDER = {
  openai: 'openai-compatible',
  fireworks: 'openai-compatible',
  together: 'openai-compatible',
  groq: 'openai-compatible',
  openrouter: 'openai-compatible',
  deepseek: 'openai-compatible',
  ollama: 'openai-compatible',
  custom: 'openai-compatible',
  anthropic: 'anthropic',
  gemini: 'gemini',
};

const PROVIDER_DEFAULTS = {
  openai: { baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKeyEnv: 'OPENAI_API_KEY' },
  fireworks: { baseURL: 'https://api.fireworks.ai/inference/v1', model: 'accounts/fireworks/models/llama-v3p1-70b-instruct', apiKeyEnv: 'FIREWORKS_API_KEY' },
  together: { baseURL: 'https://api.together.xyz/v1', model: 'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo', apiKeyEnv: 'TOGETHER_API_KEY' },
  groq: { baseURL: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', apiKeyEnv: 'GROQ_API_KEY' },
  openrouter: { baseURL: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-3.5-sonnet', apiKeyEnv: 'OPENROUTER_API_KEY' },
  deepseek: { baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKeyEnv: 'DEEPSEEK_API_KEY' },
  ollama: { baseURL: 'http://127.0.0.1:11434/v1', model: 'llama3.1', apiKeyEnv: null }, // local; no key
  custom: { baseURL: '', model: '', apiKeyEnv: 'AI_API_KEY' },
  anthropic: { baseURL: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-5', apiKeyEnv: 'ANTHROPIC_API_KEY' },
  gemini: { baseURL: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', apiKeyEnv: 'GEMINI_API_KEY' },
};
const EMBEDDING_DEFAULTS = {
  provider: 'openai',
  baseURL: 'https://api.openai.com/v1',
  model: 'text-embedding-3-small',
  apiKeyEnv: 'OPENAI_API_KEY',
};

function getEnv(name) {
  return String(process.env[name] || '').trim();
}

function pickFirst(...values) {
  for (const v of values) {
    if (v && String(v).trim()) return String(v).trim();
  }
  return '';
}

function getActiveProvider() {
  const raw = pickFirst(
    process.env.AI_PROVIDER,
    getSetting('AI_PROVIDER').value,
    'fireworks',
  ).toLowerCase();
  return SUPPORTED_PROVIDERS.includes(raw) ? raw : 'fireworks';
}

function getActiveAdapterId(provider = getActiveProvider()) {
  return ADAPTER_BY_PROVIDER[provider] || 'openai-compatible';
}

function getActiveAIConfig() {
  const provider = getActiveProvider();
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.custom;

  // API key: try provider-specific env first, then generic AI_API_KEY.
  // Legacy fallback: if provider is fireworks and only the old name is set, use it.
  const apiKey = pickFirst(
    defaults.apiKeyEnv ? getEnv(defaults.apiKeyEnv) : '',
    getEnv('AI_API_KEY'),
  );

  const model = pickFirst(
    process.env.AI_MODEL,
    getSetting('AI_MODEL').value,
    // legacy compat for fireworks
    provider === 'fireworks' ? getSetting('FIREWORKS_MODEL').value : '',
    defaults.model,
  );

  const baseURL = pickFirst(
    process.env.AI_BASE_URL,
    getSetting('AI_BASE_URL').value,
    defaults.baseURL,
  ).replace(/\/+$/, '');

  return {
    provider,
    adapter: getActiveAdapterId(provider),
    model,
    baseURL,
    apiKey,
    apiKeyEnvName: defaults.apiKeyEnv || 'AI_API_KEY',
  };
}

function getEmbeddingAIConfig() {
  const rawProvider = pickFirst(
    process.env.AI_EMBED_PROVIDER,
    getSetting('AI_EMBED_PROVIDER').value,
    EMBEDDING_DEFAULTS.provider,
  ).toLowerCase();
  const provider = SUPPORTED_PROVIDERS.includes(rawProvider) ? rawProvider : EMBEDDING_DEFAULTS.provider;
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.custom;

  const apiKey = pickFirst(
    getEnv('AI_EMBED_API_KEY'),
    defaults.apiKeyEnv ? getEnv(defaults.apiKeyEnv) : '',
    getEnv(EMBEDDING_DEFAULTS.apiKeyEnv),
    getEnv('AI_API_KEY'),
  );

  const model = pickFirst(
    process.env.AI_EMBED_MODEL,
    getSetting('AI_EMBED_MODEL').value,
    EMBEDDING_DEFAULTS.model,
  );

  const baseURL = pickFirst(
    process.env.AI_EMBED_BASE_URL,
    getSetting('AI_EMBED_BASE_URL').value,
    provider === EMBEDDING_DEFAULTS.provider ? EMBEDDING_DEFAULTS.baseURL : defaults.baseURL,
  ).replace(/\/+$/, '');

  return {
    provider,
    adapter: getActiveAdapterId(provider),
    model,
    baseURL,
    apiKey,
    apiKeyEnvName: defaults.apiKeyEnv || EMBEDDING_DEFAULTS.apiKeyEnv,
  };
}

function assertEmbeddingConfig() {
  const cfg = getEmbeddingAIConfig();
  if (cfg.adapter !== 'openai-compatible') {
    const error = new Error(`Embeddings require an OpenAI-compatible provider. "${cfg.provider}" uses adapter "${cfg.adapter}".`);
    error.status = 400;
    error.expose = true;
    throw error;
  }
  if (!cfg.model) {
    const error = new Error('AI embeddings are not configured. Set AI_EMBED_MODEL.');
    error.status = 400;
    error.expose = true;
    throw error;
  }
  if (!cfg.apiKey && cfg.provider !== 'ollama') {
    const error = new Error(`AI embeddings are not configured. Set AI_EMBED_API_KEY, ${cfg.apiKeyEnvName}, or AI_API_KEY.`);
    error.status = 400;
    error.expose = true;
    throw error;
  }
  return cfg;
}

function getAIStatus() {
  const cfg = getActiveAIConfig();
  return {
    provider: cfg.provider,
    adapter: cfg.adapter,
    model: cfg.model || null,
    baseURL: cfg.baseURL || null,
    apiKeyConfigured: Boolean(cfg.apiKey) || cfg.provider === 'ollama',
    apiKeyEnvName: cfg.apiKeyEnvName,
    configured: Boolean(cfg.model && (cfg.apiKey || cfg.provider === 'ollama')),
  };
}

function assertAIConfig() {
  const cfg = getActiveAIConfig();
  if (!cfg.model) {
    const error = new Error(`AI is not configured. Set AI_MODEL or use the default for provider "${cfg.provider}".`);
    error.status = 400;
    error.expose = true;
    throw error;
  }
  if (!cfg.apiKey && cfg.provider !== 'ollama') {
    const error = new Error(`AI is not configured. Set ${cfg.apiKeyEnvName} (or AI_API_KEY) for provider "${cfg.provider}".`);
    error.status = 400;
    error.expose = true;
    throw error;
  }
  return cfg;
}

module.exports = {
  SUPPORTED_PROVIDERS,
  PROVIDER_DEFAULTS,
  getActiveProvider,
  getActiveAdapterId,
  getActiveAIConfig,
  getEmbeddingAIConfig,
  getAIStatus,
  assertAIConfig,
  assertEmbeddingConfig,
};
