const test = require('node:test');
const assert = require('node:assert/strict');

const { withRetry } = require('../lib/ai/retry');

test('withRetry returns first-try successes without sleeping', async () => {
  const sleeps = [];
  const result = await withRetry(
    async () => ({ ok: true }),
    { sleep: async (ms) => sleeps.push(ms) },
  );

  assert.deepEqual(result, { ok: true, retry_count: 0 });
  assert.deepEqual(sleeps, []);
});

test('withRetry retries retryable upstream statuses and returns third-try success', async () => {
  const sleeps = [];
  let calls = 0;

  const result = await withRetry(
    async () => {
      calls += 1;
      if (calls < 3) {
        const error = new Error('bad gateway');
        error.upstreamStatus = 502;
        throw error;
      }
      return { ok: true };
    },
    {
      baseMs: 100,
      random: () => 0.5,
      sleep: async (ms) => sleeps.push(ms),
    },
  );

  assert.equal(calls, 3);
  assert.deepEqual(sleeps, [100, 200]);
  assert.deepEqual(result, { ok: true, retry_count: 2 });
});

test('withRetry retries AbortError and TypeError fetch failures', async () => {
  let calls = 0;

  const result = await withRetry(
    async () => {
      calls += 1;
      if (calls === 1) {
        const error = new Error('aborted');
        error.name = 'AbortError';
        throw error;
      }
      if (calls === 2) {
        throw new TypeError('fetch failed');
      }
      return { ok: true };
    },
    { sleep: async () => {} },
  );

  assert.equal(calls, 3);
  assert.equal(result.retry_count, 2);
});

test('withRetry exhausts retries and surfaces retry_count on the error', async () => {
  let calls = 0;

  await assert.rejects(
    withRetry(
      async () => {
        calls += 1;
        const error = new Error('rate limited');
        error.upstreamStatus = 429;
        throw error;
      },
      { max: 2, sleep: async () => {} },
    ),
    (error) => {
      assert.equal(error.message, 'rate limited');
      assert.equal(error.retry_count, 2);
      return true;
    },
  );

  assert.equal(calls, 3);
});

test('withRetry does not retry non-retryable upstream statuses', async () => {
  let calls = 0;

  await assert.rejects(
    withRetry(
      async () => {
        calls += 1;
        const error = new Error('bad request');
        error.upstreamStatus = 400;
        throw error;
      },
      { sleep: async () => {} },
    ),
    /bad request/,
  );

  assert.equal(calls, 1);
});
