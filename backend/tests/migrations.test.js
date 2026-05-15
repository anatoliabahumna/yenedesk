const { afterEach, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { createTestApp } = require('./helpers/test-app');
const { searchNotes } = require('../lib/notes-search');
const { runMigrations } = require('../lib/migrations');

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

function sqliteObject(db, type, name) {
  return db.prepare('SELECT name, sql FROM sqlite_master WHERE type = ? AND name = ?').get(type, name);
}

function setupTestAppWithoutSqliteVec() {
  const originalLoad = Module._load;
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === 'sqlite-vec') {
      throw new Error('sqlite-vec unavailable in test');
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    return setupTestApp();
  } finally {
    Module._load = originalLoad;
  }
}

describe('core module migrations', () => {
  it('creates notes FTS external-content table and sync triggers on fresh databases', () => {
    const { db } = setupTestApp();

    assert.ok(sqliteObject(db, 'table', 'notes_fts'));
    assert.ok(sqliteObject(db, 'trigger', 'notes_ai'));
    assert.ok(sqliteObject(db, 'trigger', 'notes_ad'));
    assert.ok(sqliteObject(db, 'trigger', 'notes_au'));

    const noteColumns = db.prepare("PRAGMA table_info('notes')").all().map((column) => column.name);
    assert.equal(noteColumns.includes('content_text'), true);

    const version = Number(db.pragma('user_version', { simple: true }));
    assert.equal(version >= 9, true);
  });

  it('keeps notes FTS in sync for insert, update, soft delete filtering, and rebuild', async () => {
    const { request, db } = setupTestApp();

    const created = await request.post('/api/notes', {
      body: { title: 'FTS alpha', content: '<p>blue cobalt</p>' },
    });
    assert.equal(created.status, 201);
    assert.deepEqual(
      db.prepare("SELECT title FROM notes_fts WHERE notes_fts MATCH 'cobalt'").all(),
      [{ title: 'FTS alpha' }],
    );

    const updated = await request.patch(`/api/notes/${created.body.id}`, {
      body: { content: '<p>green amber</p>' },
    });
    assert.equal(updated.status, 200);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM notes_fts WHERE notes_fts MATCH 'cobalt'").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM notes_fts WHERE notes_fts MATCH 'amber'").get().count, 1);

    const deleted = await request.delete(`/api/notes/${created.body.id}`);
    assert.equal(deleted.status, 204);
    assert.deepEqual(searchNotes(db, 'amber'), []);

    db.prepare("INSERT INTO notes_fts(notes_fts) VALUES('rebuild')").run();
    assert.deepEqual(searchNotes(db, 'amber'), []);
  });

  it('creates ai_calls observability table and indexes idempotently', () => {
    const { db } = setupTestApp();

    assert.ok(sqliteObject(db, 'table', 'ai_calls'));
    assert.ok(sqliteObject(db, 'index', 'idx_ai_calls_created_at'));
    assert.ok(sqliteObject(db, 'index', 'idx_ai_calls_request_id'));
    assert.ok(sqliteObject(db, 'index', 'idx_ai_calls_purpose'));

    const columns = db.prepare("PRAGMA table_info('ai_calls')").all().map((column) => column.name);
    assert.deepEqual(columns, [
      'id',
      'request_id',
      'surface',
      'call_purpose',
      'provider',
      'adapter',
      'model',
      'prompt_tokens',
      'completion_tokens',
      'cache_read_tokens',
      'cache_write_tokens',
      'cost_usd',
      'duration_ms',
      'status_code',
      'retry_count',
      'finish_reason',
      'tool_calls_count',
      'error_message',
      'created_at',
    ]);

    const versionBefore = Number(db.pragma('user_version', { simple: true }));
    runMigrations(db);
    const versionAfter = Number(db.pragma('user_version', { simple: true }));

    assert.equal(versionAfter, versionBefore);
  });

  it('creates ai conversation tables and indexes idempotently', () => {
    const { db } = setupTestApp();

    assert.ok(sqliteObject(db, 'table', 'ai_conversations'));
    assert.ok(sqliteObject(db, 'table', 'ai_messages'));
    assert.ok(sqliteObject(db, 'index', 'idx_ai_conversations_lookup'));
    assert.ok(sqliteObject(db, 'index', 'idx_ai_messages_conv'));

    const conversationColumns = db
      .prepare("PRAGMA table_info('ai_conversations')")
      .all()
      .map((column) => column.name);
    assert.deepEqual(conversationColumns, [
      'id',
      'surface',
      'external_key',
      'title',
      'created_at',
      'updated_at',
    ]);

    const messageColumns = db
      .prepare("PRAGMA table_info('ai_messages')")
      .all()
      .map((column) => column.name);
    assert.deepEqual(messageColumns, [
      'id',
      'conversation_id',
      'role',
      'content',
      'tool_calls_json',
      'tool_name',
      'tool_result_json',
      'prompt_tokens',
      'completion_tokens',
      'created_at',
    ]);

    const versionBefore = Number(db.pragma('user_version', { simple: true }));
    runMigrations(db);
    const versionAfter = Number(db.pragma('user_version', { simple: true }));

    assert.equal(versionAfter, versionBefore);
  });

  it('creates semantic notes vector metadata and virtual table when enabled', () => {
    const { db } = setupTestApp();

    assert.ok(sqliteObject(db, 'table', 'notes_vec_meta'));
    assert.ok(sqliteObject(db, 'table', 'notes_vec'));

    const metaColumns = db
      .prepare("PRAGMA table_info('notes_vec_meta')")
      .all()
      .map((column) => column.name);
    assert.deepEqual(metaColumns, ['note_id', 'model', 'content_hash', 'embedded_at']);

    const vecColumns = db
      .prepare("PRAGMA table_info('notes_vec')")
      .all()
      .map((column) => column.name);
    assert.deepEqual(vecColumns, ['note_id', 'embedding']);

    const versionBefore = Number(db.pragma('user_version', { simple: true }));
    runMigrations(db);
    const versionAfter = Number(db.pragma('user_version', { simple: true }));

    assert.equal(versionAfter, versionBefore);
    assert.equal(versionAfter >= 13, true);
  });

  it('creates meal plan soft-delete column idempotently', () => {
    const { db } = setupTestApp();

    const columns = db
      .prepare("PRAGMA table_info('meal_plans')")
      .all()
      .map((column) => column.name);
    assert.equal(columns.includes('deleted_at'), true);

    const versionBefore = Number(db.pragma('user_version', { simple: true }));
    runMigrations(db);
    const versionAfter = Number(db.pragma('user_version', { simple: true }));

    assert.equal(versionAfter, versionBefore);
    assert.equal(versionAfter >= 14, true);
  });

  it('creates semantic metadata but skips virtual table when sqlite-vec is disabled', () => {
    const { db } = setupTestAppWithoutSqliteVec();

    assert.ok(sqliteObject(db, 'table', 'notes_vec_meta'));
    assert.equal(sqliteObject(db, 'table', 'notes_vec'), undefined);

    const version = Number(db.pragma('user_version', { simple: true }));
    assert.equal(version >= 13, true);
  });
});
