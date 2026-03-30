const express = require('express');
const router = express.Router();
const db = require('../database');
const { validate } = require('../validators/middleware');
const { createWorkoutSchema, updateWorkoutSchema, deleteWorkoutSchema } = require('../validators/fitness');
const { getLocalDateString } = require('../lib/dates');

// GET stats for today
router.get('/today', (req, res) => {
  try {
    const today = getLocalDateString();
    // Sum steps and calories for today
    const stats = db.prepare(`
      SELECT 
        SUM(steps) as total_steps,
        SUM(duration_minutes) as total_duration,
        SUM(calories_burned) as total_calories
      FROM fitness_workouts 
      WHERE date = ?
    `).get(today);

    res.json({
      date: today,
      steps: stats.total_steps || 0,
      duration: stats.total_duration || 0,
      calories: stats.total_calories || 0
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET all workouts
router.get('/workouts', (req, res) => {
  try {
    const workouts = db.prepare('SELECT * FROM fitness_workouts ORDER BY date DESC, created_at DESC').all();
    res.json(workouts);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST create workout
router.post('/workouts', validate(createWorkoutSchema), (req, res) => {
  try {
    const { date, type, duration_minutes, calories_burned, steps, note } = req.body;

    const stmt = db.prepare(`
      INSERT INTO fitness_workouts (date, type, duration_minutes, calories_burned, steps, note)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(date, type, duration_minutes, calories_burned, steps, note);
    
    const workout = db.prepare('SELECT * FROM fitness_workouts WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(workout);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH update workout
router.patch('/workouts/:id', validate(updateWorkoutSchema), (req, res) => {
  try {
    const { id } = req.params;
    const { date, note, type, duration_minutes, calories_burned, steps } = req.body;
    
    // Construct dynamic update query
    const updates = [];
    const params = [];
    
    if (date !== undefined) { updates.push('date = ?'); params.push(date); }
    if (note !== undefined) { updates.push('note = ?'); params.push(note); }
    if (type !== undefined) { updates.push('type = ?'); params.push(type); }
    if (duration_minutes !== undefined) { updates.push('duration_minutes = ?'); params.push(duration_minutes); }
    if (calories_burned !== undefined) { updates.push('calories_burned = ?'); params.push(calories_burned); }
    if (steps !== undefined) { updates.push('steps = ?'); params.push(steps); }
    
    if (updates.length === 0) return res.json({ message: 'No changes' });
    
    params.push(id);
    
    const stmt = db.prepare(`UPDATE fitness_workouts SET ${updates.join(', ')} WHERE id = ?`);
    const result = stmt.run(...params);
    
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Workout not found' });
    }
    const workout = db.prepare('SELECT * FROM fitness_workouts WHERE id = ?').get(id);
    res.json(workout);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE workout
router.delete('/workouts/:id', validate(deleteWorkoutSchema), (req, res) => {
  try {
    const { id } = req.params;
    const stmt = db.prepare('DELETE FROM fitness_workouts WHERE id = ?');
    const result = stmt.run(id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Workout not found' });
    }
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
