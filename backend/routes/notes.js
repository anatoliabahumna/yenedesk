const express = require('express');
const router = express.Router();
const db = require('../database');
const { validate } = require('../validators/middleware');
const { createNoteSchema, updateNoteSchema, deleteNoteSchema, getNotesSchema } = require('../validators/notes');

// GET all notes
router.get('/', validate(getNotesSchema), (req, res) => {
  const kind = req.query.kind || null;
  const notes = kind
    ? db.prepare('SELECT * FROM notes WHERE kind = ? ORDER BY is_pinned DESC, updated_at DESC').all(kind)
    : db.prepare('SELECT * FROM notes ORDER BY is_pinned DESC, updated_at DESC').all();

  res.json(notes);
});

// POST create note
router.post('/', validate(createNoteSchema), (req, res) => {
  const { title, content, kind, is_pinned } = req.body;
  const stmt = db.prepare('INSERT INTO notes (title, content, kind, is_pinned) VALUES (?, ?, ?, ?)');
  const result = stmt.run(title, content || '', kind || 'note', is_pinned ?? 0);
  const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(note);
});

// PATCH update note
router.patch('/:id', validate(updateNoteSchema), (req, res) => {
  const { id } = req.params;
  const { title, content, kind, is_pinned } = req.body;
  const stmt = db.prepare(
    "UPDATE notes SET title = COALESCE(?, title), content = COALESCE(?, content), kind = COALESCE(?, kind), is_pinned = COALESCE(?, is_pinned), updated_at = datetime('now') WHERE id = ?"
  );
  const result = stmt.run(title ?? null, content ?? null, kind ?? null, is_pinned ?? null, id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Note not found' });
  }

  const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(id);
  return res.json(note);
});

// DELETE note
router.delete('/:id', validate(deleteNoteSchema), (req, res) => {
  const { id } = req.params;
  const stmt = db.prepare('DELETE FROM notes WHERE id = ?');
  const result = stmt.run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Note not found' });
  }

  return res.status(204).send();
});

module.exports = router;
