const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const { runMigrations } = require('./lib/migrations');
const { logger } = require('./lib/logger');

// Startup sequence:
//   1. Enable pragmas
//   2. Apply schema.sql (idempotent: CREATE TABLE IF NOT EXISTS + indexes).
//   3. Run versioned migrations keyed off PRAGMA user_version (see lib/migrations.js).
//
// Fresh installs pick up the complete schema from schema.sql and the migration
// runner only bumps user_version. Existing databases fall through to each
// migration's idempotent ALTER TABLE step.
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
  initializeDatabase(db);
  return db;
}

const db = createDatabase();

logger.info('database initialized with pragmas and schema loaded');

module.exports = db;
module.exports.createDatabase = createDatabase;
module.exports.initializeDatabase = initializeDatabase;
