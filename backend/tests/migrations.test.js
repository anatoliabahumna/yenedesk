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

function oldTelegramQueryTableName() {
  return ['telegram', 'recent', 'queries'].join('_');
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
    assert.equal(sqliteObject(db, 'table', oldTelegramQueryTableName()), undefined);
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
      'ingestion_id',
      'created_at',
    ]);

    const versionBefore = Number(db.pragma('user_version', { simple: true }));
    runMigrations(db);
    const versionAfter = Number(db.pragma('user_version', { simple: true }));

    assert.equal(versionAfter, versionBefore);
  });

  it('seeds module visibility from existing data when migrating old databases', () => {
    const { db } = setupTestApp();
    db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Food', 'expense');
    db.prepare(`
      INSERT INTO finance_transactions (category_id, amount, date, note)
      SELECT id, 9, '2026-05-18', 'Coffee' FROM finance_categories WHERE name = 'Food'
    `).run();
    db.prepare("INSERT INTO fitness_workouts (date, type, duration_minutes) VALUES (?, ?, ?)")
      .run('2026-05-18', 'Running', 25);
    db.pragma('user_version = 15');

    runMigrations(db);

    const rows = db.prepare("SELECT key, value FROM app_settings WHERE key LIKE 'modules.%'").all();
    const values = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    assert.equal(values['modules.finance.enabled'], 'true');
    assert.equal(values['modules.fitness.enabled'], 'true');
    assert.equal(values['modules.meal.enabled'], 'false');
  });

  it('seeds module visibility from existing budgets, recurring finance, and recipes', () => {
    const { db } = setupTestApp();
    const category = db
      .prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?) RETURNING id")
      .get('Utilities', 'expense');
    db.prepare("INSERT INTO finance_budgets (category_id, month, amount) VALUES (?, ?, ?)")
      .run(category.id, '2026-05', 200);
    db.prepare(`
      INSERT INTO finance_recurring (category_id, amount, recurrence_rule, next_due_date, active)
      VALUES (?, ?, ?, ?, 1)
    `).run(category.id, 40, 'monthly@09:00', '2026-05-20');
    db.prepare("INSERT INTO meal_recipes (title, ingredients, steps) VALUES (?, ?, ?)")
      .run('Lentil soup', 'Lentils', 'Cook');
    db.pragma('user_version = 15');

    runMigrations(db);

    const rows = db.prepare("SELECT key, value FROM app_settings WHERE key LIKE 'modules.%'").all();
    const values = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    assert.equal(values['modules.finance.enabled'], 'true');
    assert.equal(values['modules.fitness.enabled'], 'false');
    assert.equal(values['modules.meal.enabled'], 'true');
  });

  it('migrates old Telegram query context into conversations and drops the table', () => {
    const { db } = setupTestApp();
    const table = oldTelegramQueryTableName();

    db.exec(`
      CREATE TABLE ${table} (
        chat_id TEXT PRIMARY KEY,
        question TEXT NOT NULL,
        query_json TEXT NOT NULL,
        data_json TEXT NOT NULL,
        answer TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    db.prepare(`
      INSERT INTO ${table} (chat_id, question, query_json, data_json, answer, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      'chat-needs-copy',
      'What reminders do I have?',
      JSON.stringify({ module: 'tasks' }),
      JSON.stringify({ items: [] }),
      'You do not have any reminders.',
      '2026-05-15 10:00:00',
    );
    db.prepare(`
      INSERT INTO ${table} (chat_id, question, query_json, data_json, answer, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      'chat-already-copied',
      'What did I spend?',
      JSON.stringify({ module: 'finance' }),
      JSON.stringify({ total_expense: 42 }),
      'You spent 42.',
      '2026-05-15 11:00:00',
    );
    const existingConversation = db
      .prepare("INSERT INTO ai_conversations (surface, external_key) VALUES ('telegram', ?)")
      .run('chat-already-copied');

    db.pragma('user_version = 14');
    runMigrations(db);

    assert.equal(sqliteObject(db, 'table', table), undefined);
    assert.equal(Number(db.pragma('user_version', { simple: true })), 17);

    const copiedConversation = db
      .prepare("SELECT id FROM ai_conversations WHERE surface = 'telegram' AND external_key = ?")
      .get('chat-needs-copy');
    const copiedMessages = db
      .prepare('SELECT role, content, created_at FROM ai_messages WHERE conversation_id = ? ORDER BY id')
      .all(copiedConversation.id);
    const existingMessages = db
      .prepare('SELECT COUNT(*) AS count FROM ai_messages WHERE conversation_id = ?')
      .get(existingConversation.lastInsertRowid);

    assert.deepEqual(copiedMessages, [
      {
        role: 'user',
        content: 'What reminders do I have?',
        created_at: '2026-05-15 10:00:00',
      },
      {
        role: 'assistant',
        content: 'You do not have any reminders.',
        created_at: '2026-05-15 10:00:00',
      },
    ]);
    assert.equal(existingMessages.count, 0);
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
