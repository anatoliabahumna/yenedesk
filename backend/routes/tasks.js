const express = require('express');
const router = express.Router();
const db = require('../database');
const { z } = require('zod');

// Validation schemas
const taskSchema = z.object({
  content: z.string().min(1),
  type: z.enum(['reminder', 'focus', 'general']).optional(),
  due_date: z.string().optional(), // ISO date
  is_completed: z.boolean().or(z.number()).optional()
});

// GET all tasks (can filter by type or completion)
router.get('/', (req, res) => {
  try {
    const { type, completed, limit } = req.query;
    let query = 'SELECT * FROM tasks WHERE 1=1';
    const params = [];

    if (type) {
      query += ' AND type = ?';
      params.push(type);
    }

    if (completed !== undefined) {
      query += ' AND is_completed = ?';
      params.push(completed === 'true' ? 1 : 0);
    }

    query += ' ORDER BY is_completed ASC, created_at DESC';

    if (limit) {
      query += ' LIMIT ?';
      params.push(parseInt(limit));
    }

    const tasks = db.prepare(query).all(...params);
    res.json(tasks);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST create task
router.post('/', (req, res) => {
  try {
    const data = taskSchema.parse(req.body);
    
    const stmt = db.prepare(`
      INSERT INTO tasks (content, type, due_date, is_completed)
      VALUES (?, ?, ?, 0)
    `);
    
    const result = stmt.run(
      data.content, 
      data.type || 'general', 
      data.due_date || null
    );

    res.status(201).json({ id: result.lastInsertRowid, ...data, is_completed: 0 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors });
    }
    res.status(500).json({ error: error.message });
  }
});

// PUT toggle completion
router.put('/:id/toggle', (req, res) => {
  try {
    const { id } = req.params;
    
    // Get current status
    const current = db.prepare('SELECT is_completed FROM tasks WHERE id = ?').get(id);
    if (!current) return res.status(404).json({ error: 'Task not found' });

    const newStatus = current.is_completed ? 0 : 1;
    
    db.prepare('UPDATE tasks SET is_completed = ? WHERE id = ?').run(newStatus, id);
    
    res.json({ id, is_completed: newStatus });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE task
router.delete('/:id', (req, res) => {
  try {
    const { id } = req.params;
    const result = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    
    if (result.changes === 0) return res.status(404).json({ error: 'Task not found' });
    
    res.json({ message: 'Deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;

