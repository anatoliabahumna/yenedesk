const express = require('express');
const router = express.Router();
const db = require('../database');
const { validate } = require('../validators/middleware');
const {
  createNoteSchema,
  deleteNoteSchema,
  getNotesSchema,
  noteIdParamsSchema,
  renameTagSchema,
  restoreRevisionSchema,
  searchNotesSchema,
  tagParamsSchema,
  updateNoteSchema,
} = require('../validators/notes');
const { sanitizeNoteHtml } = require('../lib/sanitize');
const { htmlToText } = require('../lib/html-to-text');
const { searchNotes } = require('../lib/notes-search');
const { getSavedSetting } = require('../lib/settings-store');
const { createHttpError } = require('../lib/http-errors');
const { scheduleEmbedNote } = require('../lib/ai/embed');

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeTag(tag) {
  return String(tag || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 50);
}

function normalizeTags(tags = []) {
  const normalized = [];
  for (const rawTag of tags) {
    const tag = normalizeTag(rawTag);
    if (!tag) {
      throw createHttpError(400, 'Use tag names with letters, numbers, hyphens, or underscores');
    }
    normalized.push(tag);
  }
  return [...new Set(normalized)];
}

function rowToNote(row) {
  if (!row) return null;
  return {
    ...row,
    is_pinned: row.is_pinned ? 1 : 0,
    is_dashboard_pinned: row.is_dashboard_pinned ? 1 : 0,
    tags: row.tags ? row.tags.split(',').filter(Boolean) : [],
  };
}

function selectNote(id) {
  const row = db.prepare(`
    SELECT n.*, GROUP_CONCAT(nt.tag) AS tags
    FROM notes n
    LEFT JOIN note_tags nt ON nt.note_id = n.id
    WHERE n.id = ? AND n.deleted_at IS NULL
    GROUP BY n.id
  `).get(id);
  return rowToNote(row);
}

function replaceTags(noteId, tags) {
  const normalized = normalizeTags(tags);
  const deleteTags = db.prepare('DELETE FROM note_tags WHERE note_id = ?');
  const insertTag = db.prepare('INSERT OR IGNORE INTO note_tags (note_id, tag) VALUES (?, ?)');
  deleteTags.run(noteId);
  for (const tag of normalized) {
    insertTag.run(noteId, tag);
  }
  return normalized;
}

function shouldSnapshot(noteId, nextContent) {
  const last = db.prepare(`
    SELECT content_html, saved_at
    FROM note_revisions
    WHERE note_id = ?
    ORDER BY saved_at DESC, id DESC
    LIMIT 1
  `).get(noteId);

  if (!last) return true;

  const savedAt = new Date(last.saved_at).getTime();
  if (!Number.isNaN(savedAt) && Date.now() - savedAt > 5 * 60 * 1000) return true;

  return Math.abs(String(nextContent || '').length - String(last.content_html || '').length) > 1000;
}

function snapshotNote(note) {
  db.prepare(`
    INSERT INTO note_revisions (note_id, title, content_html, saved_at)
    VALUES (?, ?, ?, ?)
  `).run(note.id, note.title, note.content || '', new Date().toISOString());

  db.prepare(`
    DELETE FROM note_revisions
    WHERE note_id = ?
      AND id NOT IN (
        SELECT id FROM note_revisions
        WHERE note_id = ?
        ORDER BY saved_at DESC, id DESC
        LIMIT 20
      )
  `).run(note.id, note.id);
}

function markdownForNote(note) {
  const tags = (note.tags || []).length ? `\n\nTags: ${(note.tags || []).map((tag) => `#${tag}`).join(' ')}\n` : '';
  const body = htmlToText(note.content || '').replace(/\n{3,}/g, '\n\n');
  return `# ${note.title}\n\n${body}${tags}\n`;
}

function scheduleNoteEmbedding(note) {
  if (note) scheduleEmbedNote(note.id, note.content_text || '');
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

router.get('/search', validate(searchNotesSchema), (req, res) => {
  const { q, limit = 20, offset = 0 } = req.query;
  res.json({ results: searchNotes(db, q, { limit, offset }) });
});

router.get('/tags', (_req, res) => {
  const tags = db.prepare(`
    SELECT nt.tag, COUNT(*) AS count
    FROM note_tags nt
    JOIN notes n ON n.id = nt.note_id
    WHERE n.deleted_at IS NULL
    GROUP BY nt.tag
    ORDER BY count DESC, nt.tag ASC
  `).all();
  res.json(tags.map((tag) => ({ ...tag, count: Number(tag.count) })));
});

router.patch('/tags/:tag', validate(renameTagSchema), (req, res) => {
  const from = normalizeTag(req.params.tag);
  const to = normalizeTag(req.body.to);
  if (!from || !to) return res.status(400).json({ error: 'Use a valid tag name' });

  const tx = db.transaction(() => {
    db.prepare('UPDATE OR IGNORE note_tags SET tag = ? WHERE tag = ?').run(to, from);
    db.prepare('DELETE FROM note_tags WHERE tag = ?').run(from);
  });
  tx();
  res.json({ from, to });
});

router.delete('/tags/:tag', validate(tagParamsSchema), (req, res) => {
  const tag = normalizeTag(req.params.tag);
  db.prepare('DELETE FROM note_tags WHERE tag = ?').run(tag);
  res.status(204).send();
});

router.post('/journal/today', (_req, res) => {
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
  const note = sanitizePersistedJournalContent(selectNote(row.id));
  scheduleNoteEmbedding(note);
  return res.json(note);
});

router.get('/export', (_req, res) => {
  const notes = db.prepare(`
    SELECT n.*, GROUP_CONCAT(nt.tag) AS tags
    FROM notes n
    LEFT JOIN note_tags nt ON nt.note_id = n.id
    WHERE n.deleted_at IS NULL
    GROUP BY n.id
    ORDER BY n.updated_at DESC
  `).all().map(rowToNote);

  res.set('Content-Type', 'text/markdown; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="yenedesk-notes.md"');
  res.send(notes.map(markdownForNote).join('\n---\n\n'));
});

router.get('/', validate(getNotesSchema), (req, res) => {
  const clauses = ['n.deleted_at IS NULL'];
  const params = [];

  if (req.query.kind) {
    clauses.push('n.kind = ?');
    params.push(req.query.kind);
  }

  if (req.query.tag) {
    clauses.push('EXISTS (SELECT 1 FROM note_tags f WHERE f.note_id = n.id AND f.tag = ?)');
    params.push(normalizeTag(req.query.tag));
  }

  if (req.query.pinned === 'list') {
    clauses.push('n.is_pinned = 1');
  } else if (req.query.pinned === 'dashboard') {
    clauses.push('n.is_dashboard_pinned = 1');
  }

  const notes = db.prepare(`
    SELECT n.*, GROUP_CONCAT(nt.tag) AS tags
    FROM notes n
    LEFT JOIN note_tags nt ON nt.note_id = n.id
    WHERE ${clauses.join(' AND ')}
    GROUP BY n.id
    ORDER BY n.is_pinned DESC, n.updated_at DESC
  `).all(...params).map(rowToNote);

  res.json(notes);
});

router.get('/:id/export', validate(noteIdParamsSchema), (req, res) => {
  const note = selectNote(req.params.id);
  if (!note) return res.status(404).json({ error: 'Note not found' });
  res.set('Content-Type', 'text/markdown; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${note.title.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 80) || 'note'}.md"`);
  return res.send(markdownForNote(note));
});

router.get('/:id/revisions', validate(noteIdParamsSchema), (req, res) => {
  if (!selectNote(req.params.id)) return res.status(404).json({ error: 'Note not found' });
  const revisions = db.prepare(`
    SELECT id, note_id, title, content_html, saved_at
    FROM note_revisions
    WHERE note_id = ?
    ORDER BY saved_at DESC, id DESC
    LIMIT 20
  `).all(req.params.id);
  return res.json(revisions);
});

router.post('/:id/revisions/:revisionId/restore', validate(restoreRevisionSchema), (req, res) => {
  const tx = db.transaction(() => {
    const current = selectNote(req.params.id);
    if (!current) return { status: 404 };
    const revision = db.prepare(`
      SELECT * FROM note_revisions
      WHERE id = ? AND note_id = ?
    `).get(req.params.revisionId, req.params.id);
    if (!revision) return { status: 404 };

    snapshotNote(current);
    const safeContent = sanitizeNoteHtml(revision.content_html || '');
    db.prepare(`
      UPDATE notes
      SET title = ?,
          content = ?,
          content_text = ?,
          updated_at = datetime('now')
      WHERE id = ? AND deleted_at IS NULL
    `).run(revision.title || current.title, safeContent, htmlToText(safeContent), req.params.id);

    return { status: 200, note: selectNote(req.params.id) };
  });

  const result = tx();
  if (result.status === 404) return res.status(404).json({ error: 'Revision not found' });
  scheduleNoteEmbedding(result.note);
  return res.json(result.note);
});

router.get('/:id', validate(noteIdParamsSchema), (req, res) => {
  const note = selectNote(req.params.id);
  if (!note) return res.status(404).json({ error: 'Note not found' });
  return res.json(note);
});

router.post('/', validate(createNoteSchema), (req, res) => {
  const { title, content, kind, is_pinned, is_dashboard_pinned, journal_date, tags } = req.body;
  const safeContent = sanitizeNoteHtml(content || '');

  const tx = db.transaction(() => {
    if (is_dashboard_pinned) {
      db.prepare('UPDATE notes SET is_dashboard_pinned = 0 WHERE is_dashboard_pinned = 1').run();
    }

    const result = db.prepare(`
      INSERT INTO notes (
        title,
        content,
        content_text,
        kind,
        is_pinned,
        is_dashboard_pinned,
        journal_date,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(
      title,
      safeContent,
      htmlToText(safeContent),
      kind || 'note',
      is_pinned ?? 0,
      is_dashboard_pinned ?? 0,
      journal_date || null,
    );

    replaceTags(result.lastInsertRowid, tags || []);
    return result.lastInsertRowid;
  });

  const id = tx();
  const note = selectNote(id);
  scheduleNoteEmbedding(note);
  return res.status(201).json(note);
});

router.patch('/:id', validate(updateNoteSchema), (req, res) => {
  const tx = db.transaction(() => {
    const current = selectNote(req.params.id);
    if (!current) return { status: 404 };

    const fields = [];
    const values = [];

    if (req.body.title !== undefined) {
      fields.push('title = ?');
      values.push(req.body.title);
    }

    if (req.body.content !== undefined) {
      const safeContent = req.body.content === null ? null : sanitizeNoteHtml(req.body.content);
      if (safeContent !== current.content && shouldSnapshot(current.id, safeContent)) {
        snapshotNote(current);
      }
      fields.push('content = ?', 'content_text = ?');
      values.push(safeContent, safeContent === null ? '' : htmlToText(safeContent));
    }

    if (req.body.kind !== undefined) {
      fields.push('kind = ?');
      values.push(req.body.kind);
    }

    if (req.body.is_pinned !== undefined) {
      fields.push('is_pinned = ?');
      values.push(req.body.is_pinned);
    }

    if (req.body.is_dashboard_pinned !== undefined) {
      if (req.body.is_dashboard_pinned) {
        db.prepare('UPDATE notes SET is_dashboard_pinned = 0 WHERE is_dashboard_pinned = 1 AND id <> ?').run(req.params.id);
      }
      fields.push('is_dashboard_pinned = ?');
      values.push(req.body.is_dashboard_pinned);
    }

    if (req.body.journal_date !== undefined) {
      fields.push('journal_date = ?');
      values.push(req.body.journal_date || null);
    }

    if (fields.length) {
      fields.push("updated_at = datetime('now')");
      db.prepare(`UPDATE notes SET ${fields.join(', ')} WHERE id = ? AND deleted_at IS NULL`).run(
        ...values,
        req.params.id,
      );
    }

    if (req.body.tags !== undefined) {
      replaceTags(req.params.id, req.body.tags);
    }

    return { status: 200, note: selectNote(req.params.id) };
  });

  const result = tx();
  if (result.status === 404) return res.status(404).json({ error: 'Note not found' });
  scheduleNoteEmbedding(result.note);
  return res.json(result.note);
});

router.delete('/:id', validate(deleteNoteSchema), (req, res) => {
  const result = db.prepare(
    "UPDATE notes SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL",
  ).run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Note not found' });
  return res.status(204).send();
});

module.exports = router;
