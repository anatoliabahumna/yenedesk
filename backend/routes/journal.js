const express = require('express');
const db = require('../database');
const { sanitizeNoteHtml } = require('../lib/sanitize');
const { htmlToText } = require('../lib/html-to-text');
const { getSavedSetting } = require('../lib/settings-store');

const router = express.Router();

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function selectNote(id) {
  const row = db.prepare(`
    SELECT n.*, GROUP_CONCAT(nt.tag) AS tags
    FROM notes n
    LEFT JOIN note_tags nt ON nt.note_id = n.id
    WHERE n.id = ? AND n.deleted_at IS NULL
    GROUP BY n.id
  `).get(id);
  if (!row) return null;
  return {
    ...row,
    tags: row.tags ? row.tags.split(',').filter(Boolean) : [],
  };
}

function sanitizePersistedJournalContent(note) {
  if (!note) return note;
  const sanitizedContent = sanitizeNoteHtml(note.content || '');
  const sanitizedText = htmlToText(sanitizedContent);
  if (sanitizedContent !== note.content || sanitizedText !== note.content_text) {
    db.prepare('UPDATE notes SET content = ?, content_text = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(sanitizedContent, sanitizedText, note.id);
    return { ...note, content: sanitizedContent, content_text: sanitizedText };
  }
  return note;
}

router.post('/today', (_req, res) => {
  const date = todayString();
  const prompt = getSavedSetting('journal.prompt') || 'What happened today? What did you learn?';
  const content = sanitizeNoteHtml(`<p>${prompt}</p>`);

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO notes (title, content, content_text, kind, journal_date, created_at, updated_at)
      VALUES (?, ?, ?, 'journal', ?, datetime('now'), datetime('now'))
      ON CONFLICT(journal_date) WHERE journal_date IS NOT NULL DO UPDATE SET
        deleted_at = NULL,
        updated_at = datetime('now')
    `).run(`Journal · ${date}`, content, htmlToText(content), date);

    return db.prepare('SELECT id FROM notes WHERE journal_date = ? AND deleted_at IS NULL').get(date);
  });

  const row = tx();
  return res.json(sanitizePersistedJournalContent(selectNote(row.id)));
});

module.exports = router;
