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

function silentLogger() {
  return {
    debug() {},
    info() {},
    warn() {},
    error() {},
  };
}

describe('core module task recurrence', () => {
  it('infers a monthly recurrence phrase and scheduler creates the next open instance', async () => {
    const { request, db } = setupTestApp({ env: { TZ: 'UTC' } });

    const created = await request.post('/api/tasks', {
      body: { content: 'pay rent on the 1st of every month', type: 'general' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.recurrence_rule, 'monthly:1@09:00');
    assert.ok(created.body.recurrence_group_id);
    assert.ok(created.body.due_date);

    const completed = await request.patch(`/api/tasks/${created.body.id}/complete`, {
      body: { completed: true },
    });
    assert.equal(completed.status, 200);

    const { createScheduler } = require('../lib/scheduler');
    const scheduler = createScheduler({
      db,
      now: () => new Date(),
      timezone: 'UTC',
      logger: silentLogger(),
    });
    const tick = scheduler.tick();

    assert.equal(tick.skipped, false);
    assert.equal(tick.tasksGenerated, 1);

    const openInstances = db.prepare(`
      SELECT *
      FROM tasks
      WHERE recurrence_group_id = ?
        AND is_completed = 0
        AND deleted_at IS NULL
    `).all(created.body.recurrence_group_id);
    assert.equal(openInstances.length, 1);
    assert.equal(openInstances[0].recurrence_rule, 'monthly:1@09:00');
  });
});

describe('core module notes and journals', () => {
  it('rejects tags that normalize to empty strings', async () => {
    const { request } = setupTestApp();
    const response = await request.post('/api/notes', {
      body: {
        title: 'Bad tag',
        content: '<p>Body</p>',
        tags: ['!!!'],
      },
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.error, 'Use tag names with letters, numbers, hyphens, or underscores');
  });

  it('restores a soft-deleted journal row instead of creating duplicates', async () => {
    const { request, db } = setupTestApp();

    const first = await request.post('/api/journal/today');
    assert.equal(first.status, 200);

    db.prepare("UPDATE notes SET deleted_at = datetime('now') WHERE id = ?").run(first.body.id);

    const second = await request.post('/api/journal/today');
    assert.equal(second.status, 200);
    assert.equal(second.body.id, first.body.id);

    const rows = db.prepare('SELECT COUNT(*) AS count FROM notes WHERE journal_date = ?').get(first.body.journal_date);
    assert.equal(rows.count, 1);
  });

  it('sanitizes journal setup through both journal endpoints', async () => {
    const { request, db } = setupTestApp();
    db.prepare(`
      INSERT INTO app_settings (key, value, updated_at)
      VALUES ('journal.prompt', ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run('<img src=x onerror=alert(1)>Today<script>alert(1)</script>');

    const notesEndpoint = await request.post('/api/notes/journal/today');
    const journalEndpoint = await request.post('/api/journal/today');

    assert.equal(notesEndpoint.status, 200);
    assert.equal(journalEndpoint.status, 200);
    assert.equal(notesEndpoint.body.content, '<p>Today</p>');
    assert.equal(journalEndpoint.body.content, '<p>Today</p>');
    assert.equal(notesEndpoint.body.content, journalEndpoint.body.content);
    assert.equal(notesEndpoint.body.content.includes('<script>'), false);

    db.prepare('UPDATE notes SET content = ?, content_text = ? WHERE id = ?')
      .run('<p>Keep this entry</p><script>alert(1)</script><img src=x onerror=alert(1)>', 'alert(1)', notesEndpoint.body.id);
    const sanitizedExistingViaNotes = await request.post('/api/notes/journal/today');
    assert.equal(sanitizedExistingViaNotes.status, 200);
    assert.equal(sanitizedExistingViaNotes.body.content, '<p>Keep this entry</p>');
    assert.equal(sanitizedExistingViaNotes.body.content_text, 'Keep this entry');

    db.prepare('UPDATE notes SET content = ?, content_text = ? WHERE id = ?')
      .run('<p>Keep this entry</p><script>alert(1)</script><img src=x onerror=alert(1)>', 'alert(1)', notesEndpoint.body.id);
    const sanitizedExistingViaJournal = await request.post('/api/journal/today');
    assert.equal(sanitizedExistingViaJournal.status, 200);
    assert.equal(sanitizedExistingViaJournal.body.content, '<p>Keep this entry</p>');
    assert.equal(sanitizedExistingViaJournal.body.content_text, 'Keep this entry');
  });
});
