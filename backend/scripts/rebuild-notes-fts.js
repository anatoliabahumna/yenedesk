'use strict';

const db = require('../database');
const { rebuildNotesFts } = require('../lib/notes-search');
const { logger } = require('../lib/logger');

try {
  const rebuilt = rebuildNotesFts(db);
  if (!rebuilt) {
    process.stderr.write('notes_fts table does not exist; nothing was rebuilt.\n');
    process.exitCode = 1;
  } else {
    logger.info('notes FTS index rebuilt');
    process.stdout.write('Notes FTS index rebuilt.\n');
  }
} catch (error) {
  logger.error({ err: error }, 'notes FTS rebuild failed');
  process.stderr.write(`Notes FTS rebuild failed: ${error.message}\n`);
  process.exitCode = 1;
} finally {
  db.close();
}
