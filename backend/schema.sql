-- Notes table
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  content TEXT,
  content_text TEXT NOT NULL DEFAULT '',
  kind TEXT CHECK(kind IN ('note', 'journal')) DEFAULT 'note',
  is_pinned INTEGER DEFAULT 0,
  is_dashboard_pinned INTEGER DEFAULT 0,
  journal_date TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  deleted_at TEXT
);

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

-- App settings table for persisted local configuration
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Per-call AI observability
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
);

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
);

CREATE TABLE IF NOT EXISTS notes_vec_meta (
  note_id INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
  model TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  embedded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Tasks table (New: for Reminders and Today's Focus)
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content TEXT NOT NULL,
  is_completed INTEGER DEFAULT 0,
  completed_at TEXT,
  due_date TEXT, -- ISO 8601 date (YYYY-MM-DD) or datetime
  original_due_date TEXT,
  type TEXT CHECK(type IN ('reminder', 'focus', 'general')) DEFAULT 'general',
  sort_order INTEGER DEFAULT 0,
  recurrence_rule TEXT,
  recurrence_group_id TEXT,
  parent_task_id INTEGER REFERENCES tasks(id),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  deleted_at TEXT
);

-- Telegram recent-query context (persisted for follow-up questions)
CREATE TABLE IF NOT EXISTS telegram_recent_queries (
  chat_id TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  query_json TEXT NOT NULL,
  data_json TEXT NOT NULL,
  answer TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Message ingestions table for AI/bot preview and confirmation flows
CREATE TABLE IF NOT EXISTS message_ingestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  provider_chat_id TEXT NOT NULL,
  provider_message_id TEXT NOT NULL,
  raw_text TEXT NOT NULL,
  draft_actions_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'confirmed', 'cancelled', 'applied', 'failed', 'expired')),
  preview_message_id TEXT,
  error_message TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  expires_at TEXT,
  applied_at TEXT
);

-- Finance categories table
CREATE TABLE IF NOT EXISTS finance_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('income', 'expense')),
  created_at TEXT DEFAULT (datetime('now'))
);

-- Finance transactions table
CREATE TABLE IF NOT EXISTS finance_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL,
  amount REAL NOT NULL CHECK(amount > 0),
  date TEXT NOT NULL,
  note TEXT,
  import_batch_id INTEGER REFERENCES finance_import_batches(id),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  deleted_at TEXT,
  FOREIGN KEY (category_id) REFERENCES finance_categories(id) ON DELETE RESTRICT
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

CREATE TABLE IF NOT EXISTS finance_import_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_name TEXT NOT NULL,
  imported_at TEXT NOT NULL DEFAULT (datetime('now')),
  count INTEGER NOT NULL DEFAULT 0,
  source TEXT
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

-- Fitness workouts table (Updated: added stats)
CREATE TABLE IF NOT EXISTS fitness_workouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  type TEXT, -- e.g., 'Running', 'Gym'
  duration_minutes INTEGER DEFAULT 0,
  calories_burned INTEGER DEFAULT 0,
  steps INTEGER DEFAULT 0,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Meal recipes table
CREATE TABLE IF NOT EXISTS meal_recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  ingredients TEXT,
  steps TEXT,
  prep_minutes INTEGER,
  servings INTEGER,
  calories INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  deleted_at TEXT
);

-- Meal plans table
CREATE TABLE IF NOT EXISTS meal_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  type TEXT CHECK(type IN ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id INTEGER,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  deleted_at TEXT,
  FOREIGN KEY (recipe_id) REFERENCES meal_recipes(id) ON DELETE SET NULL
);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_notes_updated_at ON notes(updated_at);
CREATE INDEX IF NOT EXISTS idx_notes_kind ON notes(kind);
CREATE INDEX IF NOT EXISTS idx_note_tags_tag ON note_tags(tag);
CREATE INDEX IF NOT EXISTS idx_note_revisions_lookup ON note_revisions(note_id, saved_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_calls_created_at ON ai_calls(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_calls_request_id ON ai_calls(request_id);
CREATE INDEX IF NOT EXISTS idx_ai_calls_purpose ON ai_calls(call_purpose, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_conversations_lookup
  ON ai_conversations(surface, external_key);
CREATE INDEX IF NOT EXISTS idx_ai_messages_conv ON ai_messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_message_ingestions_status ON message_ingestions(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_message_ingestions_provider_message
  ON message_ingestions(provider, provider_chat_id, provider_message_id);
CREATE INDEX IF NOT EXISTS idx_finance_transactions_category_id ON finance_transactions(category_id);
CREATE INDEX IF NOT EXISTS idx_finance_transactions_date ON finance_transactions(date);
CREATE INDEX IF NOT EXISTS idx_finance_budgets_month ON finance_budgets(month);
CREATE INDEX IF NOT EXISTS idx_finance_recurring_due ON finance_recurring(next_due_date) WHERE active = 1;
CREATE INDEX IF NOT EXISTS idx_scheduler_runs_started ON scheduler_runs(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_fitness_workouts_date ON fitness_workouts(date);
CREATE INDEX IF NOT EXISTS idx_meal_plans_date ON meal_plans(date);
