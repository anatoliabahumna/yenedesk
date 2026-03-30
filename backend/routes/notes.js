const express = require('express');
const router = express.Router();
const db = require('../database');
const { validate } = require('../validators/middleware');
const { createNoteSchema, updateNoteSchema, deleteNoteSchema, noteKindSchema } = require('../validators/notes');

function normalizeKindFilter(value) {
  if (value === undefined) return null;

  const parsed = noteKindSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// GET all notes
router.get('/', (req, res) => {
  try {
    const kind = normalizeKindFilter(req.query.kind);
    const notes = kind
      ? db.prepare('SELECT * FROM notes WHERE kind = ? ORDER BY updated_at DESC').all(kind)
      : db.prepare('SELECT * FROM notes ORDER BY updated_at DESC').all();

    res.json(notes);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST create note
router.post('/', validate(createNoteSchema), (req, res) => {
  try {
    const { title, content, kind } = req.body;
    const stmt = db.prepare('INSERT INTO notes (title, content, kind) VALUES (?, ?, ?)');
    const result = stmt.run(title, content || '', kind || 'note');
    const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(note);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH update note
router.patch('/:id', validate(updateNoteSchema), (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, kind } = req.body;
    const stmt = db.prepare(
      "UPDATE notes SET title = COALESCE(?, title), content = COALESCE(?, content), kind = COALESCE(?, kind), updated_at = datetime('now') WHERE id = ?"
    );
    const result = stmt.run(title ?? null, content ?? null, kind ?? null, id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Note not found' });
    }
    const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(id);
    res.json(note);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE note
router.delete('/:id', validate(deleteNoteSchema), (req, res) => {
  try {
    const { id } = req.params;
    const stmt = db.prepare('DELETE FROM notes WHERE id = ?');
    const result = stmt.run(id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Note not found' });
    }
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
