'use strict';

const { htmlToText } = require('./html-to-text');

function buildFtsQuery(query) {
  if (query == null) return '';
  const terms = String(query)
    .normalize('NFKD')
    .toLowerCase()
    .match(/[\p{L}\p{N}_]+/gu);
  if (!terms) return '';
  return terms.map((term) => `"${term.replace(/"/g, '""')}"*`).join(' AND ');
}

function tableExists(db, name) {
  return Boolean(
    db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name = ?").get(name),
  );
}

function columnNames(db, table) {
  return new Set(db.prepare(`PRAGMA table_info('${table}')`).all().map((column) => column.name));
}

function searchNotes(db, query, options = {}) {
  const ftsQuery = buildFtsQuery(query);
  if (!ftsQuery) return [];
  if (!tableExists(db, 'notes') || !tableExists(db, 'notes_fts')) return [];

  const noteColumns = columnNames(db, 'notes');
  const includeDeleted = options.includeDeleted === true;
  const limit = Math.max(1, Math.min(Number(options.limit) || 20, 100));
  const offset = Math.max(0, Number(options.offset) || 0);
  const reference = options.reference instanceof Date ? options.reference : new Date();
  const fetchLimit = Math.min(500, Math.max(50, (limit + offset) * 5));
  const deletedFilter = !includeDeleted && noteColumns.has('deleted_at') ? 'AND n.deleted_at IS NULL' : '';
  const contentColumn = columnNames(db, 'notes_fts').has('content_text') ? 1 : 0;

  const rows = db
    .prepare(
      `
        SELECT
          n.id,
          n.title,
          snippet(notes_fts, ${contentColumn}, '<mark>', '</mark>', '...', 32) AS snippet,
          n.updated_at,
          bm25(notes_fts, 2.0, 1.0) AS bm25_rank
        FROM notes_fts
        JOIN notes n ON n.id = notes_fts.rowid
        WHERE notes_fts MATCH ? ${deletedFilter}
        LIMIT ?
      `,
    )
    .all(ftsQuery, fetchLimit);

  return rows
    .map((row) => {
      const updatedAt = row.updated_at ? new Date(row.updated_at) : reference;
      const ageDays = Number.isNaN(updatedAt.getTime())
        ? 0
        : Math.max(0, (reference.getTime() - updatedAt.getTime()) / 86400000);
      const relevance = -Number(row.bm25_rank || 0);
      return {
        id: row.id,
        title: row.title,
        snippet: row.snippet || '',
        rank: relevance * Math.exp(-ageDays / 30),
        updated_at: row.updated_at,
      };
    })
    .sort((a, b) => b.rank - a.rank || String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
    .slice(offset, offset + limit);
}

function rebuildNotesFts(db) {
  if (!tableExists(db, 'notes_fts')) return false;
  db.prepare("INSERT INTO notes_fts(notes_fts) VALUES('rebuild')").run();
  return true;
}

function createNotesSearch(db) {
  return {
    rebuild: () => rebuildNotesFts(db),
    search: (query, options) => searchNotes(db, query, options),
  };
}

module.exports = {
  buildFtsQuery,
  createNotesSearch,
  htmlToText,
  rebuildNotesFts,
  searchNotes,
};
