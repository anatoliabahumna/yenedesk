const test = require('node:test');
const assert = require('node:assert/strict');

const { createTestApp } = require('./helpers/test-app');

test('observer records a successful ai_calls row', () => {
  const context = createTestApp();
  try {
    const { record } = require('../lib/ai/observer');

    record({
      request_id: 'req-1',
      surface: 'telegram',
      call_purpose: 'parse',
      provider: 'anthropic',
      adapter: 'anthropic',
      model: 'claude-haiku-4-5',
      started_at: 1000,
      finished_at: 1456,
      retry_count: 2,
      response: {
        usage: {
          prompt_tokens: 1_000_000,
          completion_tokens: 100_000,
          cache_read_tokens: 50_000,
          cache_write_tokens: 25_000,
        },
        finish_reason: 'tool_use',
        toolCalls: [{ name: 'log_expense', arguments: '{}' }],
      },
    });

    const row = context.db.prepare('SELECT * FROM ai_calls WHERE request_id = ?').get('req-1');

    assert.equal(row.surface, 'telegram');
    assert.equal(row.call_purpose, 'parse');
    assert.equal(row.provider, 'anthropic');
    assert.equal(row.adapter, 'anthropic');
    assert.equal(row.model, 'claude-haiku-4-5');
    assert.equal(row.prompt_tokens, 1_000_000);
    assert.equal(row.completion_tokens, 100_000);
    assert.equal(row.cache_read_tokens, 50_000);
    assert.equal(row.cache_write_tokens, 25_000);
    assert.equal(row.cost_usd, 1 + 0.5 + 0.005 + 0.03125);
    assert.equal(row.duration_ms, 456);
    assert.equal(row.status_code, 200);
    assert.equal(row.retry_count, 2);
    assert.equal(row.finish_reason, 'tool_use');
    assert.equal(row.tool_calls_count, 1);
    assert.equal(row.error_message, null);
  } finally {
    context.cleanup();
  }
});

test('observer swallows insert failures and logs a warning', () => {
  const context = createTestApp();
  try {
    const { record } = require('../lib/ai/observer');
    const warnings = [];

    assert.doesNotThrow(() => record(
      {
        request_id: 'req-2',
        provider: 'anthropic',
        adapter: 'anthropic',
        model: 'claude-haiku-4-5',
        started_at: 1000,
        finished_at: 1100,
        response: {},
      },
      {
        db: {
          prepare() {
            throw new Error('database unavailable');
          },
        },
        logger: {
          warn(fields, message) {
            warnings.push({ fields, message });
          },
        },
      },
    ));

    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].message, 'failed to record ai call');
    assert.match(warnings[0].fields.err.message, /database unavailable/);
  } finally {
    context.cleanup();
  }
});
