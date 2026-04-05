const express = require('express');
const router = express.Router();
const db = require('../database');
const { validate } = require('../validators/middleware');
const {
  createCategorySchema, updateCategorySchema, deleteCategorySchema,
  createTransactionSchema, updateTransactionSchema, deleteTransactionSchema
} = require('../validators/finance');

// Categories routes
router.get('/categories', (req, res) => {
  const categories = db.prepare('SELECT * FROM finance_categories ORDER BY created_at DESC').all();
  res.json(categories);
});

router.post('/categories', validate(createCategorySchema), (req, res) => {
  const { name, kind } = req.body;
  const stmt = db.prepare('INSERT INTO finance_categories (name, kind) VALUES (?, ?)');
  const result = stmt.run(name, kind);
  const category = db.prepare('SELECT * FROM finance_categories WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(category);
});

router.patch('/categories/:id', validate(updateCategorySchema), (req, res) => {
  const { id } = req.params;
  const { name, kind } = req.body;
  const stmt = db.prepare('UPDATE finance_categories SET name = COALESCE(?, name), kind = COALESCE(?, kind) WHERE id = ?');
  const result = stmt.run(name ?? null, kind ?? null, id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Category not found' });
  }

  const category = db.prepare('SELECT * FROM finance_categories WHERE id = ?').get(id);
  return res.json(category);
});

router.delete('/categories/:id', validate(deleteCategorySchema), (req, res) => {
  const { id } = req.params;
  const count = db.prepare('SELECT COUNT(*) as count FROM finance_transactions WHERE category_id = ?').get(id);
  if (count.count > 0) {
    return res.status(409).json({ error: 'Cannot delete category with existing transactions' });
  }

  const stmt = db.prepare('DELETE FROM finance_categories WHERE id = ?');
  const result = stmt.run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Category not found' });
  }

  return res.status(204).send();
});

// Transactions routes
router.get('/transactions', (req, res) => {
  const transactions = db.prepare(`
    SELECT t.*, c.name as category_name, c.kind as category_kind
    FROM finance_transactions t
    JOIN finance_categories c ON t.category_id = c.id
    ORDER BY t.date DESC, t.created_at DESC
  `).all();
  res.json(transactions);
});

router.post('/transactions', validate(createTransactionSchema), (req, res) => {
  const { category_id, amount, date, note } = req.body;
  const stmt = db.prepare('INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)');
  const result = stmt.run(category_id, amount, date, note || '');
  const transaction = db.prepare(`
    SELECT t.*, c.name as category_name, c.kind as category_kind
    FROM finance_transactions t
    JOIN finance_categories c ON t.category_id = c.id
    WHERE t.id = ?
  `).get(result.lastInsertRowid);
  res.status(201).json(transaction);
});

router.patch('/transactions/:id', validate(updateTransactionSchema), (req, res) => {
  const { id } = req.params;
  const { category_id, amount, date, note } = req.body;
  const stmt = db.prepare('UPDATE finance_transactions SET category_id = COALESCE(?, category_id), amount = COALESCE(?, amount), date = COALESCE(?, date), note = COALESCE(?, note) WHERE id = ?');
  const result = stmt.run(
    category_id ?? null,
    amount ?? null,
    date ?? null,
    note ?? null,
    id
  );
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Transaction not found' });
  }

  const transaction = db.prepare(`
    SELECT t.*, c.name as category_name, c.kind as category_kind
    FROM finance_transactions t
    JOIN finance_categories c ON t.category_id = c.id
    WHERE t.id = ?
  `).get(id);
  return res.json(transaction);
});

router.delete('/transactions/:id', validate(deleteTransactionSchema), (req, res) => {
  const { id } = req.params;
  const stmt = db.prepare('DELETE FROM finance_transactions WHERE id = ?');
  const result = stmt.run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Transaction not found' });
  }

  return res.status(204).send();
});

module.exports = router;
