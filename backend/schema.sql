-- Notes table
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  content TEXT,
  kind TEXT CHECK(kind IN ('note', 'journal')) DEFAULT 'note',
  is_pinned INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- App settings table for persisted local configuration
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Tasks table (New: for Reminders and Today's Focus)
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content TEXT NOT NULL,
  is_completed INTEGER DEFAULT 0,
  due_date TEXT, -- ISO date string
  type TEXT CHECK(type IN ('reminder', 'focus', 'general')) DEFAULT 'general',
  created_at TEXT DEFAULT (datetime('now'))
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
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (category_id) REFERENCES finance_categories(id) ON DELETE RESTRICT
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
  created_at TEXT DEFAULT (datetime('now'))
);

-- Meal plans table
CREATE TABLE IF NOT EXISTS meal_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  type TEXT CHECK(type IN ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id INTEGER,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (recipe_id) REFERENCES meal_recipes(id) ON DELETE SET NULL
);

-- PC builds table
CREATE TABLE IF NOT EXISTS pc_builds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  note TEXT,
  status TEXT DEFAULT 'planning',
  created_at TEXT DEFAULT (datetime('now'))
);

-- PC build parts planning table
CREATE TABLE IF NOT EXISTS pc_parts_plan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  build_id INTEGER,
  category TEXT NOT NULL,
  part_name TEXT NOT NULL,
  store TEXT,
  price REAL CHECK(price >= 0),
  url TEXT,
  purchased INTEGER DEFAULT 0,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (build_id) REFERENCES pc_builds(id) ON DELETE SET NULL
);

-- PC shopping and returns log
CREATE TABLE IF NOT EXISTS pc_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  build_id INTEGER,
  item TEXT NOT NULL,
  date TEXT NOT NULL,
  store TEXT NOT NULL,
  price REAL CHECK(price >= 0),
  status TEXT NOT NULL CHECK(status IN ('ordered','shipped','delivered','returned','cancelled')),
  courier TEXT,
  tracking_number TEXT,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (build_id) REFERENCES pc_builds(id) ON DELETE SET NULL
);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_notes_updated_at ON notes(updated_at);
CREATE INDEX IF NOT EXISTS idx_notes_kind ON notes(kind);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_message_ingestions_status ON message_ingestions(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_message_ingestions_provider_message
  ON message_ingestions(provider, provider_chat_id, provider_message_id);
CREATE INDEX IF NOT EXISTS idx_finance_transactions_category_id ON finance_transactions(category_id);
CREATE INDEX IF NOT EXISTS idx_finance_transactions_date ON finance_transactions(date);
CREATE INDEX IF NOT EXISTS idx_fitness_workouts_date ON fitness_workouts(date);
CREATE INDEX IF NOT EXISTS idx_meal_plans_date ON meal_plans(date);
CREATE INDEX IF NOT EXISTS idx_pc_parts_plan_build_id ON pc_parts_plan(build_id);
CREATE INDEX IF NOT EXISTS idx_pc_orders_build_id ON pc_orders(build_id);
