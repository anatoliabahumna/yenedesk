const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createTestApp } = require('./helpers/test-app');
const { parseCommand } = require('../lib/commands/parser');

const reference = new Date('2026-05-16T12:00:00.000Z');

describe('command parser', () => {
  it('parses task/date/amount/category examples deterministically', () => {
    const task = parseCommand('add task buy milk Friday', { reference, timezone: 'UTC' });
    assert.equal(task.intent, 'task');
    assert.equal(task.draft.task.content, 'buy milk');
    assert.equal(task.draft.task.due_date, '2026-05-22');

    const implicitTask = parseCommand('buy milk Friday', { reference, timezone: 'UTC' });
    assert.equal(implicitTask.intent, 'task');
    assert.equal(implicitTask.draft.task.content, 'buy milk');

    const spend = parseCommand('spend 45 on groceries Friday', { reference, timezone: 'UTC' });
    assert.equal(spend.intent, 'finance');
    assert.equal(spend.draft.transaction.amount, 45);
    assert.equal(spend.draft.transaction.category, 'groceries');
    assert.equal(spend.draft.transaction.date, '2026-05-22');
    assert.equal(spend.needsConfirmation, true);

    const mixed = parseCommand('buy groceries $45 Friday', { reference, timezone: 'UTC' });
    assert.equal(mixed.intent, 'multi');
    assert.equal(mixed.needsConfirmation, true);
    assert.equal(mixed.draft.task.content, 'buy groceries');
    assert.equal(mixed.draft.task.due_date, '2026-05-22');
    assert.equal(mixed.draft.transaction.amount, 45);
    assert.equal(mixed.draft.transaction.category, 'groceries');
  });

  it('parses note, journal, income, workout, meal, navigation, and settings', () => {
    assert.equal(parseCommand('note UI ideas', { reference, timezone: 'UTC' }).draft.note.kind, 'note');
    assert.equal(parseCommand('journal today was productive', { reference, timezone: 'UTC' }).draft.note.kind, 'journal');
    assert.equal(parseCommand('income 1200 salary', { reference, timezone: 'UTC' }).draft.transaction.kind, 'income');
    assert.equal(parseCommand('workout run 35m yesterday', { reference, timezone: 'UTC' }).draft.workout.duration_minutes, 35);
    assert.equal(parseCommand('plan pasta Wednesday', { reference, timezone: 'UTC' }).draft.meal.date, '2026-05-20');
    assert.equal(parseCommand('go finance', { reference, timezone: 'UTC' }).route, '/finance');
    assert.equal(parseCommand('theme dark', { reference, timezone: 'UTC' }).draft.setting.theme, 'dark');
    assert.equal(parseCommand('density compact', { reference, timezone: 'UTC' }).draft.setting.density, 'compact');
  });
});

describe('command routes', () => {
  it('previews commands and executes safe task commands', async () => {
    const { request, db, cleanup } = createTestApp();
    try {
      const preview = await request.post('/api/commands/preview', {
        body: { text: 'add task write weekly plan Friday' },
      });

      assert.equal(preview.status, 200);
      assert.equal(preview.body.intent, 'task');
      assert.equal(preview.body.draft.task.content, 'write weekly plan');

      const executed = await request.post('/api/commands/execute', {
        body: { text: 'add task write weekly plan Friday' },
      });

      assert.equal(executed.status, 201);
      assert.equal(executed.body.result.route, '/tasks');
      const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(executed.body.result.id);
      assert.equal(task.content, 'write weekly plan');
    } finally {
      cleanup();
    }
  });

  it('requires confirmation for finance and multi-draft commands', async () => {
    const { request, db, cleanup } = createTestApp();
    try {
      const preview = await request.post('/api/commands/preview', {
        body: { text: 'buy groceries $45 Friday' },
      });

      assert.equal(preview.status, 200);
      assert.equal(preview.body.intent, 'multi');
      assert.equal(preview.body.needsConfirmation, true);
      assert.equal(preview.body.draft.task.content, 'buy groceries');
      assert.equal(preview.body.draft.transaction.category, 'groceries');

      const rejected = await request.post('/api/commands/execute', {
        body: { text: 'buy groceries $45 Friday' },
      });
      assert.equal(rejected.status, 422);

      const executed = await request.post('/api/commands/execute', {
        body: { text: 'buy groceries $45 Friday', confirmed: true },
      });
      assert.equal(executed.status, 201);
      assert.equal(executed.body.result.results.length, 2);

      const task = db.prepare('SELECT * FROM tasks WHERE content = ?').get('buy groceries');
      assert.ok(task);
      const transaction = db.prepare(`
        SELECT t.*, c.name AS category_name
        FROM finance_transactions t
        JOIN finance_categories c ON c.id = t.category_id
        WHERE c.name = ?
      `).get('groceries');
      assert.equal(transaction.amount, 45);
    } finally {
      cleanup();
    }
  });

  it('executes appearance commands as client actions', async () => {
    const { request, cleanup } = createTestApp();
    try {
      const theme = await request.post('/api/commands/execute', {
        body: { text: 'theme dark' },
      });
      assert.equal(theme.status, 201);
      assert.deepEqual(theme.body.result.clientAction, { type: 'theme', value: 'dark' });

      const density = await request.post('/api/commands/execute', {
        body: { text: 'density compact' },
      });
      assert.equal(density.status, 201);
      assert.deepEqual(density.body.result.clientAction, { type: 'density', value: 'compact' });
    } finally {
      cleanup();
    }
  });

  it('returns 422 for invalid commands', async () => {
    const { request, cleanup } = createTestApp();
    try {
      const response = await request.post('/api/commands/preview', {
        body: { text: '???' },
      });

      assert.equal(response.status, 422);
      assert.equal(response.body.error, 'Command could not be parsed');
    } finally {
      cleanup();
    }
  });
});
