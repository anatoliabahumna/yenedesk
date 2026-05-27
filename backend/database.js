const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const { runMigrations } = require('./lib/migrations');
const { logger } = require('./lib/logger');
const { usePostgresDataBackend } = require('./lib/data-mode');

let semanticEnabled = false;

if (usePostgresDataBackend()) {
  const message = 'SQLite database is disabled because DATA_BACKEND=postgres is active.';
  const disabled = () => {
    throw new Error(message);
  };

  const db = {
    isPostgresDataBackend: true,
    isSemanticEnabled: () => false,
    prepare: disabled,
    exec: disabled,
    pragma: disabled,
    transaction: disabled,
    close: () => {},
  };

  globalThis.isSemanticEnabled = db.isSemanticEnabled;
  logger.info('sqlite database initialization skipped for Postgres data backend');
  module.exports = db;
  module.exports.createDatabase = disabled;
  module.exports.initializeDatabase = disabled;
  module.exports.isSemanticEnabled = db.isSemanticEnabled;
  return;
}

// Startup sequence:
//   1. Enable pragmas
//   2. Apply schema.sql (idempotent: CREATE TABLE IF NOT EXISTS + indexes).
//   3. Run versioned migrations keyed off PRAGMA user_version (see lib/migrations.js).
//
// Fresh installs pick up the complete schema from schema.sql and the migration
// runner only bumps user_version. Existing databases fall through to each
// migration's idempotent ALTER TABLE step.
function loadSemanticExtension(db) {
  try {
    db.loadExtension(require('sqlite-vec').getLoadablePath());
    semanticEnabled = true;
  } catch (error) {
    semanticEnabled = false;
    logger.warn({ err: error }, 'sqlite-vec extension unavailable; semantic search disabled');
  }
}

function initializeDatabase(db) {
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');

  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf-8');
  db.exec(schema);

  runMigrations(db);
}

function createDatabase(dbFile = process.env.DATABASE_PATH || path.join(__dirname, 'database.db')) {
  const db = new Database(dbFile);
  loadSemanticExtension(db);
  initializeDatabase(db);
  return db;
}

function isSemanticEnabled() {
  return semanticEnabled;
}

// Expose the boot status to one-line operational smoke checks.
globalThis.isSemanticEnabled = isSemanticEnabled;

const db = createDatabase();

logger.info('database initialized with pragmas and schema loaded');

module.exports = db;
module.exports.createDatabase = createDatabase;
module.exports.initializeDatabase = initializeDatabase;
module.exports.isSemanticEnabled = isSemanticEnabled;
