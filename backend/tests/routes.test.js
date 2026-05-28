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

function assertValidationDetail(responseBody, field) {
  assert.equal(responseBody.error, 'Validation failed');
  assert.equal(Array.isArray(responseBody.details), true);
  assert.equal(responseBody.details.some((detail) => detail.field === field), true);
}

function assertValidationMessage(responseBody, field, message) {
  assert.equal(responseBody.error, 'Validation failed');
  assert.equal(Array.isArray(responseBody.details), true);
  assert.equal(
    responseBody.details.some((detail) => detail.field === field && detail.message === message),
    true,
  );
}

async function withMockedNow(isoString, run) {
  const RealDate = Date;
  const fixedTime = new RealDate(isoString).getTime();

  global.Date = class MockDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static now() {
      return fixedTime;
    }
  };

  try {
    return await run();
  } finally {
    global.Date = RealDate;
  }
}

function mockDashboardFetch() {
  const originalFetch = global.fetch;

  global.fetch = async (url) => ({
    ok: true,
    json: async () => {
      if (String(url).includes('open-meteo.com')) {
        return {
          current: {
            temperature_2m: 21,
            weather_code: 0,
          },
        };
      }

      return [{ q: 'Focus on the next useful step.', a: 'YeneDesk' }];
    },
  });

  return () => {
    global.fetch = originalFetch;
  };
}

function mockAiFetch(responses) {
  const originalFetch = global.fetch;
  const calls = [];
  const queued = [...responses];

  global.fetch = async (url, options = {}) => {
    calls.push({ url, options });

    if (!String(url).includes('api.fireworks.ai')) {
      throw new Error(`Unhandled fetch URL in test: ${url}`);
    }

    const response = queued.shift() || {};
    const toolCalls = response.toolCalls || (response.toolCall ? [response.toolCall] : null);
    const message = toolCalls
      ? {
          tool_calls: toolCalls.map((call) => ({
            function: {
              name: call.name,
              arguments: JSON.stringify(call.arguments),
            },
          })),
        }
      : { content: response.textContent || '' };

    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message }] }),
    };
  };

  return {
    calls,
    restore() {
      global.fetch = originalFetch;
    },
  };
}

function sseData(payload) {
  return `data: ${typeof payload === 'string' ? payload : JSON.stringify(payload)}\n\n`;
}

function mockAiStreamFetch(responses) {
  const originalFetch = global.fetch;
  const calls = [];
  const queued = responses.map((chunks) => [...chunks]);

  global.fetch = async (url, options = {}) => {
    calls.push({ url, options });

    if (!String(url).includes('api.fireworks.ai')) {
      throw new Error(`Unhandled fetch URL in test: ${url}`);
    }

    const chunks = queued.shift() || [];
    return {
      ok: true,
      status: 200,
      body: new ReadableStream({
        start(controller) {
          const encoder = new TextEncoder();
          for (const chunk of chunks) {
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        },
      }),
      text: async () => chunks.join(''),
    };
  };

  return {
    calls,
    restore() {
      global.fetch = originalFetch;
    },
  };
}

function parseSseEvents(text) {
  return String(text || '')
    .trim()
    .split(/\n\n/)
    .filter(Boolean)
    .map((block) => {
      const lines = block.split('\n');
      const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim();
      const data = lines.find((line) => line.startsWith('data:'))?.slice(5).trim();
      return {
        event,
        data: data ? JSON.parse(data) : null,
      };
    });
}

function insertAiCall(db, overrides = {}) {
  const call = {
    request_id: 'req-test',
    surface: 'web',
    call_purpose: 'parse',
    provider: 'anthropic',
    adapter: 'anthropic',
    model: 'claude-test',
    prompt_tokens: 10,
    completion_tokens: 5,
    cache_read_tokens: 0,
    cache_write_tokens: 0,
    cost_usd: 0.001,
    duration_ms: 123,
    status_code: 200,
    retry_count: 0,
    finish_reason: 'tool_use',
    tool_calls_count: 1,
    error_message: null,
    created_at: '2026-05-15 12:00:00',
    ...overrides,
  };

  db.prepare(
    `INSERT INTO ai_calls (
       request_id, surface, call_purpose, provider, adapter, model,
       prompt_tokens, completion_tokens, cache_read_tokens, cache_write_tokens,
       cost_usd, duration_ms, status_code, retry_count, finish_reason,
       tool_calls_count, error_message, created_at
     ) VALUES (
       @request_id, @surface, @call_purpose, @provider, @adapter, @model,
       @prompt_tokens, @completion_tokens, @cache_read_tokens, @cache_write_tokens,
       @cost_usd, @duration_ms, @status_code, @retry_count, @finish_reason,
       @tool_calls_count, @error_message, @created_at
     )`,
  ).run(call);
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

  it('supports clearing note content through validated payloads', async () => {
    const { request } = setupTestApp();
    const created = await request.post('/api/notes', {
      body: { title: 'Clear content', content: '<p>Remove me</p>' },
    });
    const updated = await request.patch(`/api/notes/${created.body.id}`, {
      body: { content: null },
    });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.content, null);
  });

  it('leaves note content unchanged when omitted from a PATCH', async () => {
    const { request } = setupTestApp();
    const created = await request.post('/api/notes', {
      body: { title: 'Original title', content: '<p>Keep me</p>' },
    });
    const updated = await request.patch(`/api/notes/${created.body.id}`, {
      body: { title: 'Updated title' },
    });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.title, 'Updated title');
    assert.equal(updated.body.content, '<p>Keep me</p>');
  });

  it('accepts an empty note PATCH without changing the note', async () => {
    const { request } = setupTestApp();
    const created = await request.post('/api/notes', {
      body: { title: 'Noop title', content: '<p>Noop content</p>' },
    });
    const updated = await request.patch(`/api/notes/${created.body.id}`, {
      body: {},
    });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.title, 'Noop title');
    assert.equal(updated.body.content, '<p>Noop content</p>');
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

  it('rejects invalid task recurrence schedules before persisting', async () => {
    const { request, db } = setupTestApp();
    const invalidCreate = await request.post('/api/tasks', {
      body: {
        content: 'Invalid recurring task',
        recurrence_rule: 'daily:3661@09:00',
      },
    });
    const validCreate = await request.post('/api/tasks', {
      body: {
        content: 'Valid recurring task',
        recurrence_rule: 'weekly:mon@09:00',
      },
    });
    const invalidUpdate = await request.patch(`/api/tasks/${validCreate.body.id}`, {
      body: { recurrence_rule: 'monthly:32@09:00' },
    });
    const createdInvalidRows = db.prepare('SELECT COUNT(*) AS count FROM tasks WHERE content = ?').get('Invalid recurring task');
    const validRow = db.prepare('SELECT recurrence_rule FROM tasks WHERE id = ?').get(validCreate.body.id);

    assert.equal(invalidCreate.status, 400);
    assertValidationMessage(
      invalidCreate.body,
      'body.recurrence_rule',
      'Recurrence rule must be a valid schedule',
    );
    assert.equal(createdInvalidRows.count, 0);
    assert.equal(validCreate.status, 201);
    assert.equal(validCreate.body.recurrence_rule, 'weekly:mon@09:00');
    assert.equal(invalidUpdate.status, 400);
    assertValidationMessage(
      invalidUpdate.body,
      'body.recurrence_rule',
      'Recurrence rule must be a valid schedule',
    );
    assert.equal(validRow.recurrence_rule, 'weekly:mon@09:00');
  });

  it('rejects task order requests that include soft-deleted tasks', async () => {
    const { request, db } = setupTestApp();
    const openTask = await request.post('/api/tasks', { body: { content: 'Open reorder task' } });
    const deletedTask = await request.post('/api/tasks', { body: { content: 'Deleted reorder task' } });
    db.prepare("UPDATE tasks SET sort_order = 9, deleted_at = datetime('now') WHERE id = ?").run(deletedTask.body.id);

    const response = await request.patch('/api/tasks/order', {
      body: { ids: [deletedTask.body.id, openTask.body.id], view: 'all' },
    });
    const deletedRow = db.prepare('SELECT sort_order FROM tasks WHERE id = ?').get(deletedTask.body.id);

    assert.equal(response.status, 400);
    assert.equal(deletedRow.sort_order, 9);
  });

  it('updates known-good task reorder lists', async () => {
    const { request, db } = setupTestApp();
    const first = await request.post('/api/tasks', { body: { content: 'First reorder task' } });
    const second = await request.post('/api/tasks', { body: { content: 'Second reorder task' } });

    const response = await request.patch('/api/tasks/reorder', {
      body: { ids: [second.body.id, first.body.id] },
    });
    const firstRow = db.prepare('SELECT sort_order FROM tasks WHERE id = ?').get(first.body.id);
    const secondRow = db.prepare('SELECT sort_order FROM tasks WHERE id = ?').get(second.body.id);

    assert.equal(response.status, 204);
    assert.equal(secondRow.sort_order, 0);
    assert.equal(firstRow.sort_order, 1);
  });

  it('rejects back-compat reorder requests that include soft-deleted tasks', async () => {
    const { request, db } = setupTestApp();
    const openTask = await request.post('/api/tasks', { body: { content: 'Open compat reorder task' } });
    const deletedTask = await request.post('/api/tasks', { body: { content: 'Deleted compat reorder task' } });
    db.prepare("UPDATE tasks SET sort_order = 7, deleted_at = datetime('now') WHERE id = ?").run(deletedTask.body.id);

    const response = await request.patch('/api/tasks/reorder', {
      body: { ids: [deletedTask.body.id, openTask.body.id] },
    });
    const deletedRow = db.prepare('SELECT sort_order FROM tasks WHERE id = ?').get(deletedTask.body.id);

    assert.equal(response.status, 400);
    assert.equal(deletedRow.sort_order, 7);
  });

  it('rejects task self-parent updates without changing the row', async () => {
    const { request, db } = setupTestApp();
    const task = await request.post('/api/tasks', { body: { content: 'Self parent task' } });

    const response = await request.patch(`/api/tasks/${task.body.id}`, {
      body: { parent_task_id: task.body.id },
    });
    const row = db.prepare('SELECT parent_task_id FROM tasks WHERE id = ?').get(task.body.id);

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { error: 'Task cannot be its own parent' });
    assert.equal(row.parent_task_id, null);
  });

  it('rejects soft-deleted task parents without changing the row', async () => {
    const { request, db } = setupTestApp();
    const child = await request.post('/api/tasks', { body: { content: 'Child task' } });
    const deletedParent = await request.post('/api/tasks', { body: { content: 'Deleted parent task' } });
    db.prepare("UPDATE tasks SET deleted_at = datetime('now') WHERE id = ?").run(deletedParent.body.id);

    const response = await request.patch(`/api/tasks/${child.body.id}`, {
      body: { parent_task_id: deletedParent.body.id },
    });
    const row = db.prepare('SELECT parent_task_id FROM tasks WHERE id = ?').get(child.body.id);

    assert.equal(response.status, 400);
    assert.equal(row.parent_task_id, null);
  });

  it('rejects descendant task parents without changing the row', async () => {
    const { request, db } = setupTestApp();
    const parent = await request.post('/api/tasks', { body: { content: 'Parent task' } });
    const child = await request.post('/api/tasks', {
      body: { content: 'Child task', parent_task_id: parent.body.id },
    });
    const grandchild = await request.post('/api/tasks', {
      body: { content: 'Grandchild task', parent_task_id: child.body.id },
    });

    const response = await request.patch(`/api/tasks/${parent.body.id}`, {
      body: { parent_task_id: grandchild.body.id },
    });
    const row = db.prepare('SELECT parent_task_id FROM tasks WHERE id = ?').get(parent.body.id);

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { error: 'Would create a cycle' });
    assert.equal(row.parent_task_id, null);
  });

  it('rejects invalid finance payloads', async () => {
    const { request } = setupTestApp();
    const response = await request.post('/api/finance/categories', {
      body: { name: 'Salary', kind: 'bonus' },
    });

    assert.equal(response.status, 400);
    assertValidationDetail(response.body, 'body.kind');
  });

  it('supports partial finance category updates', async () => {
    const { request } = setupTestApp();
    const created = await request.post('/api/finance/categories', {
      body: { name: 'Groceries', kind: 'expense' },
    });
    const nameUpdate = await request.patch(`/api/finance/categories/${created.body.id}`, {
      body: { name: 'Food' },
    });
    const kindUpdate = await request.patch(`/api/finance/categories/${created.body.id}`, {
      body: { kind: 'income' },
    });

    assert.equal(nameUpdate.status, 200);
    assert.equal(nameUpdate.body.name, 'Food');
    assert.equal(nameUpdate.body.kind, 'expense');
    assert.equal(kindUpdate.status, 200);
    assert.equal(kindUpdate.body.name, 'Food');
    assert.equal(kindUpdate.body.kind, 'income');
  });

  it('rejects null finance category fields', async () => {
    const { request } = setupTestApp();
    const created = await request.post('/api/finance/categories', {
      body: { name: 'Transport', kind: 'expense' },
    });
    const nameResponse = await request.patch(`/api/finance/categories/${created.body.id}`, {
      body: { name: null },
    });
    const kindResponse = await request.patch(`/api/finance/categories/${created.body.id}`, {
      body: { kind: null },
    });

    assert.equal(nameResponse.status, 400);
    assertValidationMessage(nameResponse.body, 'body.name', 'Category name cannot be null');
    assert.equal(kindResponse.status, 400);
    assertValidationMessage(kindResponse.body, 'body.kind', 'Category kind cannot be null');
  });

  it('clears finance transaction notes with null', async () => {
    const { request } = setupTestApp();
    const category = await request.post('/api/finance/categories', {
      body: { name: 'Restaurants', kind: 'expense' },
    });
    const created = await request.post('/api/finance/transactions', {
      body: {
        category_id: category.body.id,
        amount: 45,
        date: '2026-03-30',
        note: 'Dinner',
      },
    });
    const updated = await request.patch(`/api/finance/transactions/${created.body.id}`, {
      body: { note: null },
    });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.note, null);
  });

  it('rejects invalid finance recurring schedules', async () => {
    const { request } = setupTestApp();
    const category = await request.post('/api/finance/categories', {
      body: { name: 'Rent', kind: 'expense' },
    });
    const invalidCreate = await request.post('/api/finance/recurring', {
      body: {
        category_id: category.body.id,
        amount: 1200,
        recurrence_rule: 'weekly:1@09:00',
        next_due_date: '2026-06-01',
      },
    });
    const validCreate = await request.post('/api/finance/recurring', {
      body: {
        category_id: category.body.id,
        amount: 1200,
        recurrence_rule: 'weekly:mon@09:00',
        next_due_date: '2026-06-01',
      },
    });
    const invalidUpdate = await request.patch(`/api/finance/recurring/${validCreate.body.id}`, {
      body: { recurrence_rule: 'monthly:32@09:00' },
    });

    assert.equal(invalidCreate.status, 400);
    assertValidationMessage(
      invalidCreate.body,
      'body.recurrence_rule',
      'Recurrence rule must be a valid schedule',
    );
    assert.equal(validCreate.status, 201);
    assert.equal(validCreate.body.recurrence_rule, 'weekly:mon@09:00');
    assert.equal(invalidUpdate.status, 400);
    assertValidationMessage(
      invalidUpdate.body,
      'body.recurrence_rule',
      'Recurrence rule must be a valid schedule',
    );
  });

  it('leaves finance transaction notes unchanged when updating amount only', async () => {
    const { request } = setupTestApp();
    const category = await request.post('/api/finance/categories', {
      body: { name: 'Utilities', kind: 'expense' },
    });
    const created = await request.post('/api/finance/transactions', {
      body: {
        category_id: category.body.id,
        amount: 120,
        date: '2026-03-30',
        note: 'Electricity',
      },
    });
    const updated = await request.patch(`/api/finance/transactions/${created.body.id}`, {
      body: { amount: 200 },
    });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.amount, 200);
    assert.equal(updated.body.note, 'Electricity');
  });

  it('rejects finance import commit file_id traversal payloads', async () => {
    const { request } = setupTestApp();
    const response = await request.post('/api/finance/import/commit', {
      body: {
        file_id: '../../etc/passwd',
        mapping: {
          date: 'Date',
          amount: 'Amount',
        },
      },
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.error, 'Validation failed');
    assert.equal(
      response.body.details.some((detail) => (
        detail.field === 'body.file_id' &&
        detail.message === 'file_id must be the UUID returned by /import/preview'
      )),
      true,
    );
  });

  it('auto-enables finance when import commit inserts transactions', async () => {
    const { request, db } = setupTestApp();
    db.prepare("UPDATE app_settings SET value = 'false' WHERE key = 'modules.finance.enabled'").run();
    const preview = await request.post('/api/finance/import/preview', {
      body: {
        file_name: 'bank.csv',
        content: 'Date,Amount,Category\n2026-05-18,-12.50,Coffee',
      },
    });

    const response = await request.post('/api/finance/import/commit', {
      body: {
        file_id: preview.body.file_id,
        mapping: {
          date: 'Date',
          amount: 'Amount',
          category: 'Category',
        },
      },
    });

    const setting = db.prepare("SELECT value FROM app_settings WHERE key = 'modules.finance.enabled'").get();
    assert.equal(response.status, 200);
    assert.equal(response.body.inserted, 1);
    assert.equal(setting.value, 'true');
  });


  it('keeps finance import file paths inside the upload directory', () => {
    const { resolveUploadFilePath } = require('../routes/finance');

    assert.equal(resolveUploadFilePath('../../etc/passwd'), null);
    assert.match(
      resolveUploadFilePath('11111111-1111-4111-8111-111111111111'),
      /11111111-1111-4111-8111-111111111111\.csv$/,
    );
  });

  it('normalizes imported finance amounts', () => {
    const { normalizeAmount } = require('../routes/finance');

    assert.equal(normalizeAmount('(45.00)'), -45);
    assert.equal(normalizeAmount('45'), 45);
    assert.equal(normalizeAmount('-45'), -45);
    assert.equal(normalizeAmount('$1,234.56'), 1234.56);
    assert.equal(normalizeAmount('abc'), null);
    assert.equal(normalizeAmount('0'), null);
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

  it('clears nullable meal recipe fields individually', async () => {
    const { request } = setupTestApp();
    const nullableFields = [
      'ingredients',
      'steps',
      'prep_minutes',
      'servings',
      'calories',
    ];

    for (const field of nullableFields) {
      const created = await request.post('/api/meal/recipes', {
        body: {
          title: `Recipe ${field}`,
          ingredients: 'Eggs',
          steps: 'Cook',
          prep_minutes: 10,
          servings: 2,
          calories: 300,
        },
      });
      const updated = await request.patch(`/api/meal/recipes/${created.body.id}`, {
        body: { [field]: null },
      });

      assert.equal(updated.status, 200);
      assert.equal(updated.body[field], null);
    }
  });

  it('clears nullable meal plan fields', async () => {
    const { request } = setupTestApp();
    const recipe = await request.post('/api/meal/recipes', {
      body: { title: 'Plan recipe' },
    });
    const recipePlan = await request.post('/api/meal/plans', {
      body: {
        date: '2026-03-30',
        type: 'dinner',
        recipe_id: recipe.body.id,
        note: 'Recipe linked',
      },
    });
    const notePlan = await request.post('/api/meal/plans', {
      body: {
        date: '2026-03-31',
        type: 'lunch',
        recipe_id: recipe.body.id,
        note: 'Clear me',
      },
    });

    const clearedRecipe = await request.patch(`/api/meal/plans/${recipePlan.body.id}`, {
      body: { recipe_id: null },
    });
    const clearedNote = await request.patch(`/api/meal/plans/${notePlan.body.id}`, {
      body: { note: null },
    });

    assert.equal(clearedRecipe.status, 200);
    assert.equal(clearedRecipe.body.recipe_id, null);
    assert.equal(clearedNote.status, 200);
    assert.equal(clearedNote.body.note, null);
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

  it('rejects invalid inbox recurrence rules before applying captures', async () => {
    const { request, db } = setupTestApp();
    const { createIngestion } = require('../lib/integrations/message-ingestions');

    const ingestion = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: 'bad-recurrence',
      rawText: 'Repeat rent',
      draftActions: [{
        kind: 'expense',
        amount: 1200,
        date: '2026-06-01',
        category_name: 'Rent',
        category_kind: 'expense',
        recurrence_rule: 'weekly:1@09:00',
      }],
    });

    const response = await request.post(`/api/inbox/${ingestion.id}/confirm`);
    const recurringCount = db.prepare('SELECT COUNT(*) AS count FROM finance_recurring').get().count;
    const transactionCount = db.prepare('SELECT COUNT(*) AS count FROM finance_transactions').get().count;
    const failed = db.prepare('SELECT status, error_message FROM message_ingestions WHERE id = ?').get(ingestion.id);

    assert.equal(response.status, 422);
    assert.equal(response.body.error, 'Failed to apply capture');
    assert.equal(failed.status, 'failed');
    assert.match(failed.error_message, /Recurrence rule must be a valid schedule/);
    assert.equal(recurringCount, 0);
    assert.equal(transactionCount, 0);
  });

  // The previous /api/integrations/config PUT endpoint was removed: server-side
  // operational config is now env + scripts/, never client-mutable. Nothing to
  // validate here.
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

describe('integration route hardening', () => {
  it('keeps Telegram webhook metadata behind API auth while allowing POST webhook auth to run itself', async () => {
    const { request } = setupTestApp({
      env: {
        NODE_ENV: 'production',
        API_KEY: 'test-api-key',
        TELEGRAM_BOT_TOKEN: 'telegram-token',
        TELEGRAM_ALLOWED_USER_ID: '12345',
        TELEGRAM_WEBHOOK_SECRET: 'telegram-secret',
      },
    });

    const unauthorizedGet = await request.get('/api/integrations/telegram/webhook');
    const authorizedGet = await request.get('/api/integrations/telegram/webhook', {
      headers: { Authorization: 'Bearer test-api-key' },
    });
    const webhookPost = await request.post('/api/integrations/telegram/webhook', {
      body: { update_id: 1 },
    });

    assert.equal(unauthorizedGet.status, 401);
    assert.equal(authorizedGet.status, 200);
    assert.equal(webhookPost.status, 401);
    assert.deepEqual(webhookPost.body, { error: 'Invalid webhook secret' });
  });

  it('escapes spreadsheet formula prefixes in CSV exports', async () => {
    const { request, db } = setupTestApp();
    const categoryId = db
      .prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?) RETURNING id")
      .get('=HYPERLINK("https://evil.test")', 'expense').id;
    db.prepare('INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)')
      .run(categoryId, 12.5, '2026-05-15', '@SUM(1,1)');

    const response = await request.get('/api/export/finance');

    assert.equal(response.status, 200);
    assert.match(response.text, /'="?HYPERLINK/);
    assert.match(response.text, /'@SUM/);
    assert.equal(response.text.includes(',12.5,'), true);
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

  it('uses the saved user timezone for dashboard summary dates', async () => {
    const restoreFetch = mockDashboardFetch();
    cleanups.push(restoreFetch);

    const { request, db } = setupTestApp();

    await request.put('/api/dashboard/weather-location', {
      body: {
        latitude: 35.6762,
        longitude: 139.6503,
        location: 'Tokyo, JP',
        timezone: 'Asia/Tokyo',
      },
    });
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))`,
    ).run('user.timezone', 'America/New_York');

    const response = await withMockedNow('2025-01-02T04:30:00.000Z', () => request.get('/api/dashboard/summary'));

    assert.equal(response.status, 200);
    assert.equal(response.body.today, '2025-01-01');
    assert.equal(response.body.weather.location, 'Tokyo, JP');
  });

  it('returns seven-day dashboard summary series with deleted finance rows filtered', async () => {
    const restoreFetch = mockDashboardFetch();
    cleanups.push(restoreFetch);

    const { request, db } = setupTestApp();
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))`,
    ).run('user.timezone', 'UTC');
    for (const key of ['modules.finance.enabled', 'modules.fitness.enabled', 'modules.meal.enabled']) {
      db.prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, 'true', datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = 'true', updated_at = datetime('now')`,
      ).run(key);
    }

    const expenseCategory = db
      .prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)")
      .run('Food', 'expense');
    const incomeCategory = db
      .prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)")
      .run('Salary', 'income');

    db.prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)")
      .run(expenseCategory.lastInsertRowid, 12.5, '2025-01-03', 'Lunch');
    db.prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)")
      .run(expenseCategory.lastInsertRowid, 10, '2024-12-31', 'Previous week lunch');
    db.prepare("INSERT INTO finance_transactions (category_id, amount, date, note, deleted_at) VALUES (?, ?, ?, ?, datetime('now'))")
      .run(expenseCategory.lastInsertRowid, 99, '2025-01-03', 'Deleted lunch');
    db.prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)")
      .run(incomeCategory.lastInsertRowid, 50, '2025-01-04', 'Bonus');
    db.prepare("INSERT INTO finance_budgets (category_id, month, amount) VALUES (?, ?, ?)")
      .run(expenseCategory.lastInsertRowid, '2025-01', 100);

    db.prepare("INSERT INTO fitness_workouts (date, type, duration_minutes) VALUES (?, ?, ?)")
      .run('2025-01-05', 'Run', 30);
    db.prepare("INSERT INTO fitness_workouts (date, type, duration_minutes) VALUES (?, ?, ?)")
      .run('2025-01-05', 'Gym', 45);
    db.prepare("INSERT INTO fitness_workouts (date, type, duration_minutes) VALUES (?, ?, ?)")
      .run('2024-12-31', 'Walk', 20);

    db.prepare("INSERT INTO meal_plans (date, type, note) VALUES (?, ?, ?)")
      .run('2025-01-06', 'lunch', 'Soup');
    db.prepare("INSERT INTO meal_plans (date, type, note) VALUES (?, ?, ?)")
      .run('2025-01-06', 'dinner', 'Pasta');

    db.prepare("INSERT INTO tasks (content, is_completed, completed_at, created_at) VALUES (?, ?, ?, ?)")
      .run('Done task', 1, '2025-01-07T10:00:00.000Z', '2025-01-07T08:00:00.000Z');
    db.prepare("INSERT INTO tasks (content, is_completed, created_at) VALUES (?, ?, ?)")
      .run('Created task', 0, '2025-01-07T09:00:00.000Z');
    db.prepare("INSERT INTO tasks (content, is_completed, due_date, created_at) VALUES (?, ?, ?, ?)")
      .run('Due today', 0, '2025-01-08', '2025-01-07T11:00:00.000Z');
    db.prepare("INSERT INTO tasks (content, is_completed, due_date, created_at) VALUES (?, ?, ?, ?)")
      .run('Overdue task', 0, '2025-01-02', '2025-01-02T09:00:00.000Z');

    db.prepare(`
      INSERT INTO message_ingestions (
        provider,
        provider_user_id,
        provider_chat_id,
        provider_message_id,
        raw_text,
        draft_actions_json,
        status,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run('telegram', 'u1', 'c1', 'm1', 'Buy milk', '[]', 'pending', '2025-01-05T09:00:00.000Z');

    const response = await withMockedNow('2025-01-08T12:00:00.000Z', () => request.get('/api/dashboard/summary'));

    assert.equal(response.status, 200);
    assert.equal(Array.isArray(response.body.focusTasks), true);
    assert.equal(Array.isArray(response.body.openInbox), true);
    assert.equal(response.body.dailySpend.length, 7);
    assert.equal(response.body.dailyWorkouts.length, 7);
    assert.equal(response.body.dailyMealCount.length, 7);
    assert.equal(response.body.dailyTaskCounts.length, 7);
    assert.equal(response.body.dailySpend[0].date, '2025-01-02');
    assert.equal(response.body.dailySpend[6].date, '2025-01-08');
    assert.deepEqual(response.body.dailySpend[1], { date: '2025-01-03', expense: 12.5, income: 0 });
    assert.deepEqual(response.body.dailySpend[2], { date: '2025-01-04', expense: 0, income: 50 });
    assert.deepEqual(response.body.dailyWorkouts[3], { date: '2025-01-05', count: 2, minutes: 75 });
    assert.deepEqual(response.body.dailyMealCount[4], { date: '2025-01-06', count: 2 });
    assert.deepEqual(response.body.dailyTaskCounts[5], { date: '2025-01-07', completed: 1, created: 3 });
    assert.equal(response.body.weekly.spend.expense, 12.5);
    assert.equal(response.body.insights.inbox.count, 1);
    assert.equal(response.body.insights.inbox.oldestAgeDays, 3);
    assert.deepEqual(response.body.insights.inbox.sourceBreakdown, { telegram: 1 });
    assert.equal(response.body.insights.tasks.dueToday, 1);
    assert.equal(response.body.insights.tasks.overdue, 1);
    assert.equal(response.body.insights.tasks.backlog, 3);
    assert.equal(response.body.insights.tasks.completed7d, 1);
    assert.equal(response.body.insights.tasks.created7d, 4);
    assert.equal(response.body.insights.finance.spend7d, 12.5);
    assert.equal(response.body.insights.finance.spend7dDeltaPct, 25);
    assert.equal(response.body.insights.finance.monthSpend, 12.5);
    assert.equal(response.body.insights.finance.burnPct, 12.5);
    assert.equal(response.body.insights.finance.safePerDay, 3.65);
    assert.equal(response.body.insights.fitness.minutes7d, 75);
    assert.equal(response.body.insights.fitness.minutesDeltaPct, 275);
    assert.equal(response.body.insights.meals.planned7d, 2);
    assert.equal(response.body.insights.meals.missingDays.length, 6);
    assert.equal(response.body.moduleArtifacts.finance.month, '2025-01');
    assert.equal(response.body.moduleArtifacts.finance.budgetCap, 100);
    assert.equal(Array.isArray(response.body.recentActivity), true);
    assert.equal(response.body.recentActivity.some((activity) => activity.module === 'inbox'), true);
  });

  it('omits disabled module dashboard payloads', async () => {
    const restoreFetch = mockDashboardFetch();
    cleanups.push(restoreFetch);

    const { request, db } = setupTestApp();
    db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Food', 'expense');
    db.prepare(`
      INSERT INTO finance_transactions (category_id, amount, date, note)
      SELECT id, 12.5, '2025-01-03', 'Lunch' FROM finance_categories WHERE name = 'Food'
    `).run();
    db.prepare("INSERT INTO fitness_workouts (date, type, duration_minutes) VALUES (?, ?, ?)")
      .run('2025-01-05', 'Run', 30);
    db.prepare("INSERT INTO meal_plans (date, type, note) VALUES (?, ?, ?)")
      .run('2025-01-06', 'lunch', 'Soup');

    const response = await withMockedNow('2025-01-08T12:00:00.000Z', () => request.get('/api/dashboard/summary'));

    assert.equal(response.status, 200);
    assert.equal(response.body.dailySpend, undefined);
    assert.equal(response.body.dailyWorkouts, undefined);
    assert.equal(response.body.dailyMealCount, undefined);
    assert.equal(response.body.insights.finance, undefined);
    assert.equal(response.body.insights.fitness, undefined);
    assert.equal(response.body.insights.meals, undefined);
    assert.equal(response.body.modules.finance, undefined);
    assert.equal(response.body.recentActivity.some((activity) => ['finance', 'fitness', 'meals'].includes(activity.module)), false);
  });

  it('persists AI ask messages by device id', async () => {
    const aiFetch = mockAiFetch([
      {
        toolCall: {
          name: 'query_data',
          arguments: { module: 'tasks', period: 'all', filter: '' },
        },
      },
      {
        toolCall: {
          name: 'answer_query',
          arguments: { reply: 'You have one open task.' },
        },
      },
    ]);
    cleanups.push(aiFetch.restore);

    const { request, db } = setupTestApp({
      env: {
        FIREWORKS_API_KEY: 'test-key',
        FIREWORKS_MODEL: 'test-model',
      },
    });

    db.prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)")
      .run('Review launch checklist', 'focus', 0);

    const response = await request.post('/api/ai/ask', {
      headers: { 'X-YeneDesk-Device-Id': 'ios-device-1' },
      body: { question: 'what are my tasks?' },
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.mode, 'query');
    assert.equal(response.body.reply, 'You have one open task.');

    const messages = db
      .prepare(
        `SELECT c.surface, c.external_key, m.role, m.content
         FROM ai_conversations c
         JOIN ai_messages m ON m.conversation_id = c.id
         ORDER BY m.id`,
      )
      .all();

    assert.deepEqual(messages.map((message) => [message.role, message.content]), [
      ['user', 'what are my tasks?'],
      ['assistant', 'You have one open task.'],
    ]);
    assert.equal(messages[0].surface, 'web');
    assert.equal(messages[0].external_key, 'device:ios-device-1');

    const answerRequest = JSON.parse(aiFetch.calls[1].options.body);
    assert.equal(answerRequest.messages.at(-1).content.includes('Review launch checklist'), true);
    const firstRequest = JSON.parse(aiFetch.calls[0].options.body);
    assert.equal(
      firstRequest.messages.filter((message) => (
        message.role === 'user' && String(message.content).includes('what are my tasks?')
      )).length,
      1,
    );
  });

  it('redirects deprecated dashboard ask to the AI ask route', async () => {
    const { request } = setupTestApp();
    const response = await request.post('/api/dashboard/ask', {
      body: { question: 'what are my tasks?' },
    });

    assert.equal(response.status, 308);
    assert.equal(response.headers.location, '/api/ai/ask');
  });

  it('streams AI ask events over SSE', async () => {
    const aiFetch = mockAiStreamFetch([
      [
        sseData({
          choices: [{
            delta: {
              tool_calls: [{
                index: 0,
                id: 'call_query',
                function: {
                  name: 'query_data',
                  arguments: '',
                },
              }],
            },
          }],
        }),
        sseData({
          choices: [{
            delta: {
              tool_calls: [{
                index: 0,
                function: {
                  arguments: JSON.stringify({ module: 'tasks', period: 'all', filter: '' }),
                },
              }],
            },
          }],
        }),
        sseData('[DONE]'),
      ],
      [
        sseData({ choices: [{ delta: { content: 'You have one open task.' }, finish_reason: 'stop' }] }),
        sseData('[DONE]'),
      ],
    ]);
    cleanups.push(aiFetch.restore);

    const { request, db } = setupTestApp({
      env: {
        FIREWORKS_API_KEY: 'test-key',
        FIREWORKS_MODEL: 'test-model',
      },
    });

    db.prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)")
      .run('Review launch checklist', 'focus', 0);

    const response = await request.post('/api/ai/ask', {
      headers: {
        Accept: 'text/event-stream',
        'X-YeneDesk-Device-Id': 'ios-device-1',
      },
      body: { question: 'what are my tasks?' },
    });
    const events = parseSseEvents(response.text);

    assert.equal(response.status, 200);
    assert.equal(String(response.headers['content-type']).includes('text/event-stream'), true);
    assert.equal(response.headers['cache-control'], 'no-store, no-cache, no-transform');
    assert.equal(JSON.parse(aiFetch.calls[0].options.body).stream, true);
    assert.equal(events.some((event) => event.event === 'tool_call'), true);
    assert.deepEqual(events.filter((event) => event.event === 'token').map((event) => event.data.delta), [
      'You have one open task.',
    ]);
    assert.deepEqual(events.at(-1), {
      event: 'done',
      data: {
        mode: 'query',
        reply: 'You have one open task.',
      },
    });
  });

  it('emits an SSE error frame when the streaming model request fails after headers flush', async () => {
    const sentinel = 'SENTINEL_SECRET_PROMPT_SNIPPET';
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (!String(url).includes('api.fireworks.ai')) {
        throw new Error(`Unhandled fetch URL in test: ${url}`);
      }
      return {
        ok: false,
        status: 400,
        text: async () => `upstream unavailable ${sentinel}`,
      };
    };
    cleanups.push(() => {
      global.fetch = originalFetch;
    });

    const { request } = setupTestApp({
      env: {
        FIREWORKS_API_KEY: 'test-key',
        FIREWORKS_MODEL: 'test-model',
      },
    });

    const response = await request.post('/api/ai/ask', {
      headers: {
        Accept: 'text/event-stream',
        'X-YeneDesk-Device-Id': 'ios-device-error',
      },
      body: { question: 'stream should report errors' },
    });
    const events = parseSseEvents(response.text);

    assert.equal(response.status, 200);
    assert.equal(String(response.headers['content-type']).includes('text/event-stream'), true);
    assert.equal(events.at(-1).event, 'error');
    assert.deepEqual(events.at(-1).data, {
      error: 'AI provider request failed (status 400)',
      upstreamStatus: 400,
    });
    assert.equal(response.text.includes(sentinel), false);
  });

  it('does not persist hidden context after provider failure or replay it on the next prompt', async () => {
    const sentinel = 'SENTINEL_CONTEXT_SECRET';
    const originalFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options = {}) => {
      calls.push({ url, options });
      if (!String(url).includes('api.fireworks.ai')) {
        throw new Error(`Unhandled fetch URL in test: ${url}`);
      }

      if (calls.length === 1) {
        return {
          ok: false,
          status: 400,
          text: async () => `provider echoed ${sentinel}`,
        };
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              tool_calls: [{
                function: {
                  name: 'answer_query',
                  arguments: JSON.stringify({ reply: 'Clean follow-up.' }),
                },
              }],
            },
          }],
        }),
      };
    };
    cleanups.push(() => {
      global.fetch = originalFetch;
    });

    const { request, db } = setupTestApp({
      env: {
        FIREWORKS_API_KEY: 'test-key',
        FIREWORKS_MODEL: 'test-model',
      },
    });

    const failed = await request.post('/api/ai/ask', {
      headers: { 'X-YeneDesk-Device-Id': 'ios-device-context' },
      body: {
        question: 'use this task context',
        contextRef: {
          module: 'tasks',
          id: 1,
          title: 'Secret task',
          raw: { content: sentinel },
        },
      },
    });
    const followUp = await request.post('/api/ai/ask', {
      headers: { 'X-YeneDesk-Device-Id': 'ios-device-context' },
      body: { question: 'what happened next?' },
    });
    const messages = await request.get('/api/ai/conversations/1/messages', {
      headers: { 'X-YeneDesk-Device-Id': 'ios-device-context' },
    });
    const persistedMessages = db
      .prepare('SELECT role, content FROM ai_messages ORDER BY id')
      .all();
    const secondRequest = JSON.parse(calls[1].options.body);

    assert.equal(failed.status, 502);
    assert.equal(failed.body.error, 'AI provider request failed (status 400)');
    assert.equal(followUp.status, 200);
    assert.equal(JSON.stringify(secondRequest.messages).includes(sentinel), false);
    assert.equal(JSON.stringify(messages.body.messages).includes(sentinel), false);
    assert.equal(JSON.stringify(persistedMessages).includes(sentinel), false);
  });

  it('does not replay legacy persisted hidden context rows', async () => {
    const sentinel = 'SENTINEL_LEGACY_CONTEXT_SECRET';
    const originalFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options = {}) => {
      calls.push({ url, options });
      if (!String(url).includes('api.fireworks.ai')) {
        throw new Error(`Unhandled fetch URL in test: ${url}`);
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              tool_calls: [{
                function: {
                  name: 'answer_query',
                  arguments: JSON.stringify({ reply: 'Legacy context ignored.' }),
                },
              }],
            },
          }],
        }),
      };
    };
    cleanups.push(() => {
      global.fetch = originalFetch;
    });

    const { request, db } = setupTestApp({
      env: {
        FIREWORKS_API_KEY: 'test-key',
        FIREWORKS_MODEL: 'test-model',
      },
    });
    const conversationId = db
      .prepare('INSERT INTO ai_conversations (surface, external_key) VALUES (?, ?) RETURNING id')
      .get('web', 'device:legacy-context').id;
    db.prepare('INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, ?, ?)')
      .run(conversationId, 'user', `Tool result for context: {"raw":"${sentinel}"}`);

    const response = await request.post('/api/ai/ask', {
      headers: { 'X-YeneDesk-Device-Id': 'legacy-context' },
      body: { question: 'do not replay hidden context' },
    });
    const messages = await request.get(`/api/ai/conversations/${conversationId}/messages`, {
      headers: { 'X-YeneDesk-Device-Id': 'legacy-context' },
    });
    const providerRequest = JSON.parse(calls[0].options.body);

    assert.equal(response.status, 200);
    assert.equal(JSON.stringify(providerRequest.messages).includes(sentinel), false);
    assert.equal(JSON.stringify(messages.body.messages).includes(sentinel), false);
  });

  it('redacts upstream provider error bodies from ai_calls persistence', async () => {
    const sentinel = 'SENTINEL_AI_CALL_SECRET';
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (!String(url).includes('api.fireworks.ai')) {
        throw new Error(`Unhandled fetch URL in test: ${url}`);
      }
      return {
        ok: false,
        status: 400,
        text: async () => `proxy diagnostic ${sentinel}`,
      };
    };
    cleanups.push(() => {
      global.fetch = originalFetch;
    });

    const { request, db } = setupTestApp({
      env: {
        FIREWORKS_API_KEY: 'test-key',
        FIREWORKS_MODEL: 'test-model',
      },
    });

    const response = await request.post('/api/ai/ask', {
      headers: { 'X-YeneDesk-Device-Id': 'ios-device-ai-calls' },
      body: { question: `do not leak ${sentinel}` },
    });
    const calls = db.prepare('SELECT error_message FROM ai_calls ORDER BY id').all();

    assert.equal(response.status, 502);
    assert.equal(response.body.error, 'AI provider request failed (status 400)');
    assert.equal(JSON.stringify(calls).includes(sentinel), false);
    assert.equal(calls.at(-1).error_message, 'AI provider request failed (status 400)');
  });
});

describe('ai calls observability route', () => {
  it('lists recent calls newest-first and filters by date, purpose, and provider', async () => {
    const { request, db } = setupTestApp();

    insertAiCall(db, {
      request_id: 'old-parse',
      call_purpose: 'parse',
      provider: 'anthropic',
      created_at: '2026-05-14 09:00:00',
    });
    insertAiCall(db, {
      request_id: 'new-parse',
      call_purpose: 'parse',
      provider: 'anthropic',
      prompt_tokens: 20,
      completion_tokens: 7,
      cost_usd: 0.002,
      created_at: '2026-05-15 10:00:00',
    });
    insertAiCall(db, {
      request_id: 'new-answer',
      call_purpose: 'answer',
      provider: 'openai',
      adapter: 'openai-compatible',
      model: 'gpt-test',
      tool_calls_count: 0,
      finish_reason: 'stop',
      created_at: '2026-05-15 11:00:00',
    });

    const newest = await request.get('/api/ai/calls?limit=2');
    const filtered = await request.get(
      '/api/ai/calls?since=2026-05-15T00:00:00.000Z&until=2026-05-15T23:59:59.000Z&purpose=parse&provider=anthropic&limit=10',
    );

    assert.equal(newest.status, 200);
    assert.deepEqual(newest.body.calls.map((call) => call.requestId), ['new-answer', 'new-parse']);
    assert.equal(newest.body.calls[0].purpose, 'answer');
    assert.equal(newest.body.calls[0].toolCallsCount, 0);
    assert.equal(newest.body.calls[0].createdAt, '2026-05-15 11:00:00');

    assert.equal(filtered.status, 200);
    assert.equal(filtered.body.calls.length, 1);
    assert.deepEqual(filtered.body.calls[0], {
      id: filtered.body.calls[0].id,
      requestId: 'new-parse',
      surface: 'web',
      purpose: 'parse',
      provider: 'anthropic',
      adapter: 'anthropic',
      model: 'claude-test',
      promptTokens: 20,
      completionTokens: 7,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: 0.002,
      durationMs: 123,
      statusCode: 200,
      retryCount: 0,
      finishReason: 'tool_use',
      toolCallsCount: 1,
      errorMessage: null,
      createdAt: '2026-05-15 10:00:00',
    });
  });

  it('validates limits and remains behind API auth', async () => {
    const { request } = setupTestApp({
      env: {
        NODE_ENV: 'production',
        API_KEY: 'test-api-key',
      },
    });

    const unauthorized = await request.get('/api/ai/calls');
    const invalid = await request.get('/api/ai/calls?limit=501', {
      headers: { Authorization: 'Bearer test-api-key' },
    });
    const authorized = await request.get('/api/ai/calls', {
      headers: { Authorization: 'Bearer test-api-key' },
    });

    assert.equal(unauthorized.status, 401);
    assert.equal(invalid.status, 400);
    assertValidationDetail(invalid.body, 'query.limit');
    assert.equal(authorized.status, 200);
    assert.deepEqual(authorized.body, { calls: [] });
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

  it('auto-enables a disabled module when a capture applies into it', async () => {
    const { request, db } = setupTestApp();
    const { createIngestion } = require('../lib/integrations/message-ingestions');
    db.prepare("UPDATE app_settings SET value = 'false' WHERE key = 'modules.finance.enabled'").run();

    const ingestion = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: '1003-finance',
      rawText: 'spent 12 on coffee',
      draftActions: [
        { kind: 'expense', amount: 12, date: '2026-05-18', category_name: 'Food', category_kind: 'expense' },
      ],
    });

    const response = await request.post(`/api/inbox/${ingestion.id}/confirm`);

    const setting = db.prepare("SELECT value FROM app_settings WHERE key = 'modules.finance.enabled'").get();
    assert.equal(response.status, 200);
    assert.equal(response.body.enabledModule, 'finance');
    assert.deepEqual(response.body.enabledModules, ['finance']);
    assert.equal(setting.value, 'true');
  });

  it('reports every module enabled by a mixed capture confirmation', async () => {
    const { request, db } = setupTestApp();
    const { createIngestion } = require('../lib/integrations/message-ingestions');
    for (const key of ['modules.finance.enabled', 'modules.fitness.enabled', 'modules.meal.enabled']) {
      db.prepare("UPDATE app_settings SET value = 'false' WHERE key = ?").run(key);
    }

    const ingestion = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: '1003-mixed-modules',
      rawText: 'spent on coffee, ran, and planned lunch',
      draftActions: [
        { kind: 'expense', amount: 12, date: '2026-05-18', category_name: 'Food', category_kind: 'expense' },
        { kind: 'workout', date: '2026-05-18', type: 'Running', duration_minutes: 20, calories_burned: 0, steps: 2500 },
        { kind: 'meal', date: '2026-05-18', type: 'lunch', note: 'Bowl' },
      ],
    });

    const response = await request.post(`/api/inbox/${ingestion.id}/confirm`);

    const settings = Object.fromEntries(db
      .prepare("SELECT key, value FROM app_settings WHERE key LIKE 'modules.%'")
      .all()
      .map((row) => [row.key, row.value]));
    assert.equal(response.status, 200);
    assert.equal(response.body.enabledModule, 'finance');
    assert.deepEqual(response.body.enabledModules, ['finance', 'fitness', 'meal']);
    assert.equal(settings['modules.finance.enabled'], 'true');
    assert.equal(settings['modules.fitness.enabled'], 'true');
    assert.equal(settings['modules.meal.enabled'], 'true');
  });

  it('auto-enables a disabled module when native capture writes through module routes', async () => {
    const { request, db } = setupTestApp();
    db.prepare("UPDATE app_settings SET value = 'false' WHERE key = 'modules.finance.enabled'").run();
    const category = db
      .prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?) RETURNING id")
      .get('Capture', 'expense');

    const response = await request.post('/api/finance/transactions', {
      body: {
        category_id: category.id,
        amount: 12,
        date: '2026-05-18',
        note: 'Coffee',
      },
    });

    const setting = db.prepare("SELECT value FROM app_settings WHERE key = 'modules.finance.enabled'").get();
    assert.equal(response.status, 201);
    assert.equal(setting.value, 'true');
  });

  it('reuses recent synonym finance categories during expense ingestion', async () => {
    const { request, db } = setupTestApp();
    const { createIngestion } = require('../lib/integrations/message-ingestions');

    const first = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: '1006-food',
      rawText: 'Lunch',
      draftActions: [
        { kind: 'expense', amount: 12, date: '2026-05-14', category_name: 'Food', category_kind: 'expense' },
      ],
    });
    const second = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: '1007-groceries',
      rawText: 'Groceries',
      draftActions: [
        { kind: 'expense', amount: 25, date: '2026-05-15', category_name: 'Groceries', category_kind: 'expense' },
      ],
    });

    assert.equal((await request.post(`/api/inbox/${first.id}/confirm`)).status, 200);
    assert.equal((await request.post(`/api/inbox/${second.id}/confirm`)).status, 200);

    const categories = db.prepare('SELECT id, name FROM finance_categories ORDER BY id').all();
    const transactions = db.prepare('SELECT category_id FROM finance_transactions ORDER BY id').all();

    assert.equal(categories.length, 1);
    assert.equal(categories[0].name, 'Food');
    assert.deepEqual(transactions.map((row) => row.category_id), [categories[0].id, categories[0].id]);
  });

  it('applies edit and delete draft actions to the target rows only', async () => {
    const { request, db } = setupTestApp();
    const { createIngestion } = require('../lib/integrations/message-ingestions');

    const targetTask = db
      .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
      .run('Draft report', 'general', '2026-05-14', 0);
    const otherTask = db
      .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
      .run('Other report', 'general', '2026-05-15', 0);
    const deletedTask = db
      .prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)")
      .run('Delete this task', 'general', 0);

    const food = db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Food', 'expense');
    const transit = db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Transit', 'expense');
    const targetTransaction = db
      .prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)")
      .run(food.lastInsertRowid, 12.5, '2026-05-14', 'lunch');
    const otherTransaction = db
      .prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)")
      .run(food.lastInsertRowid, 7.25, '2026-05-14', 'snack');
    const deletedTransaction = db
      .prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)")
      .run(food.lastInsertRowid, 21, '2026-05-15', 'remove me');

    const targetWorkout = db
      .prepare("INSERT INTO fitness_workouts (date, type, duration_minutes, calories_burned, steps, note) VALUES (?, ?, ?, ?, ?, ?)")
      .run('2026-05-14', 'Running', 20, 100, 1000, 'trail');
    const otherWorkout = db
      .prepare("INSERT INTO fitness_workouts (date, type, duration_minutes, calories_burned, steps, note) VALUES (?, ?, ?, ?, ?, ?)")
      .run('2026-05-14', 'Running', 25, 120, 1500, 'road');

    const deletedMeal = db
      .prepare("INSERT INTO meal_plans (date, type, note) VALUES (?, ?, ?)")
      .run('2026-05-14', 'lunch', 'soup');
    const otherMeal = db
      .prepare("INSERT INTO meal_plans (date, type, note) VALUES (?, ?, ?)")
      .run('2026-05-14', 'dinner', 'pasta');

    const ingestion = createIngestion({
      provider: 'telegram',
      providerUserId: '123',
      providerChatId: '555',
      providerMessageId: '1006',
      rawText: 'apply edits',
      draftActions: [
        {
          kind: 'edit_task',
          target_id: targetTask.lastInsertRowid,
          content: 'Final report',
          type: 'focus',
          due_date: '2026-05-16',
        },
        {
          kind: 'edit_finance_transaction',
          target_id: targetTransaction.lastInsertRowid,
          amount: 13.75,
          category_name: 'Transit',
          category_kind: 'expense',
          note: '',
        },
        {
          kind: 'edit_workout',
          target_id: targetWorkout.lastInsertRowid,
          duration_minutes: 35,
          note: 'trail tempo',
        },
        { kind: 'delete_task', target_id: deletedTask.lastInsertRowid },
        { kind: 'delete_finance_transaction', target_id: deletedTransaction.lastInsertRowid },
        { kind: 'delete_meal', target_id: deletedMeal.lastInsertRowid },
      ],
    });

    const response = await request.post(`/api/inbox/${ingestion.id}/confirm`);

    const updatedTask = db.prepare('SELECT * FROM tasks WHERE id = ?').get(targetTask.lastInsertRowid);
    const untouchedTask = db.prepare('SELECT * FROM tasks WHERE id = ?').get(otherTask.lastInsertRowid);
    const softDeletedTask = db.prepare('SELECT * FROM tasks WHERE id = ?').get(deletedTask.lastInsertRowid);
    const updatedTransaction = db
      .prepare(`
        SELECT t.*, c.name AS category_name
        FROM finance_transactions t
        JOIN finance_categories c ON c.id = t.category_id
        WHERE t.id = ?
      `)
      .get(targetTransaction.lastInsertRowid);
    const untouchedTransaction = db.prepare('SELECT * FROM finance_transactions WHERE id = ?').get(otherTransaction.lastInsertRowid);
    const softDeletedTransaction = db.prepare('SELECT * FROM finance_transactions WHERE id = ?').get(deletedTransaction.lastInsertRowid);
    const updatedWorkout = db.prepare('SELECT * FROM fitness_workouts WHERE id = ?').get(targetWorkout.lastInsertRowid);
    const untouchedWorkout = db.prepare('SELECT * FROM fitness_workouts WHERE id = ?').get(otherWorkout.lastInsertRowid);
    const softDeletedMeal = db.prepare('SELECT * FROM meal_plans WHERE id = ?').get(deletedMeal.lastInsertRowid);
    const untouchedMeal = db.prepare('SELECT * FROM meal_plans WHERE id = ?').get(otherMeal.lastInsertRowid);

    assert.equal(response.status, 200);
    assert.equal(updatedTask.content, 'Final report');
    assert.equal(updatedTask.type, 'focus');
    assert.equal(updatedTask.due_date, '2026-05-16');
    assert.equal(untouchedTask.content, 'Other report');
    assert.ok(softDeletedTask.deleted_at);
    assert.equal(updatedTransaction.amount, 13.75);
    assert.equal(updatedTransaction.category_name, 'Transit');
    assert.equal(updatedTransaction.note, '');
    assert.equal(untouchedTransaction.amount, 7.25);
    assert.ok(softDeletedTransaction.deleted_at);
    assert.equal(updatedWorkout.duration_minutes, 35);
    assert.equal(updatedWorkout.note, 'trail tempo');
    assert.equal(untouchedWorkout.duration_minutes, 25);
    assert.ok(softDeletedMeal.deleted_at);
    assert.equal(untouchedMeal.deleted_at, null);
    assert.equal(transit.lastInsertRowid > 0, true);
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

describe('integrations status safety', () => {
  it('returns AI + Telegram status without leaking secrets', async () => {
    const { request, db } = setupTestApp({
      env: {
        FIREWORKS_API_KEY: 'env_fireworks_secret',
        TELEGRAM_BOT_TOKEN: 'env_telegram_token',
        TELEGRAM_WEBHOOK_SECRET: 'env_webhook_secret',
        AI_PROVIDER: 'fireworks',
      },
    });

    db.prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
    ).run('AI_MODEL', 'accounts/fireworks/routers/kimi-k2p5-turbo');
    db.prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
    ).run('TELEGRAM_ALLOWED_USER_ID', '123456789');
    db.prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
    ).run('APP_BASE_URL', 'https://desk.example.com');

    const response = await request.get('/api/integrations/status');

    assert.equal(response.status, 200);

    // No secret value ever appears in the response body — only "configured" flags.
    const serialized = JSON.stringify(response.body);
    assert.equal(serialized.includes('env_fireworks_secret'), false);
    assert.equal(serialized.includes('env_telegram_token'), false);
    assert.equal(serialized.includes('env_webhook_secret'), false);

    assert.equal(response.body.ai.provider, 'fireworks');
    assert.equal(response.body.ai.model, 'accounts/fireworks/routers/kimi-k2p5-turbo');
    assert.equal(response.body.ai.apiKeyConfigured, true);
    assert.equal(response.body.ai.configured, true);
    assert.equal(response.body.ai.apiKeyEnvName, 'FIREWORKS_API_KEY');

    assert.equal(response.body.telegram.botTokenSet, true);
    assert.equal(response.body.telegram.allowedUserIdSet, true);
    assert.equal(response.body.telegram.webhookSecretSet, true);
  });

  it('reports AI as not-configured when no key is set', async () => {
    const { request } = setupTestApp({ env: { AI_PROVIDER: 'openai' } });
    const response = await request.get('/api/integrations/status');
    assert.equal(response.status, 200);
    assert.equal(response.body.ai.provider, 'openai');
    assert.equal(response.body.ai.apiKeyConfigured, false);
    assert.equal(response.body.ai.configured, false);
  });
});

describe('desk chat conversations and messages routes', () => {
  it('performs CRUD and paginated access on conversations and messages', async () => {
    const { request, db } = setupTestApp();

    // Create a sub-conversation
    const createRes = await request.post('/api/ai/conversations', {
      headers: { 'X-YeneDesk-Device-Id': 'test-uuid-device' },
      body: { title: 'First Sub-Chat' },
    });
    assert.equal(createRes.status, 200);
    assert.ok(createRes.body.conversation.id);
    assert.equal(createRes.body.conversation.title, 'First Sub-Chat');
    const convId = createRes.body.conversation.id;

    // List conversations
    const listRes = await request.get('/api/ai/conversations', {
      headers: { 'X-YeneDesk-Device-Id': 'test-uuid-device' },
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.conversations.length, 1);
    assert.equal(listRes.body.conversations[0].id, convId);

    // List conversations with different device-id should return empty
    const listResEmpty = await request.get('/api/ai/conversations', {
      headers: { 'X-YeneDesk-Device-Id': 'different-device' },
    });
    assert.equal(listResEmpty.status, 200);
    assert.equal(listResEmpty.body.conversations.length, 0);

    // Add some messages to the conversation
    db.prepare('INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, ?, ?)')
      .run(convId, 'user', 'Hello there');
    db.prepare('INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, ?, ?)')
      .run(convId, 'assistant', 'How can I help you today?');

    // Get messages for the conversation
    const messagesRes = await request.get(`/api/ai/conversations/${convId}/messages`, {
      headers: { 'X-YeneDesk-Device-Id': 'test-uuid-device' },
    });
    assert.equal(messagesRes.status, 200);
    assert.equal(messagesRes.body.messages.length, 2);
    assert.equal(messagesRes.body.messages[0].content, 'Hello there');
    assert.equal(messagesRes.body.messages[1].content, 'How can I help you today?');

    // Get messages for mismatched device-id should return 404
    const messagesRes404 = await request.get(`/api/ai/conversations/${convId}/messages`, {
      headers: { 'X-YeneDesk-Device-Id': 'different-device' },
    });
    assert.equal(messagesRes404.status, 404);

    // Rename conversation
    const renameRes = await request.patch(`/api/ai/conversations/${convId}`, {
      headers: { 'X-YeneDesk-Device-Id': 'test-uuid-device' },
      body: { title: 'Renamed Sub-Chat' },
    });
    assert.equal(renameRes.status, 200);
    assert.equal(renameRes.body.conversation.title, 'Renamed Sub-Chat');
  });

  it('treats device ids with SQL wildcard characters as literal conversation owners', async () => {
    const { request } = setupTestApp();

    const ownerRes = await request.post('/api/ai/conversations', {
      headers: { 'X-YeneDesk-Device-Id': 'literal-device' },
      body: { title: 'Private literal chat' },
    });
    assert.equal(ownerRes.status, 200);

    for (const deviceId of ['%', '_']) {
      const listRes = await request.get('/api/ai/conversations', {
        headers: { 'X-YeneDesk-Device-Id': deviceId },
      });
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.conversations.length, 0);
    }
  });

  it('sends ask messages to the selected database conversation', async () => {
    const aiFetch = mockAiFetch([{ textContent: 'Selected thread reply.' }]);
    cleanups.push(aiFetch.restore);

    const { request } = setupTestApp({
      env: {
        FIREWORKS_API_KEY: 'test-key',
        FIREWORKS_MODEL: 'test-model',
      },
    });

    const createRes = await request.post('/api/ai/conversations', {
      headers: { 'X-YeneDesk-Device-Id': 'flow-device' },
      body: { title: 'Selected Chat' },
    });
    const convId = createRes.body.conversation.id;

    const askRes = await request.post('/api/ai/ask', {
      headers: {
        'X-YeneDesk-Device-Id': 'flow-device',
        'X-YeneDesk-Conversation-Id': String(convId),
      },
      body: { question: 'write into this thread' },
    });
    assert.equal(askRes.status, 200);

    const messagesRes = await request.get(`/api/ai/conversations/${convId}/messages`, {
      headers: { 'X-YeneDesk-Device-Id': 'flow-device' },
    });
    assert.equal(messagesRes.status, 200);
    assert.deepEqual(messagesRes.body.messages.map((message) => [message.role, message.content]), [
      ['user', 'write into this thread'],
      ['assistant', 'Selected thread reply.'],
    ]);
  });

  it('returns 404 when ask targets a conversation owned by another device', async () => {
    const { request } = setupTestApp();
    const createRes = await request.post('/api/ai/conversations', {
      headers: { 'X-YeneDesk-Device-Id': 'owner-device' },
      body: { title: 'Private Chat' },
    });

    const askRes = await request.post('/api/ai/ask', {
      headers: {
        'X-YeneDesk-Device-Id': 'other-device',
        'X-YeneDesk-Conversation-Id': String(createRes.body.conversation.id),
      },
      body: { question: 'should not write' },
    });

    assert.equal(askRes.status, 404);
  });

  it('returns a real 404 before starting SSE when ask streams to another device conversation', async () => {
    const { request } = setupTestApp();
    const createRes = await request.post('/api/ai/conversations', {
      headers: { 'X-YeneDesk-Device-Id': 'stream-owner-device' },
      body: { title: 'Private Stream Chat' },
    });

    const askRes = await request.post('/api/ai/ask', {
      headers: {
        Accept: 'text/event-stream',
        'X-YeneDesk-Device-Id': 'stream-other-device',
        'X-YeneDesk-Conversation-Id': String(createRes.body.conversation.id),
      },
      body: { question: 'should not stream' },
    });

    assert.equal(askRes.status, 404);
    assert.equal(String(askRes.headers['content-type']).includes('text/event-stream'), false);
  });

  it('deletes owned conversations and messages but hides mismatched devices', async () => {
    const { request, db } = setupTestApp();

    const createRes = await request.post('/api/ai/conversations', {
      headers: { 'X-YeneDesk-Device-Id': 'delete-device' },
      body: { title: 'Delete Me' },
    });
    const convId = createRes.body.conversation.id;
    db.prepare('INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, ?, ?)')
      .run(convId, 'user', 'remove me');

    const mismatchRes = await request.delete(`/api/ai/conversations/${convId}`, {
      headers: { 'X-YeneDesk-Device-Id': 'other-delete-device' },
    });
    assert.equal(mismatchRes.status, 404);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM ai_messages WHERE conversation_id = ?').get(convId).count, 1);

    const deleteRes = await request.delete(`/api/ai/conversations/${convId}`, {
      headers: { 'X-YeneDesk-Device-Id': 'delete-device' },
    });
    assert.equal(deleteRes.status, 204);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM ai_messages WHERE conversation_id = ?').get(convId).count, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM ai_conversations WHERE id = ?').get(convId).count, 0);

    const messagesRes = await request.get(`/api/ai/conversations/${convId}/messages`, {
      headers: { 'X-YeneDesk-Device-Id': 'delete-device' },
    });
    assert.equal(messagesRes.status, 404);
  });
});
