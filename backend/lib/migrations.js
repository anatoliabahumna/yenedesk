// Schema migrations keyed off PRAGMA user_version.
//
// Migrations run in the order listed below. Each migration's `id` is the
// user_version it writes. Migrations must be idempotent (guard on column
// presence, etc.) because schema.sql may create fresh DBs with everything
// already in place; the runner then only bumps user_version.
//
// When adding a new migration, append it to the end of the list.

function tableExists(db, name) {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name);
  return Boolean(row);
}

function columnNames(db, table) {
  return db.prepare(`PRAGMA table_info('${table}')`).all().map((column) => column.name);
}

function indexExists(db, name) {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?")
    .get(name);
  return Boolean(row);
}

function triggerExists(db, name) {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name = ?")
    .get(name);
  return Boolean(row);
}

function legacyTelegramQueryTableName() {
  return ['telegram', 'recent', 'queries'].join('_');
}

function addColumnIfMissing(db, table, definition) {
  if (!tableExists(db, table)) return;
  const column = definition.trim().split(/\s+/)[0];
  if (columnNames(db, table).includes(column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
}

function createIndexIfMissing(db, sql) {
  const match = sql.match(/INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s]+)/i);
  if (match && indexExists(db, match[1])) return;
  db.exec(sql);
}

function stripHtmlForMigration(html) {
  try {
    return require('./html-to-text').htmlToText(html);
  } catch {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

function createAiCallsSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_calls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT NOT NULL,
      surface TEXT NOT NULL,
      call_purpose TEXT NOT NULL,
      provider TEXT NOT NULL,
      adapter TEXT NOT NULL,
      model TEXT NOT NULL,
      prompt_tokens INTEGER,
      completion_tokens INTEGER,
      cache_read_tokens INTEGER,
      cache_write_tokens INTEGER,
      cost_usd REAL,
      duration_ms INTEGER NOT NULL,
      status_code INTEGER,
      retry_count INTEGER NOT NULL DEFAULT 0,
      finish_reason TEXT,
      tool_calls_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_ai_calls_created_at ON ai_calls(created_at DESC)');
  createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_ai_calls_request_id ON ai_calls(request_id)');
  createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_ai_calls_purpose ON ai_calls(call_purpose, created_at DESC)');
}

function createAiConversationSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      surface TEXT NOT NULL,
      external_key TEXT,
      title TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES ai_conversations(id),
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'tool')),
      content TEXT,
      tool_calls_json TEXT,
      tool_name TEXT,
      tool_result_json TEXT,
      prompt_tokens INTEGER,
      completion_tokens INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  createIndexIfMissing(db, 'CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_conversations_lookup ON ai_conversations(surface, external_key)');
  createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_ai_messages_conv ON ai_messages(conversation_id, id)');
}

function isSemanticEnabled() {
  return typeof globalThis.isSemanticEnabled === 'function' && globalThis.isSemanticEnabled();
}

function createNotesVectorSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS notes_vec_meta (
      note_id INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
      model TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      embedded_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  if (!isSemanticEnabled()) return;

  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS notes_vec USING vec0(
      note_id INTEGER PRIMARY KEY,
      embedding float[1536]
    )
  `);
}

function dropLegacyTelegramQueryContext(db) {
  try {
    db.pragma('busy_timeout = 5000');
  } catch {
    // Older SQLite builds may not expose this pragma; the migration remains idempotent.
  }

  const table = legacyTelegramQueryTableName();
  if (!tableExists(db, table)) return;

  createAiConversationSchema(db);

  const rows = db
    .prepare(`SELECT chat_id, question, answer, updated_at FROM ${table}`)
    .all();
  const findConversation = db.prepare(
    "SELECT id FROM ai_conversations WHERE surface = 'telegram' AND external_key = ?",
  );
  const insertConversation = db.prepare(`
    INSERT INTO ai_conversations (surface, external_key, created_at, updated_at)
    VALUES ('telegram', ?, ?, ?)
  `);
  const insertMessage = db.prepare(`
    INSERT INTO ai_messages (conversation_id, role, content, created_at)
    VALUES (?, ?, ?, ?)
  `);

  for (const row of rows) {
    const chatId = String(row.chat_id || '');
    if (!chatId || findConversation.get(chatId)) continue;

    const timestamp = row.updated_at || new Date().toISOString().replace('T', ' ').slice(0, 19);
    const inserted = insertConversation.run(chatId, timestamp, timestamp);
    insertMessage.run(inserted.lastInsertRowid, 'user', row.question, timestamp);
    insertMessage.run(inserted.lastInsertRowid, 'assistant', row.answer, timestamp);
  }

  db.exec(`DROP TABLE IF EXISTS ${table}`);
}

function countRows(db, table, where = '') {
  if (!tableExists(db, table)) return 0;
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table} ${where}`).get();
  return Number(row?.count) || 0;
}

function seedModuleEnabledSettings(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);

  const insertDefault = db.prepare(`
    INSERT OR IGNORE INTO app_settings (key, value, updated_at)
    VALUES (?, 'false', datetime('now'))
  `);
  const enable = db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, 'true', datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value = 'true',
      updated_at = datetime('now')
  `);
  const seed = (key, hasRows) => {
    if (hasRows) enable.run(key);
    else insertDefault.run(key);
  };

  seed('modules.finance.enabled', (
    countRows(db, 'finance_transactions', 'WHERE deleted_at IS NULL') > 0 ||
    countRows(db, 'finance_budgets') > 0 ||
    countRows(db, 'finance_recurring', 'WHERE active = 1') > 0
  ));
  seed('modules.fitness.enabled', countRows(db, 'fitness_workouts') > 0);
  seed('modules.meal.enabled', (
    countRows(db, 'meal_plans', 'WHERE deleted_at IS NULL') > 0 ||
    countRows(db, 'meal_recipes', 'WHERE deleted_at IS NULL') > 0
  ));
}

const MIGRATIONS = [
  {
    id: 1,
    name: 'add_notes_kind',
    up(db) {
      if (!tableExists(db, 'notes')) return;
      if (columnNames(db, 'notes').includes('kind')) return;

      db.exec(
        "ALTER TABLE notes ADD COLUMN kind TEXT CHECK(kind IN ('note', 'journal')) DEFAULT 'note'",
      );
      db.exec("UPDATE notes SET kind = 'note' WHERE kind IS NULL OR kind = ''");
    },
  },
  {
    id: 2,
    name: 'add_fitness_workout_stats',
    up(db) {
      if (!tableExists(db, 'fitness_workouts')) return;
      const existing = new Set(columnNames(db, 'fitness_workouts'));

      if (!existing.has('type')) {
        db.exec('ALTER TABLE fitness_workouts ADD COLUMN type TEXT');
      }
      if (!existing.has('duration_minutes')) {
        db.exec('ALTER TABLE fitness_workouts ADD COLUMN duration_minutes INTEGER DEFAULT 0');
      }
      if (!existing.has('calories_burned')) {
        db.exec('ALTER TABLE fitness_workouts ADD COLUMN calories_burned INTEGER DEFAULT 0');
      }
      if (!existing.has('steps')) {
        db.exec('ALTER TABLE fitness_workouts ADD COLUMN steps INTEGER DEFAULT 0');
      }
    },
  },
  {
    id: 3,
    name: 'add_tasks_updated_at',
    up(db) {
      if (!tableExists(db, 'tasks')) return;
      if (columnNames(db, 'tasks').includes('updated_at')) return;

      db.exec('ALTER TABLE tasks ADD COLUMN updated_at TEXT');
      db.exec('UPDATE tasks SET updated_at = created_at WHERE updated_at IS NULL');
    },
  },
  {
    id: 4,
    name: 'reserved_telegram_query_context',
    up() {},
  },
  {
    id: 5,
    name: 'add_tasks_sort_order',
    up(db) {
      if (!tableExists(db, 'tasks')) return;
      if (columnNames(db, 'tasks').includes('sort_order')) return;
      db.exec('ALTER TABLE tasks ADD COLUMN sort_order INTEGER DEFAULT 0');
    },
  },
  {
    id: 6,
    name: 'add_recipe_metadata',
    up(db) {
      if (!tableExists(db, 'meal_recipes')) return;
      const existing = new Set(columnNames(db, 'meal_recipes'));
      if (!existing.has('prep_minutes')) {
        db.exec('ALTER TABLE meal_recipes ADD COLUMN prep_minutes INTEGER');
      }
      if (!existing.has('servings')) {
        db.exec('ALTER TABLE meal_recipes ADD COLUMN servings INTEGER');
      }
      if (!existing.has('calories')) {
        db.exec('ALTER TABLE meal_recipes ADD COLUMN calories INTEGER');
      }
    },
  },
  {
    id: 7,
    name: 'add_soft_delete_columns',
    up(db) {
      for (const table of ['notes', 'tasks', 'meal_recipes']) {
        if (!tableExists(db, table)) continue;
        if (columnNames(db, table).includes('deleted_at')) continue;
        db.exec(`ALTER TABLE ${table} ADD COLUMN deleted_at TEXT`);
      }
    },
  },
  {
    id: 8,
    name: 'core_modules_schema',
    up(db) {
      addColumnIfMissing(db, 'notes', "content_text TEXT NOT NULL DEFAULT ''");
      addColumnIfMissing(db, 'notes', 'is_dashboard_pinned INTEGER DEFAULT 0');
      addColumnIfMissing(db, 'notes', 'journal_date TEXT');
      if (tableExists(db, 'notes') && columnNames(db, 'notes').includes('content_text')) {
        const updateContentText = db.prepare('UPDATE notes SET content_text = ? WHERE id = ?');
        for (const row of db.prepare("SELECT id, content FROM notes WHERE content_text IS NULL OR content_text = ''").all()) {
          updateContentText.run(stripHtmlForMigration(row.content), row.id);
        }
      }

      addColumnIfMissing(db, 'tasks', 'completed_at TEXT');
      addColumnIfMissing(db, 'tasks', 'original_due_date TEXT');
      addColumnIfMissing(db, 'tasks', 'recurrence_rule TEXT');
      addColumnIfMissing(db, 'tasks', 'recurrence_group_id TEXT');
      addColumnIfMissing(db, 'tasks', 'parent_task_id INTEGER REFERENCES tasks(id)');

      addColumnIfMissing(db, 'finance_transactions', 'import_batch_id INTEGER REFERENCES finance_import_batches(id)');
      addColumnIfMissing(db, 'finance_transactions', "updated_at TEXT DEFAULT (datetime('now'))");
      addColumnIfMissing(db, 'finance_transactions', 'deleted_at TEXT');

      db.exec(`
        CREATE TABLE IF NOT EXISTS note_tags (
          note_id INTEGER NOT NULL REFERENCES notes(id),
          tag TEXT NOT NULL,
          PRIMARY KEY (note_id, tag)
        );

        CREATE TABLE IF NOT EXISTS note_revisions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          note_id INTEGER NOT NULL REFERENCES notes(id),
          title TEXT,
          content_html TEXT,
          saved_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS finance_import_batches (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          file_name TEXT NOT NULL,
          imported_at TEXT NOT NULL DEFAULT (datetime('now')),
          count INTEGER NOT NULL DEFAULT 0,
          source TEXT
        );

        CREATE TABLE IF NOT EXISTS finance_budgets (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category_id INTEGER NOT NULL REFERENCES finance_categories(id),
          month TEXT NOT NULL,
          amount NUMERIC NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(category_id, month)
        );

        CREATE TABLE IF NOT EXISTS finance_recurring (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category_id INTEGER NOT NULL REFERENCES finance_categories(id),
          amount NUMERIC NOT NULL,
          recurrence_rule TEXT NOT NULL,
          next_due_date TEXT NOT NULL,
          note TEXT,
          active INTEGER NOT NULL DEFAULT 1,
          skip_next_count INTEGER NOT NULL DEFAULT 0,
          last_generated_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS scheduler_runs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          started_at TEXT NOT NULL,
          finished_at TEXT,
          tasks_generated INTEGER DEFAULT 0,
          transactions_generated INTEGER DEFAULT 0,
          errors_json TEXT
        );

        CREATE TABLE IF NOT EXISTS backup_snapshots (
          id TEXT PRIMARY KEY,
          file_name TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          sha256 TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);

      createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_note_tags_tag ON note_tags(tag)');
      createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_note_revisions_lookup ON note_revisions(note_id, saved_at DESC)');
      createIndexIfMissing(db, 'CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_journal_date ON notes(journal_date) WHERE journal_date IS NOT NULL');
      createIndexIfMissing(db, 'CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_one_dashboard_pin ON notes(is_dashboard_pinned) WHERE is_dashboard_pinned = 1');
      createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_tasks_parent ON tasks(parent_task_id)');
      createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_tasks_recurrence_group ON tasks(recurrence_group_id)');
      createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_tasks_completed_at ON tasks(completed_at)');
      createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_finance_transactions_batch ON finance_transactions(import_batch_id) WHERE import_batch_id IS NOT NULL');
      createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_finance_budgets_month ON finance_budgets(month)');
      createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_finance_recurring_due ON finance_recurring(next_due_date) WHERE active = 1');
      createIndexIfMissing(db, 'CREATE INDEX IF NOT EXISTS idx_scheduler_runs_started ON scheduler_runs(started_at DESC)');
    },
  },
  {
    id: 9,
    name: 'notes_fts',
    up(db) {
      if (!tableExists(db, 'notes')) return;

      try {
        db.exec(`
          CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
            title,
            content_text,
            content='notes',
            content_rowid='id',
            tokenize='unicode61 remove_diacritics 2'
          )
        `);
      } catch (error) {
        const wrapped = new Error(
          `SQLite FTS5 is required for notes search: ${error?.message || error}`,
        );
        wrapped.cause = error;
        throw wrapped;
      }

      if (!triggerExists(db, 'notes_ai')) {
        db.exec(`
          CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN
            INSERT INTO notes_fts(rowid, title, content_text) VALUES (new.id, new.title, new.content_text);
          END
        `);
      }

      if (!triggerExists(db, 'notes_ad')) {
        db.exec(`
          CREATE TRIGGER notes_ad AFTER DELETE ON notes BEGIN
            INSERT INTO notes_fts(notes_fts, rowid, title, content_text) VALUES('delete', old.id, old.title, old.content_text);
          END
        `);
      }

      if (!triggerExists(db, 'notes_au')) {
        db.exec(`
          CREATE TRIGGER notes_au AFTER UPDATE ON notes BEGIN
            INSERT INTO notes_fts(notes_fts, rowid, title, content_text) VALUES('delete', old.id, old.title, old.content_text);
            INSERT INTO notes_fts(rowid, title, content_text) VALUES (new.id, new.title, new.content_text);
          END
        `);
      }

      db.exec("INSERT INTO notes_fts(notes_fts) VALUES('rebuild')");
    },
  },
  {
    id: 10,
    name: 'admin_credentials_setting',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT DEFAULT (datetime('now'))
        )
      `);
    },
  },
  {
    id: 11,
    name: 'ai_calls',
    up(db) {
      createAiCallsSchema(db);
    },
  },
  {
    id: 12,
    name: 'ai_conversations',
    up(db) {
      createAiConversationSchema(db);
    },
  },
  {
    id: 13,
    name: 'notes_vectors',
    up(db) {
      createNotesVectorSchema(db);
    },
  },
  {
    id: 14,
    name: 'meal_plans_soft_delete',
    up(db) {
      addColumnIfMissing(db, 'meal_plans', 'deleted_at TEXT');
    },
  },
  {
    id: 15,
    name: 'drop_telegram_query_context',
    up(db) {
      dropLegacyTelegramQueryContext(db);
    },
  },
  {
    id: 16,
    name: 'module_enabled_settings',
    up(db) {
      seedModuleEnabledSettings(db);
    },
  },
  {
    id: 17,
    name: 'add_ai_messages_ingestion_id',
    up(db) {
      if (!tableExists(db, 'ai_messages')) return;
      if (columnNames(db, 'ai_messages').includes('ingestion_id')) return;
      db.exec('ALTER TABLE ai_messages ADD COLUMN ingestion_id INTEGER REFERENCES message_ingestions(id)');
    },
  },
];

function getUserVersion(db) {
  return Number(db.pragma('user_version', { simple: true })) || 0;
}

function setUserVersion(db, version) {
  db.pragma(`user_version = ${Number(version)}`);
}

function runMigrations(db, migrations = MIGRATIONS) {
  const currentVersion = getUserVersion(db);
  const latestTargetVersion = migrations.reduce((max, m) => (m.id > max ? m.id : max), 0);

  for (const migration of migrations) {
    if (currentVersion >= migration.id) continue;

    const applyMigration = db.transaction(() => {
      migration.up(db);
      setUserVersion(db, migration.id);
    });

    try {
      applyMigration();
    } catch (error) {
      const wrapped = new Error(
        `Migration ${migration.id} (${migration.name}) failed: ${error?.message || error}`,
      );
      wrapped.cause = error;
      throw wrapped;
    }
  }

  // If the DB was created from schema.sql directly and already matches the
  // latest schema, bump user_version so future migrations only handle deltas.
  if (getUserVersion(db) < latestTargetVersion) {
    setUserVersion(db, latestTargetVersion);
  }
}

module.exports = {
  MIGRATIONS,
  getUserVersion,
  runMigrations,
  setUserVersion,
};
