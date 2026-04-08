const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

// Schema-on-import: the database schema is applied at startup from schema.sql,
// with lightweight runtime migrations for column additions. This is intentional
// for a single-user personal app — no separate migration runner needed.
function initializeDatabase(db) {
  // Enable pragmas
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');

  try {
    const notesTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'notes'")
      .get();

    if (notesTable) {
      const noteColumns = db.prepare("PRAGMA table_info('notes')").all();
      const hasKind = noteColumns.some((column) => column.name === 'kind');

      if (!hasKind) {
        db.exec("ALTER TABLE notes ADD COLUMN kind TEXT CHECK(kind IN ('note', 'journal')) DEFAULT 'note'");
        db.exec("UPDATE notes SET kind = 'note' WHERE kind IS NULL OR kind = ''");
      }
    }
  } catch (error) {
    if (!String(error?.message || error).includes('duplicate column name: kind')) {
      console.warn('Pre-schema migration for notes.kind failed:', error?.message || error);
    }
  }

  // Load and execute schema
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf-8');
  db.exec(schema);

  // Lightweight migration for fitness_workouts columns
  try {
    const fitCols = db.prepare("PRAGMA table_info('fitness_workouts')").all();
    const fitColNames = fitCols.map((c) => c.name);

    if (!fitColNames.includes('type')) {
      db.exec("ALTER TABLE fitness_workouts ADD COLUMN type TEXT");
    }
    if (!fitColNames.includes('duration_minutes')) {
      db.exec("ALTER TABLE fitness_workouts ADD COLUMN duration_minutes INTEGER DEFAULT 0");
    }
    if (!fitColNames.includes('calories_burned')) {
      db.exec("ALTER TABLE fitness_workouts ADD COLUMN calories_burned INTEGER DEFAULT 0");
    }
    if (!fitColNames.includes('steps')) {
      db.exec("ALTER TABLE fitness_workouts ADD COLUMN steps INTEGER DEFAULT 0");
    }
  } catch (e) {
    console.warn('Migration check for fitness_workouts failed:', e?.message || e);
  }
}

function createDatabase(dbFile = process.env.DATABASE_PATH || path.join(__dirname, 'database.db')) {
  const db = new Database(dbFile);
  initializeDatabase(db);
  return db;
}

const db = createDatabase();

console.log('Database initialized with pragmas and schema loaded');

module.exports = db;
module.exports.createDatabase = createDatabase;
module.exports.initializeDatabase = initializeDatabase;
