const express = require('express');
const router = express.Router();
const db = require('../database');
const { validate } = require('../validators/middleware');
const { handleDbError } = require('../lib/sqlite-errors');
const {
  createBuildSchema, updateBuildSchema, deleteBuildSchema,
  getPartsSchema, createPartSchema, updatePartSchema, deletePartSchema,
  getOrdersSchema, createOrderSchema, updateOrderSchema, deleteOrderSchema
} = require('../validators/pc');

// Builds
router.get('/builds', (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM pc_builds ORDER BY created_at DESC, id DESC').all();
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/builds', validate(createBuildSchema), (req, res) => {
  try {
    const { name, note } = req.body;
    const stmt = db.prepare('INSERT INTO pc_builds (name, note) VALUES (?, ?)');
    const result = stmt.run(name, note || '');
    const row = db.prepare('SELECT * FROM pc_builds WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(row);
  } catch (error) {
    handleDbError(res, error);
  }
});

router.patch('/builds/:id', validate(updateBuildSchema), (req, res) => {
  try {
    const { id } = req.params;
    const { name, note } = req.body;
    const stmt = db.prepare('UPDATE pc_builds SET name = COALESCE(?, name), note = COALESCE(?, note) WHERE id = ?');
    const result = stmt.run(name?.trim() ?? null, note ?? null, id);
    if (result.changes === 0) return res.status(404).json({ error: 'Build not found' });
    const row = db.prepare('SELECT * FROM pc_builds WHERE id = ?').get(id);
    res.json(row);
  } catch (error) {
    handleDbError(res, error);
  }
});

router.delete('/builds/:id', validate(deleteBuildSchema), (req, res) => {
  try {
    const { id } = req.params;
    const used = db.prepare('SELECT COUNT(*) as c FROM pc_parts_plan WHERE build_id = ?').get(id).c +
      db.prepare('SELECT COUNT(*) as c FROM pc_orders WHERE build_id = ?').get(id).c;
    if (used > 0) return res.status(409).json({ error: 'Build has associated parts/orders' });
    const result = db.prepare('DELETE FROM pc_builds WHERE id = ?').run(id);
    if (result.changes === 0) return res.status(404).json({ error: 'Build not found' });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Parts plan
router.get('/parts', validate(getPartsSchema), (req, res) => {
  try {
    const buildId = req.query.build_id ? Number(req.query.build_id) : null;
    let rows;
    if (buildId) {
      rows = db.prepare('SELECT * FROM pc_parts_plan WHERE build_id = ? ORDER BY created_at DESC, id DESC').all(buildId);
    } else {
      rows = db.prepare('SELECT * FROM pc_parts_plan ORDER BY created_at DESC, id DESC').all();
    }
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/parts', validate(createPartSchema), (req, res) => {
  try {
    const { build_id, category, part_name, store, price, url, note } = req.body;
    const stmt = db.prepare('INSERT INTO pc_parts_plan (build_id, category, part_name, store, price, url, note) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const result = stmt.run(build_id || null, category, part_name, store || '', price || 0, url || '', note || '');
    const row = db.prepare('SELECT * FROM pc_parts_plan WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(row);
  } catch (error) {
    handleDbError(res, error);
  }
});

router.patch('/parts/:id', validate(updatePartSchema), (req, res) => {
  try {
    const { id } = req.params;
    const { build_id, category, part_name, store, price, url, note } = req.body;
    const stmt = db.prepare('UPDATE pc_parts_plan SET build_id = COALESCE(?, build_id), category = COALESCE(?, category), part_name = COALESCE(?, part_name), store = COALESCE(?, store), price = COALESCE(?, price), url = COALESCE(?, url), note = COALESCE(?, note) WHERE id = ?');
    const result = stmt.run(
      build_id ?? null,
      category ?? null,
      part_name ?? null,
      store ?? null,
      price ?? null,
      url ?? null,
      note ?? null,
      id
    );
    if (result.changes === 0) return res.status(404).json({ error: 'Part not found' });
    const row = db.prepare('SELECT * FROM pc_parts_plan WHERE id = ?').get(id);
    res.json(row);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/parts/:id', validate(deletePartSchema), (req, res) => {
  try {
    const { id } = req.params;
    const result = db.prepare('DELETE FROM pc_parts_plan WHERE id = ?').run(id);
    if (result.changes === 0) return res.status(404).json({ error: 'Part not found' });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Orders log
router.get('/orders', validate(getOrdersSchema), (req, res) => {
  try {
    const buildId = req.query.build_id ? Number(req.query.build_id) : null;
    let rows;
    if (buildId) {
      rows = db.prepare('SELECT * FROM pc_orders WHERE build_id = ? ORDER BY date DESC, created_at DESC').all(buildId);
    } else {
      rows = db.prepare('SELECT * FROM pc_orders ORDER BY date DESC, created_at DESC').all();
    }
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/orders', validate(createOrderSchema), (req, res) => {
  try {
    const { build_id, item, date, store, price, status, courier, tracking_number, note } = req.body;
    const stmt = db.prepare('INSERT INTO pc_orders (build_id, item, date, store, price, status, courier, tracking_number, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const result = stmt.run(build_id || null, item, date, store, price || 0, status, courier || '', tracking_number || '', note || '');
    const row = db.prepare('SELECT * FROM pc_orders WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(row);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/orders/:id', validate(updateOrderSchema), (req, res) => {
  try {
    const { id } = req.params;
    const { build_id, item, date, store, price, status, courier, tracking_number, note } = req.body;
    const stmt = db.prepare('UPDATE pc_orders SET build_id = COALESCE(?, build_id), item = COALESCE(?, item), date = COALESCE(?, date), store = COALESCE(?, store), price = COALESCE(?, price), status = COALESCE(?, status), courier = COALESCE(?, courier), tracking_number = COALESCE(?, tracking_number), note = COALESCE(?, note) WHERE id = ?');
    const result = stmt.run(
      build_id ?? null,
      item ?? null,
      date ?? null,
      store ?? null,
      price ?? null,
      status ?? null,
      courier ?? null,
      tracking_number ?? null,
      note ?? null,
      id
    );
    if (result.changes === 0) return res.status(404).json({ error: 'Order not found' });
    const row = db.prepare('SELECT * FROM pc_orders WHERE id = ?').get(id);
    res.json(row);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/orders/:id', validate(deleteOrderSchema), (req, res) => {
  try {
    const { id } = req.params;
    const result = db.prepare('DELETE FROM pc_orders WHERE id = ?').run(id);
    if (result.changes === 0) return res.status(404).json({ error: 'Order not found' });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;


