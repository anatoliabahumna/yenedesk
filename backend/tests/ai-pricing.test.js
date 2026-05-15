const test = require('node:test');
const assert = require('node:assert/strict');

const { PRICE_PER_MTOK, priceCall } = require('../lib/ai/pricing');

test('priceCall prices every configured model', () => {
  for (const [provider, models] of Object.entries(PRICE_PER_MTOK)) {
    for (const model of Object.keys(models)) {
      const cost = priceCall(
        {
          prompt_tokens: 1_000_000,
          completion_tokens: 1_000_000,
          cache_read_tokens: 1_000_000,
          cache_write_tokens: 1_000_000,
        },
        model,
        provider,
      );

      assert.equal(typeof cost, 'number', `${provider}/${model}`);
      assert.equal(cost > 0, true, `${provider}/${model}`);
    }
  }
});

test('priceCall computes per-token cost from prompt, completion, and cache usage', () => {
  const cost = priceCall(
    {
      prompt_tokens: 1_000_000,
      completion_tokens: 500_000,
      cache_read_tokens: 100_000,
      cache_write_tokens: 200_000,
    },
    'claude-sonnet-4-6',
    'anthropic',
  );

  assert.equal(cost, 3 + 7.5 + 0.03 + 0.75);
});

test('priceCall treats unknown models as unpriced', () => {
  assert.equal(priceCall({ prompt_tokens: 1000 }, 'unknown-model', 'anthropic'), null);
  assert.equal(priceCall({ prompt_tokens: 1000 }, 'gpt-4o', 'unknown-provider'), null);
});

test('priceCall supports openai-compatible provider alias for OpenAI models', () => {
  assert.equal(
    priceCall({ prompt_tokens: 1_000_000, completion_tokens: 1_000_000 }, 'gpt-4o-mini', 'openai-compatible'),
    0.75,
  );
});
