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

  it('preserves null settings through PUT and GET', async () => {
    const { request } = setupTestApp();

    const update = await request.put('/api/settings', {
      body: { values: { 'backup.cloud_provider': null } },
    });
    const response = await request.get('/api/settings');

    assert.equal(update.status, 200);
    assert.equal(update.body.values['backup.cloud_provider'], null);
    assert.equal(response.status, 200);
    assert.equal(response.body.values['backup.cloud_provider'], null);
  });

  it('roundtrips module enabled settings', async () => {
    const { request } = setupTestApp();

    const update = await request.put('/api/settings', {
      body: {
        values: {
          'modules.finance.enabled': true,
          'modules.fitness.enabled': false,
          'modules.meal.enabled': true,
        },
      },
    });
    const response = await request.get('/api/settings');

    assert.equal(update.status, 200);
    assert.equal(update.body.values['modules.finance.enabled'], 'true');
    assert.equal(update.body.values['modules.fitness.enabled'], 'false');
    assert.equal(update.body.values['modules.meal.enabled'], 'true');
    assert.equal(response.body.values['modules.finance.enabled'], 'true');
    assert.equal(response.body.values['modules.fitness.enabled'], 'false');
    assert.equal(response.body.values['modules.meal.enabled'], 'true');
  });

  it('parses string false module settings as false', async () => {
    const { request } = setupTestApp();

    const update = await request.put('/api/settings', {
      body: {
        values: {
          'modules.finance.enabled': 'false',
          'modules.fitness.enabled': '0',
          'modules.meal.enabled': 'true',
        },
      },
    });

    assert.equal(update.status, 200);
    assert.equal(update.body.values['modules.finance.enabled'], 'false');
    assert.equal(update.body.values['modules.fitness.enabled'], 'false');
    assert.equal(update.body.values['modules.meal.enabled'], 'true');
  });
});
