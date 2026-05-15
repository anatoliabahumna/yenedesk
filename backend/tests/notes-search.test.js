const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { buildFtsQuery, createNotesSearch, htmlToText, rebuildNotesFts, searchNotes } = require('../lib/notes-search');

describe('htmlToText', () => {
  it('strips tags, decodes entities, and preserves useful breaks', () => {
    assert.equal(
      htmlToText('<p>Hello&nbsp;<strong>world</strong> &amp; friends</p><ul><li>One</li><li>Two</li></ul>'),
      'Hello world & friends\nOne\nTwo',
    );
    assert.equal(htmlToText('<p>Broken <b>markup &quot;ok&quot;'), 'Broken markup "ok"');
    assert.equal(htmlToText('<script>alert(1)</script><p>Visible</p>'), 'Visible');
  });
});

describe('notes search helpers', () => {
  let db;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        content TEXT,
        content_text TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE VIRTUAL TABLE notes_fts USING fts5(
        title,
        content_text,
        content='notes',
        content_rowid='id',
        tokenize='unicode61 remove_diacritics 2'
      );

      CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN
        INSERT INTO notes_fts(rowid, title, content_text) VALUES (new.id, new.title, new.content_text);
      END;
      CREATE TRIGGER notes_ad AFTER DELETE ON notes BEGIN
        INSERT INTO notes_fts(notes_fts, rowid, title, content_text) VALUES('delete', old.id, old.title, old.content_text);
      END;
      CREATE TRIGGER notes_au AFTER UPDATE ON notes BEGIN
        INSERT INTO notes_fts(notes_fts, rowid, title, content_text) VALUES('delete', old.id, old.title, old.content_text);
        INSERT INTO notes_fts(rowid, title, content_text) VALUES (new.id, new.title, new.content_text);
      END;
    `);

    const insert = db.prepare(
      'INSERT INTO notes (title, content, content_text, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?)',
    );
    insert.run('Fresh title alpha', '<p>quick note</p>', 'quick note', '2025-01-30T00:00:00.000Z', null);
    insert.run(
      'Old title alpha alpha alpha alpha',
      '<p>alpha old</p>',
      'alpha old',
      '2024-10-01T00:00:00.000Z',
      null,
    );
    insert.run('Content match', '<p>alpha content with entity &amp; tag</p>', 'alpha content with entity and tag', '2025-01-29T00:00:00.000Z', null);
    insert.run('Deleted alpha', '<p>alpha deleted</p>', 'alpha deleted', '2025-01-31T00:00:00.000Z', '2025-02-01T00:00:00.000Z');
  });

  afterEach(() => {
    db.close();
  });

  it('builds safe prefix FTS queries from user text', () => {
    assert.equal(buildFtsQuery(' Alpha, beta! '), '"alpha"* AND "beta"*');
    assert.equal(buildFtsQuery('?!'), '');
  });

  it('returns ranked search results with snippets and filters deleted notes by default', () => {
    const results = searchNotes(db, 'alpha', {
      reference: new Date('2025-02-01T00:00:00.000Z'),
      limit: 10,
    });

    assert.deepEqual(
      results.map((result) => result.title),
      ['Fresh title alpha', 'Content match', 'Old title alpha alpha alpha alpha'],
    );
    assert.match(results.find((result) => result.title === 'Content match').snippet, /<mark>alpha<\/mark>/);
    assert.equal(results.some((result) => result.title === 'Deleted alpha'), false);
    assert.equal(results[0].rank > results[2].rank, true);
  });

  it('can include deleted notes and apply offsets', () => {
    const results = searchNotes(db, 'alpha', {
      includeDeleted: true,
      reference: new Date('2025-02-01T00:00:00.000Z'),
      limit: 10,
    });

    assert.equal(results.some((result) => result.title === 'Deleted alpha'), true);
    assert.deepEqual(
      searchNotes(db, 'alpha', {
        reference: new Date('2025-02-01T00:00:00.000Z'),
        limit: 1,
        offset: 1,
      }).map((result) => result.title),
      ['Content match'],
    );
  });

  it('observes insert, update, delete trigger propagation and rebuilds the FTS index', () => {
    const insert = db.prepare(
      'INSERT INTO notes (title, content, content_text, updated_at) VALUES (?, ?, ?, ?)',
    );
    const inserted = insert.run('Project', '<p>cobalt</p>', 'cobalt', '2025-02-01T00:00:00.000Z');
    assert.equal(searchNotes(db, 'cobalt').map((row) => row.id)[0], inserted.lastInsertRowid);

    db.prepare('UPDATE notes SET content_text = ? WHERE id = ?').run('amber', inserted.lastInsertRowid);
    assert.equal(searchNotes(db, 'cobalt').length, 0);
    assert.equal(searchNotes(db, 'amber').map((row) => row.id)[0], inserted.lastInsertRowid);

    db.prepare('DELETE FROM notes WHERE id = ?').run(inserted.lastInsertRowid);
    assert.equal(searchNotes(db, 'amber').length, 0);

    assert.equal(rebuildNotesFts(db), true);
    assert.equal(createNotesSearch(db).search('alpha').length > 0, true);
  });

  it('returns an empty list when FTS tables are not present', () => {
    const emptyDb = new Database(':memory:');
    emptyDb.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT)');
    assert.deepEqual(searchNotes(emptyDb, 'alpha'), []);
    emptyDb.close();
  });
});
