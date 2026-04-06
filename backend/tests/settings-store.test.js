const { afterEach, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createTestApp } = require('./helpers/test-app');

const cleanups = [];

afterEach(() => {
  while (cleanups.length) {
    cleanups.pop()();
  }
});

function setupTestApp(options) {
  const context = createTestApp(options);
  cleanups.push(() => context.cleanup());
  return context;
}

describe('settings-store', () => {
  it('rejects persisting secret settings into SQLite', () => {
    setupTestApp();
    const { saveSettings } = require('../lib/settings-store');

    assert.throws(
      () => saveSettings({ FIREWORKS_API_KEY: 'secret' }),
      /cannot be persisted/i,
    );
  });
});
