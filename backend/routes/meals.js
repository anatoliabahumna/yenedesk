const express = require('express');
const router = express.Router();
const db = require('../database');
const { validate } = require('../validators/middleware');
const {
  createRecipeSchema, updateRecipeSchema, deleteRecipeSchema,
  createPlanSchema, updatePlanSchema, deletePlanSchema
} = require('../validators/meals');
const { z } = require('zod');
const { dateRangeQuerySchema } = require('../validators/common');

const listPlansSchema = z.object({ query: dateRangeQuerySchema });

// Recipes routes
router.get('/recipes', (req, res) => {
  const recipes = db.prepare('SELECT * FROM meal_recipes WHERE deleted_at IS NULL ORDER BY created_at DESC').all();
  res.json(recipes);
});

router.post('/recipes', validate(createRecipeSchema), (req, res) => {
  const { title, ingredients, steps, prep_minutes, servings, calories } = req.body;
  const stmt = db.prepare(
    'INSERT INTO meal_recipes (title, ingredients, steps, prep_minutes, servings, calories) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const result = stmt.run(
    title,
    ingredients || '',
    steps || '',
    prep_minutes ?? null,
    servings ?? null,
    calories ?? null,
  );
  const recipe = db.prepare('SELECT * FROM meal_recipes WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(recipe);
});

router.patch('/recipes/:id', validate(updateRecipeSchema), (req, res) => {
  const { id } = req.params;
  const { title, ingredients, steps, prep_minutes, servings, calories } = req.body;
  const stmt = db.prepare(
    `UPDATE meal_recipes SET
      title = COALESCE(?, title),
      ingredients = COALESCE(?, ingredients),
      steps = COALESCE(?, steps),
      prep_minutes = COALESCE(?, prep_minutes),
      servings = COALESCE(?, servings),
      calories = COALESCE(?, calories)
    WHERE id = ? AND deleted_at IS NULL`,
  );
  const result = stmt.run(
    title ?? null,
    ingredients ?? null,
    steps ?? null,
    prep_minutes === undefined ? null : prep_minutes,
    servings === undefined ? null : servings,
    calories === undefined ? null : calories,
    id,
  );
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Recipe not found' });
  }

  const recipe = db.prepare('SELECT * FROM meal_recipes WHERE id = ?').get(id);
  return res.json(recipe);
});

router.delete('/recipes/:id', validate(deleteRecipeSchema), (req, res) => {
  const { id } = req.params;
  const stmt = db.prepare(
    "UPDATE meal_recipes SET deleted_at = datetime('now') WHERE id = ? AND deleted_at IS NULL",
  );
  const result = stmt.run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Recipe not found' });
  }

  return res.status(204).send();
});

// Meal plans routes
router.get('/plans', validate(listPlansSchema), (req, res) => {
  const { from, to, limit } = req.query;

  const clauses = [];
  const params = [];

  if (from) {
    clauses.push('date >= ?');
    params.push(from);
  }
  if (to) {
    clauses.push('date <= ?');
    params.push(to);
  }

  let sql = 'SELECT * FROM meal_plans';
  if (clauses.length) sql += ` WHERE ${clauses.join(' AND ')}`;
  sql += ' ORDER BY date DESC, created_at DESC';
  if (limit !== undefined) {
    sql += ' LIMIT ?';
    params.push(limit);
  }

  const plans = db.prepare(sql).all(...params);
  res.json(plans);
});

router.post('/plans', validate(createPlanSchema), (req, res) => {
  const { date, type, recipe_id, note } = req.body;
  const stmt = db.prepare('INSERT INTO meal_plans (date, type, recipe_id, note) VALUES (?, ?, ?, ?)');
  const result = stmt.run(date, type || 'dinner', recipe_id || null, note || '');
  const plan = db.prepare('SELECT * FROM meal_plans WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(plan);
});

router.patch('/plans/:id', validate(updatePlanSchema), (req, res) => {
  const { id } = req.params;
  const { date, type, recipe_id, note } = req.body;
  const stmt = db.prepare('UPDATE meal_plans SET date = COALESCE(?, date), type = COALESCE(?, type), recipe_id = COALESCE(?, recipe_id), note = COALESCE(?, note) WHERE id = ?');
  const result = stmt.run(date ?? null, type ?? null, recipe_id ?? null, note ?? null, id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Meal plan not found' });
  }

  const plan = db.prepare('SELECT * FROM meal_plans WHERE id = ?').get(id);
  return res.json(plan);
});

router.delete('/plans/:id', validate(deletePlanSchema), (req, res) => {
  const { id } = req.params;
  const stmt = db.prepare('DELETE FROM meal_plans WHERE id = ?');
  const result = stmt.run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Meal plan not found' });
  }

  return res.status(204).send();
});

module.exports = router;
