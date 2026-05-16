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

