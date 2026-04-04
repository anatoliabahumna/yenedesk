const express = require('express');
const router = express.Router();
const db = require('../database');
const { validate } = require('../validators/middleware');
const {
  createTaskSchema,
  deleteTaskSchema,
  getTasksSchema,
  toggleTaskSchema,
} = require('../validators/tasks');

// GET all tasks (can filter by type or completion)
router.get('/', validate(getTasksSchema), (req, res) => {
  const { type, completed, limit } = req.query;
  let query = 'SELECT * FROM tasks WHERE 1=1';
  const params = [];

  if (type) {
    query += ' AND type = ?';
    params.push(type);
  }

  if (completed !== undefined) {
    query += ' AND is_completed = ?';
    params.push(completed ? 1 : 0);
  }

  query += ' ORDER BY is_completed ASC, created_at DESC';

  if (limit !== undefined) {
    query += ' LIMIT ?';
    params.push(limit);
  }

  const tasks = db.prepare(query).all(...params);
  res.json(tasks);
});

// POST create task
router.post('/', validate(createTaskSchema), (req, res) => {
  const { content, type, due_date } = req.body;

  const stmt = db.prepare(`
    INSERT INTO tasks (content, type, due_date, is_completed)
    VALUES (?, ?, ?, 0)
  `);
  
  const result = stmt.run(
    content,
    type || 'general',
    due_date || null
  );

  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(task);
});

// PUT toggle completion
router.put('/:id/toggle', validate(toggleTaskSchema), (req, res) => {
  const { id } = req.params;
  
  const current = db.prepare('SELECT is_completed FROM tasks WHERE id = ?').get(id);
  if (!current) return res.status(404).json({ error: 'Task not found' });

  const newStatus = current.is_completed ? 0 : 1;
  
  db.prepare('UPDATE tasks SET is_completed = ? WHERE id = ?').run(newStatus, id);
  
  res.json({ id: Number(id), is_completed: newStatus });
});

// DELETE task
router.delete('/:id', validate(deleteTaskSchema), (req, res) => {
  const { id } = req.params;
  const result = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  
  if (result.changes === 0) return res.status(404).json({ error: 'Task not found' });
  
  res.json({ message: 'Deleted successfully' });
});

module.exports = router;
