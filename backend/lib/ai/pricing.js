const PRICE_PER_MTOK = Object.freeze({
  anthropic: {
    'claude-haiku-4-5': { in: 1, out: 5, cache_read: 0.1, cache_write: 1.25 },
    'claude-sonnet-4-6': { in: 3, out: 15, cache_read: 0.3, cache_write: 3.75 },
    'claude-opus-4-7': { in: 5, out: 25, cache_read: 0.5, cache_write: 6.25 },
  },
  openai: {
    'gpt-4o': { in: 2.5, out: 10, cache_read: 1.25, cache_write: 2.5 },
    'gpt-4o-mini': { in: 0.15, out: 0.6, cache_read: 0.075, cache_write: 0.15 },
    'text-embedding-3-small': { in: 0.02, out: 0, cache_read: 0.02, cache_write: 0.02 },
  },
  fireworks: {
    'accounts/fireworks/models/llama-v3p1-70b-instruct': { in: 0.9, out: 0.9, cache_read: 0.9, cache_write: 0.9 },
    'llama-v3p1-70b-instruct': { in: 0.9, out: 0.9, cache_read: 0.9, cache_write: 0.9 },
  },
  gemini: {
    'gemini-2.5-flash': { in: 0.3, out: 2.5, cache_read: 0.03, cache_write: 0.03 },
    'gemini-2.5-pro': { in: 1.25, out: 10, cache_read: 0.125, cache_write: 0.125 },
  },
});

const PROVIDER_PRICE_ALIASES = Object.freeze({
  'openai-compatible': 'openai',
});

function normalizeTokenCount(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function normalizeProvider(provider) {
  const key = String(provider || '').trim().toLowerCase();
  return PROVIDER_PRICE_ALIASES[key] || key;
}

function modelKey(model) {
  return String(model || '').trim();
}

function computeCallPrice(usage = {}, model, provider) {
  const prices = PRICE_PER_MTOK[normalizeProvider(provider)]?.[modelKey(model)];
  if (!prices) return null;

  const promptTokens = normalizeTokenCount(usage.prompt_tokens);
  const completionTokens = normalizeTokenCount(usage.completion_tokens);
  const cacheReadTokens = normalizeTokenCount(usage.cache_read_tokens);
  const cacheWriteTokens = normalizeTokenCount(usage.cache_write_tokens);

  const total =
    (promptTokens * prices.in) +
    (completionTokens * prices.out) +
    (cacheReadTokens * prices.cache_read) +
    (cacheWriteTokens * prices.cache_write);

  return total / 1_000_000;
}

module.exports = {
  PRICE_PER_MTOK,
  priceCall: computeCallPrice,
};
