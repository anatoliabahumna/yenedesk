const test = require('node:test');
const assert = require('node:assert/strict');
const {
  assertSafeAIUrl,
  fetchWithValidatedRedirects,
} = require('../lib/ai/outbound-url-policy');

test('AI outbound URL policy rejects local, private, metadata, and internal hosts', async () => {
  for (const url of [
    'http://api.openai.com/v1',
    'https://localhost/v1',
    'https://127.0.0.1/v1',
    'https://10.0.0.5/v1',
    'https://172.16.5.4/v1',
    'https://192.168.1.5/v1',
    'https://169.254.169.254/latest',
    'https://metadata.google.internal/v1',
    'https://model.internal/v1',
    'https://singlelabel/v1',
  ]) {
    await assert.rejects(() => assertSafeAIUrl(url), /AI provider URL/);
  }
});

test('AI outbound URL policy rejects public names resolving to private addresses', async () => {
  await assert.rejects(
    () => assertSafeAIUrl('https://provider.example/v1', {
      lookup: async () => [{ address: '10.1.2.3', family: 4 }],
    }),
    /unsafe network address/,
  );
});

test('AI outbound URL policy validates known provider DNS at request time', async () => {
  let lookupCalled = false;
  await assertSafeAIUrl('https://api.openai.com/v1', {
    lookup: async () => {
      lookupCalled = true;
      return [{ address: '104.18.33.45', family: 4 }];
    },
  });

  assert.equal(lookupCalled, true);
});

test('AI fetch wrapper validates redirects before following provider responses', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return new Response('', {
      status: 302,
      headers: { location: 'http://127.0.0.1:11434/v1/chat/completions' },
    });
  };

  await assert.rejects(
    () => fetchWithValidatedRedirects(fetchImpl, 'https://api.openai.com/v1/chat/completions', {}, {}, { resolve: false }),
    /must use HTTPS|unsafe network/,
  );
  assert.equal(calls, 1);
});
