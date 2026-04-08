const { afterEach, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createTestApp, getSavedSettingValue } = require('./helpers/test-app');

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

function assertValidationDetail(responseBody, field) {
  assert.equal(responseBody.error, 'Validation failed');
  assert.equal(Array.isArray(responseBody.details), true);
  assert.equal(responseBody.details.some((detail) => detail.field === field), true);
}

describe('route validation', () => {
  it('rejects invalid notes payloads with structured details', async () => {
    const { request } = setupTestApp();
    const response = await request.post('/api/notes', { body: { title: '' } });

    assert.equal(response.status, 400);
    assertValidationDetail(response.body, 'body.title');
  });

  it('supports pinning notes through validated payloads', async () => {
    const { request } = setupTestApp();
    const created = await request.post('/api/notes', {
      body: { title: 'Pinned candidate', content: 'Keep this visible' },
    });
    const updated = await request.patch(`/api/notes/${created.body.id}`, {
      body: { is_pinned: 1 },
    });

    assert.equal(created.status, 201);
    assert.equal(updated.status, 200);
    assert.equal(updated.body.is_pinned, 1);
  });

  it('rejects invalid task query params and limit bounds', async () => {
    const { request } = setupTestApp();
    const invalidCompleted = await request.get('/api/tasks?completed=maybe');
    const invalidLimit = await request.get('/api/tasks?limit=101');

    assert.equal(invalidCompleted.status, 400);
    assertValidationDetail(invalidCompleted.body, 'query.completed');

    assert.equal(invalidLimit.status, 400);
    assertValidationDetail(invalidLimit.body, 'query.limit');
  });

  it('rejects invalid finance payloads', async () => {
    const { request } = setupTestApp();
    const response = await request.post('/api/finance/categories', {
      body: { name: 'Salary', kind: 'bonus' },
    });

    assert.equal(response.status, 400);
    assertValidationDetail(response.body, 'body.kind');
  });

  it('rejects invalid fitness payloads', async () => {
    const { request } = setupTestApp();
    const response = await request.post('/api/fitness/workouts', { body: { date: '03/30/2026' } });

    assert.equal(response.status, 400);
    assertValidationDetail(response.body, 'body.date');
  });

  it('rejects invalid meals payloads', async () => {
    const { request } = setupTestApp();
    const response = await request.post('/api/meal/plans', {
      body: { date: '2026-03-30', type: 'brunch' },
    });

    assert.equal(response.status, 400);
    assertValidationDetail(response.body, 'body.type');
  });

  it('rejects invalid inbox payloads', async () => {
    const { request } = setupTestApp();
    const response = await request.patch('/api/inbox/123', {
      body: {
        draft_actions: [
          {
            kind: 'note',
            title: '',
            content: '',
          },
        ],
      },
    });

    assert.equal(response.status, 400);
    assertValidationDetail(response.body, 'body.draft_actions.0.title');
  });

  it('rejects invalid integrations payloads', async () => {
    const { request } = setupTestApp();
    const response = await request.put('/api/integrations/config', {
      body: {
        telegram: {
          appBaseUrl: 'ftp://desk.local',
        },
      },
    });

    assert.equal(response.status, 400);
    assertValidationDetail(response.body, 'body.telegram.appBaseUrl');
  });
});

describe('ids, conflicts, and safe errors', () => {
  it('rejects invalid route params consistently', async () => {
    const { request } = setupTestApp();
    const response = await request.patch('/api/notes/not-a-number', {
      body: { title: 'Updated' },
    });

    assert.equal(response.status, 400);
    assertValidationDetail(response.body, 'params.id');
  });

  it('returns safe duplicate and foreign-key constraint errors', async () => {
    const { request } = setupTestApp();
    const db = require('../database');
    const originalPrepare = db.prepare.bind(db);

    db.prepare = (sql, ...args) => {
      if (String(sql).includes('FROM notes')) {
        const error = new Error(
          'UNIQUE constraint failed: message_ingestions.provider, message_ingestions.provider_chat_id, message_ingestions.provider_message_id',
        );
        error.code = 'SQLITE_CONSTRAINT_UNIQUE';
        throw error;
      }

      return originalPrepare(sql, ...args);
    };

    const duplicateResponse = await request.get('/api/notes');
    db.prepare = originalPrepare;

    const missingCategory = await request.post('/api/finance/transactions', {
      body: {
        category_id: 999,
        amount: 45,
        date: '2026-03-30',
        note: 'Missing category',
      },
    });

    assert.equal(duplicateResponse.status, 409);
    assert.deepEqual(duplicateResponse.body, { error: 'A record with that value already exists' });

    assert.equal(missingCategory.status, 422);
    assert.deepEqual(missingCategory.body, { error: 'Referenced record does not exist' });
  });

  it('returns not-found responses for missing records', async () => {
    const { request } = setupTestApp();
    const response = await request.put('/api/tasks/999/toggle');

    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { error: 'Task not found' });
  });

  it('hides unexpected backend failures behind a generic 500 response', async () => {
    const { request, db } = setupTestApp();
    const originalPrepare = db.prepare.bind(db);

    db.prepare = () => {
      throw new Error('sensitive sqlite details');
    };

    const response = await request.get('/api/notes');

    db.prepare = originalPrepare;

    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { error: 'Internal server error' });
  });
});

describe('dashboard configuration', () => {
  it('persists the dashboard weather location', async () => {
    const { request } = setupTestApp();

    const update = await request.put('/api/dashboard/weather-location', {
      body: {
        latitude: 50.0647,
        longitude: 19.945,
        location: 'Krakow, PL',
        timezone: 'Europe/Warsaw',
      },
    });
    const response = await request.get('/api/dashboard/weather-location');

    assert.equal(update.status, 200);
    assert.equal(update.body.location, 'Krakow, PL');
    assert.equal(response.status, 200);
    assert.equal(response.body.location, 'Krakow, PL');
    assert.equal(response.body.latitude, 50.0647);
    assert.equal(response.body.longitude, 19.945);
  });
});

describe('inbox workflows', () => {
  it('lists pending captures separately from recent activity', async () => {
    const { request } = setupTestApp();
    const {
      createIngestion,
      markIngestionStatus,
    } = require('../lib/integrations/message-ingestions');

    const pending = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: '1001',
      rawText: 'Buy oat milk tomorrow',
      draftActions: [{ kind: 'reminder', content: 'Buy oat milk', due_date: '2026-04-07' }],
    });
    const recent = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: '1002',
      rawText: 'Log lunch',
      draftActions: [{ kind: 'meal', date: '2026-04-06', type: 'lunch', note: 'Soup' }],
    });

    markIngestionStatus(recent.id, 'cancelled');

    const response = await request.get('/api/inbox');

    assert.equal(response.status, 200);
    assert.equal(response.body.pending.length, 1);
    assert.equal(response.body.pending[0].id, pending.id);
    assert.equal(response.body.recent.length, 1);
    assert.equal(response.body.recent[0].id, recent.id);
    assert.equal(response.body.recent[0].status, 'cancelled');
  });

  it('confirms a pending capture and applies its draft actions', async () => {
    const { request, db } = setupTestApp();
    const { createIngestion } = require('../lib/integrations/message-ingestions');

    const ingestion = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: '1003',
      rawText: 'Remember the dentist and note the insurance number',
      draftActions: [
        { kind: 'reminder', content: 'Dentist appointment', due_date: '2026-04-08' },
        { kind: 'note', title: 'Insurance', content: 'Policy 8842' },
      ],
    });

    const response = await request.post(`/api/inbox/${ingestion.id}/confirm`);

    const task = db.prepare('SELECT * FROM tasks WHERE content = ?').get('Dentist appointment');
    const note = db.prepare('SELECT * FROM notes WHERE title = ?').get('Insurance');

    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'applied');
    assert.ok(response.body.applied_at);
    assert.equal(task.type, 'reminder');
    assert.equal(task.due_date, '2026-04-08');
    assert.equal(note.content, 'Policy 8842');
  });

  it('supports editing pending draft actions and expires stale captures safely', async () => {
    const { request, db } = setupTestApp();
    const { createIngestion } = require('../lib/integrations/message-ingestions');

    const editable = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: '1004',
      rawText: 'Write tomorrow plan',
      draftActions: [{ kind: 'task', content: 'Write plan', type: 'general', due_date: null }],
    });

    const patchResponse = await request.patch(`/api/inbox/${editable.id}`, {
      body: {
        draft_actions: [{ kind: 'task', content: 'Write weekly plan', type: 'focus', due_date: '2026-04-07' }],
      },
    });

    assert.equal(patchResponse.status, 200);
    assert.equal(patchResponse.body.draft_actions[0].content, 'Write weekly plan');
    assert.equal(patchResponse.body.draft_actions[0].type, 'focus');

    const expired = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: '1005',
      rawText: 'Old capture',
      draftActions: [{ kind: 'note', title: 'Old', content: 'Expired draft' }],
    });

    db.prepare("UPDATE message_ingestions SET expires_at = datetime('now', '-1 day') WHERE id = ?").run(expired.id);

    const expiredResponse = await request.post(`/api/inbox/${expired.id}/confirm`);

    assert.equal(expiredResponse.status, 409);
    assert.equal(expiredResponse.body.error, 'Capture expired');
    assert.equal(expiredResponse.body.ingestion.status, 'expired');
  });
});

describe('integrations config safety', () => {
  it('masks secret values from the config read response and ignores legacy saved secrets', async () => {
    const { request, db } = setupTestApp({
      env: {
        FIREWORKS_API_KEY: 'env_fireworks_secret',
        TELEGRAM_BOT_TOKEN: 'env_telegram_token',
        TELEGRAM_WEBHOOK_SECRET: 'env_webhook_secret',
      },
    });

    db.prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
    ).run('FIREWORKS_API_KEY', 'fwk_secret_value');
    db.prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
    ).run('FIREWORKS_MODEL', 'accounts/fireworks/routers/kimi-k2p5-turbo');
    db.prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
    ).run('TELEGRAM_BOT_TOKEN', 'telegram-secret-token');
    db.prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
    ).run('TELEGRAM_ALLOWED_USER_ID', '123456789');
    db.prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
    ).run('TELEGRAM_WEBHOOK_SECRET', 'webhook-secret-token');
    db.prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
    ).run('APP_BASE_URL', 'https://desk.example.com');

    const response = await request.get('/api/integrations/config');

    assert.equal(response.status, 200);
    assert.equal(Object.prototype.hasOwnProperty.call(response.body.fireworks, 'apiKey'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(response.body.telegram, 'botToken'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(response.body.telegram, 'webhookSecret'), false);
    assert.equal(response.body.fireworks.apiKeySet, true);
    assert.equal(response.body.telegram.botTokenSet, true);
    assert.equal(response.body.telegram.webhookSecretSet, true);
    assert.equal(response.body.fireworks.sources.apiKey, 'env');
    assert.equal(response.body.telegram.sources.botToken, 'env');
    assert.equal(response.body.telegram.sources.webhookSecret, 'env');
    assert.equal(response.body.fireworks.model, 'accounts/fireworks/routers/kimi-k2p5-turbo');
    assert.equal(response.body.telegram.allowedUserId, '123456789');
    assert.equal(response.body.telegram.appBaseUrl, 'https://desk.example.com');
  });

  it('persists non-secret settings and rejects secret mutations through the API', async () => {
    const { request, db } = setupTestApp({
      env: {
        FIREWORKS_API_KEY: 'env_fireworks_secret',
        TELEGRAM_BOT_TOKEN: 'env_telegram_token',
        TELEGRAM_WEBHOOK_SECRET: 'env_webhook_secret',
      },
    });

    const partialUpdate = await request.put('/api/integrations/config', {
      body: {
        telegram: {
          allowedUserId: '222333444',
        },
      },
    });

    const forbiddenSecretUpdate = await request.put('/api/integrations/config', {
      body: {
        fireworks: {
          apiKey: 'should-not-save',
        },
      },
    });

    assert.equal(partialUpdate.status, 200);
    assert.equal(forbiddenSecretUpdate.status, 400);

    assert.equal(getSavedSettingValue(db, 'TELEGRAM_BOT_TOKEN'), null);
    assert.equal(getSavedSettingValue(db, 'FIREWORKS_API_KEY'), null);
    assert.equal(getSavedSettingValue(db, 'TELEGRAM_WEBHOOK_SECRET'), null);
    assert.equal(getSavedSettingValue(db, 'TELEGRAM_ALLOWED_USER_ID'), '222333444');
  });
});
