const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const db = require('../database');
const { validate } = require('../validators/middleware');
const {
  budgetsQuerySchema,
  createCategorySchema,
  createRecurringSchema,
  createTransactionSchema,
  deleteCategorySchema,
  deleteTransactionSchema,
  exportQuerySchema,
  importBatchIdSchema,
  importCommitSchema,
  importPreviewSchema,
  quickAddSchema,
  recurringIdSchema,
  summaryQuerySchema,
  updateCategorySchema,
  updateRecurringSchema,
  updateTransactionSchema,
  upsertBudgetSchema,
} = require('../validators/finance');
const { parseUserDate } = require('../lib/datetime');
const { enableModuleSetting } = require('../lib/module-settings');

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many imports. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES || 5 * 1024 * 1024);
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(os.tmpdir(), 'yenedesk-uploads');

function ensureUploadDir() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function resolveUploadFilePath(fileId) {
  const filePath = path.join(UPLOAD_DIR, `${fileId}.csv`);
  const baseDir = path.resolve(UPLOAD_DIR);
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function monthBounds(month) {
  const start = `${month}-01`;
  const date = new Date(`${start}T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const next = date.toISOString().slice(0, 10);
  return { start, next };
}

function parseCsv(content) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < content.length; i += 1) {
    const char = content[i];
    const next = content[i + 1];

    if (char === '"' && quoted && next === '"') {
      cell += '"';
      i += 1;
      continue;
    }

    if (char === '"') {
      quoted = !quoted;
      continue;
    }

    if (char === ',' && !quoted) {
      row.push(cell);
      cell = '';
      continue;
    }

    if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      continue;
    }

    cell += char;
  }

  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }

  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows[0].map((header) => header.replace(/^\uFEFF/, '').trim());
  return {
    headers,
    rows: rows.slice(1).filter((values) => values.some((value) => String(value || '').trim())).map((values) => {
      const record = {};
      headers.forEach((header, index) => {
        record[header] = String(values[index] || '').trim();
      });
      return record;
    }),
  };
}

function suggestMapping(headers) {
  const findHeader = (patterns) =>
    headers.find((header) => patterns.some((pattern) => pattern.test(header.toLowerCase())));

  return {
    date: findHeader([/^date$/, /transaction.*date/, /posted/]) || headers[0] || '',
    amount: findHeader([/amount/, /debit/, /credit/]) || headers[1] || '',
    note: findHeader([/description/, /memo/, /note/, /payee/]) || headers[2] || '',
    category: findHeader([/category/]) || '',
    kind: findHeader([/type/, /kind/]) || '',
  };
}

function normalizeDate(value) {
  const trimmed = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = parseUserDate(trimmed, { reference: new Date(), timezone: process.env.TZ || 'UTC' });
  return parsed ? parsed.slice(0, 10) : null;
}

function normalizeAmount(value) {
  const raw = String(value || '').trim();
  const negativeByParens = /^\(.*\)$/.test(raw);
  const cleaned = raw.replace(/[$,()]/g, '').trim();
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount === 0) return null;
  return negativeByParens ? -Math.abs(amount) : amount;
}

function findOrCreateCategory(name, kind = 'expense') {
  const normalizedName = String(name || '').trim() || (kind === 'income' ? 'Income' : 'Imported');
  const existing = db
    .prepare('SELECT id FROM finance_categories WHERE LOWER(name) = LOWER(?) AND kind = ?')
    .get(normalizedName, kind);
  if (existing) return existing.id;
  return db
    .prepare('INSERT INTO finance_categories (name, kind) VALUES (?, ?)')
    .run(normalizedName, kind).lastInsertRowid;
}

function listTransactions({ from, to, limit } = {}) {
  const clauses = ['t.deleted_at IS NULL'];
  const params = [];

  if (from) {
    clauses.push('t.date >= ?');
    params.push(from);
  }
  if (to) {
    clauses.push('t.date <= ?');
    params.push(to);
  }

  let sql = `
    SELECT t.*, c.name AS category_name, c.kind AS category_kind
    FROM finance_transactions t
    JOIN finance_categories c ON t.category_id = c.id
    WHERE ${clauses.join(' AND ')}
    ORDER BY t.date DESC, t.created_at DESC
  `;
  if (limit !== undefined) {
    sql += ' LIMIT ?';
    params.push(limit);
  }

  return db.prepare(sql).all(...params);
}

function buildSummary(month) {
  const { start, next } = monthBounds(month);
  const prevDate = new Date(`${start}T00:00:00.000Z`);
  prevDate.setUTCMonth(prevDate.getUTCMonth() - 1);
  const previousMonth = prevDate.toISOString().slice(0, 7);
  const previous = monthBounds(previousMonth);

  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN c.kind = 'expense' THEN t.amount ELSE 0 END), 0) AS expense,
      COALESCE(SUM(CASE WHEN c.kind = 'income' THEN t.amount ELSE 0 END), 0) AS income,
      COUNT(*) AS count
    FROM finance_transactions t
    JOIN finance_categories c ON c.id = t.category_id
    WHERE t.deleted_at IS NULL AND t.date >= ? AND t.date < ?
  `).get(start, next);

  const previousTotals = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN c.kind = 'expense' THEN t.amount ELSE 0 END), 0) AS expense
    FROM finance_transactions t
    JOIN finance_categories c ON c.id = t.category_id
    WHERE t.deleted_at IS NULL AND t.date >= ? AND t.date < ?
  `).get(previous.start, previous.next);

  const categories = db.prepare(`
    SELECT
      c.id AS category_id,
      c.name,
      c.kind,
      COALESCE(SUM(t.amount), 0) AS spent,
      COALESCE(b.amount, 0) AS budget
    FROM finance_categories c
    LEFT JOIN finance_transactions t
      ON t.category_id = c.id
     AND t.deleted_at IS NULL
     AND t.date >= ?
     AND t.date < ?
    LEFT JOIN finance_budgets b
      ON b.category_id = c.id
     AND b.month = ?
    GROUP BY c.id
    ORDER BY spent DESC, c.name ASC
  `).all(start, next, month).map((row) => {
    const spent = Number(row.spent) || 0;
    const budget = Number(row.budget) || 0;
    return {
      ...row,
      spent,
      budget,
      remaining: budget ? budget - spent : null,
      ratio: budget ? spent / budget : null,
      status: budget && spent > budget ? 'over' : budget && spent >= budget * 0.8 ? 'near' : 'ok',
    };
  });

  const budgetTotal = categories
    .filter((category) => category.kind === 'expense')
    .reduce((sum, category) => sum + (Number(category.budget) || 0), 0);
  const expense = Number(totals.expense) || 0;
  const income = Number(totals.income) || 0;
  const daysElapsed = Math.max(1, new Date().getUTCDate());
  const monthLength = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const projected = expense / daysElapsed * monthLength;
  const sentence = budgetTotal
    ? `You've spent ${expense.toFixed(2)} of your ${budgetTotal.toFixed(2)} monthly budget. On pace to finish at ${projected.toFixed(2)}.`
    : `You've spent ${expense.toFixed(2)} this month across ${Number(totals.count) || 0} transactions.`;

  return {
    month,
    sentence,
    totals: {
      expense,
      income,
      net: income - expense,
      transaction_count: Number(totals.count) || 0,
      previous_expense: Number(previousTotals.expense) || 0,
      budget_total: budgetTotal,
      projected_expense: Number(projected.toFixed(2)),
    },
    categories,
    warnings: categories.filter((category) => category.kind === 'expense' && ['over', 'near'].includes(category.status)).slice(0, 3),
  };
}

function csvEscape(value) {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function parseQuickAdd(text) {
  const amountMatch = String(text).match(/(?:\$|€|£)?\s*([0-9]+(?:\.[0-9]{1,2})?)/);
  if (!amountMatch) return { uncertain: true, errors: ['Amount not found'] };
  const amount = Number(amountMatch[1]);
  const lower = String(text).toLowerCase();
  const kind = /\b(paid|salary|income|deposit|got paid|revenue)\b/.test(lower) ? 'income' : 'expense';
  const categories = db.prepare('SELECT * FROM finance_categories WHERE kind = ? ORDER BY created_at DESC').all(kind);
  const category = categories.find((candidate) => lower.includes(candidate.name.toLowerCase())) || categories[0];
  const date = normalizeDate(text) || new Date().toISOString().slice(0, 10);
  const note = String(text).replace(amountMatch[0], '').trim();

  return {
    amount,
    kind,
    category_id: category?.id || null,
    category_name: category?.name || null,
    date,
    note,
    uncertain: !category,
    errors: category ? [] : ['Category not found'],
  };
}

router.get('/budgets', validate(budgetsQuerySchema), (req, res) => {
  const summary = buildSummary(req.query.month);
  res.json(summary.categories.filter((category) => category.kind === 'expense'));
});

router.put('/budgets/:categoryId/:month', validate(upsertBudgetSchema), (req, res) => {
  const { categoryId, month } = req.params;
  const category = db.prepare('SELECT * FROM finance_categories WHERE id = ?').get(categoryId);
  if (!category) return res.status(404).json({ error: 'Category not found' });

  db.prepare(`
    INSERT INTO finance_budgets (category_id, month, amount, created_at, updated_at)
    VALUES (?, ?, ?, datetime('now'), datetime('now'))
    ON CONFLICT(category_id, month) DO UPDATE SET
      amount = excluded.amount,
      updated_at = datetime('now')
  `).run(categoryId, month, req.body.amount);

  return res.json(db.prepare('SELECT * FROM finance_budgets WHERE category_id = ? AND month = ?').get(categoryId, month));
});

router.get('/summary', validate(summaryQuerySchema), (req, res) => {
  res.json(buildSummary(req.query.month));
});

router.post('/quick-add', validate(quickAddSchema), (req, res) => {
  const parsed = parseQuickAdd(req.body.text);
  if (parsed.errors?.length && req.body.confirm) {
    return res.status(422).json({ error: parsed.errors[0], parsed });
  }

  if (!req.body.confirm || parsed.uncertain) return res.json({ parsed });

  const result = db.transaction(() => {
    const inserted = db.prepare(`
      INSERT INTO finance_transactions (category_id, amount, date, note, created_at, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(parsed.category_id, parsed.amount, parsed.date, parsed.note);
    enableModuleSetting(db, 'finance');
    return inserted;
  })();

  return res.status(201).json({
    parsed,
    transaction: listTransactions({ limit: 1 }).find((transaction) => transaction.id === result.lastInsertRowid),
  });
});

router.get('/recurring', (_req, res) => {
  const rows = db.prepare(`
    SELECT r.*, c.name AS category_name, c.kind AS category_kind
    FROM finance_recurring r
    JOIN finance_categories c ON c.id = r.category_id
    ORDER BY r.active DESC, r.next_due_date ASC
  `).all();
  res.json(rows);
});

router.post('/recurring', validate(createRecurringSchema), (req, res) => {
  const result = db.prepare(`
    INSERT INTO finance_recurring (
      category_id, amount, recurrence_rule, next_due_date, note, active, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run(
    req.body.category_id,
    req.body.amount,
    req.body.recurrence_rule,
    req.body.next_due_date,
    req.body.note || '',
    req.body.active ?? 1,
  );
  res.status(201).json(db.prepare('SELECT * FROM finance_recurring WHERE id = ?').get(result.lastInsertRowid));
});

router.patch('/recurring/:id', validate(updateRecurringSchema), (req, res) => {
  const row = db.prepare('SELECT * FROM finance_recurring WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Recurring transaction not found' });

  if (req.body.action === 'pause') req.body.active = 0;
  if (req.body.action === 'activate') req.body.active = 1;
  if (req.body.action === 'skip_next') req.body.skip_next_count = Number(row.skip_next_count || 0) + 1;

  const fields = [];
  const values = [];
  for (const key of ['category_id', 'amount', 'recurrence_rule', 'next_due_date', 'note', 'active', 'skip_next_count']) {
    if (req.body[key] !== undefined) {
      fields.push(`${key} = ?`);
      values.push(req.body[key]);
    }
  }
  fields.push("updated_at = datetime('now')");
  db.prepare(`UPDATE finance_recurring SET ${fields.join(', ')} WHERE id = ?`).run(...values, req.params.id);
  return res.json(db.prepare('SELECT * FROM finance_recurring WHERE id = ?').get(req.params.id));
});

router.delete('/recurring/:id', validate(recurringIdSchema), (req, res) => {
  const result = db.prepare("UPDATE finance_recurring SET active = 0, updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Recurring transaction not found' });
  return res.status(204).send();
});

router.post('/import/preview', uploadLimiter, validate(importPreviewSchema), (req, res) => {
  const size = Buffer.byteLength(req.body.content, 'utf8');
  if (size > MAX_UPLOAD_BYTES) return res.status(413).json({ error: 'CSV file is too large' });

  ensureUploadDir();
  const fileId = crypto.randomUUID();
  const filePath = path.join(UPLOAD_DIR, `${fileId}.csv`);
  fs.writeFileSync(filePath, req.body.content, 'utf8');

  const parsed = parseCsv(req.body.content);
  res.json({
    file_id: fileId,
    file_name: req.body.file_name,
    headers: parsed.headers,
    rows: parsed.rows.slice(0, 10),
    suggested_mapping: suggestMapping(parsed.headers),
    source: req.body.source || 'csv-generic',
  });
});

router.post('/import/commit', uploadLimiter, validate(importCommitSchema), (req, res) => {
  const filePath = resolveUploadFilePath(req.body.file_id);
  if (!filePath) return res.status(400).json({ error: 'file_id is not a valid upload' });
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Import file expired' });

  const content = fs.readFileSync(filePath, 'utf8');
  const { rows } = parseCsv(content);
  const errors = [];

  const tx = db.transaction(() => {
    const batch = db.prepare(`
      INSERT INTO finance_import_batches (file_name, source, count)
      VALUES (?, 'csv-generic', 0)
    `).run(`${req.body.file_id}.csv`);
    const batchId = batch.lastInsertRowid;
    let inserted = 0;

    rows.forEach((row, index) => {
      const date = normalizeDate(row[req.body.mapping.date]);
      const rawAmount = normalizeAmount(row[req.body.mapping.amount]);
      if (!date || rawAmount === null) {
        errors.push({ row_index: index + 2, reason: 'Date or amount could not be parsed' });
        return;
      }

      const mappedKind = req.body.mapping.kind ? String(row[req.body.mapping.kind] || '').toLowerCase() : '';
      const kind = mappedKind.includes('income') || rawAmount > 0 && mappedKind.includes('credit')
        ? 'income'
        : rawAmount < 0
          ? 'expense'
          : 'expense';
      const categoryName = req.body.mapping.category ? row[req.body.mapping.category] : '';
      const categoryId = categoryName
        ? findOrCreateCategory(categoryName, kind)
        : req.body.default_category_id || findOrCreateCategory(kind === 'income' ? 'Income' : 'Imported', kind);
      const note = req.body.mapping.note ? row[req.body.mapping.note] : '';

      db.prepare(`
        INSERT INTO finance_transactions (
          category_id, amount, date, note, import_batch_id, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run(categoryId, Math.abs(rawAmount), date, note || '', batchId);
      inserted += 1;
    });

    db.prepare('UPDATE finance_import_batches SET count = ? WHERE id = ?').run(inserted, batchId);
    if (inserted > 0) enableModuleSetting(db, 'finance');
    return { batchId, inserted };
  });

  const result = tx();
  const deletePath = resolveUploadFilePath(req.body.file_id);
  if (!deletePath) return res.status(400).json({ error: 'file_id is not a valid upload' });
  fs.rmSync(deletePath, { force: true });
  return res.json({ inserted: result.inserted, skipped: errors.length, errors, batch_id: result.batchId });
});

router.get('/export', validate(exportQuerySchema), (req, res) => {
  const rows = listTransactions(req.query);
  const header = ['date', 'kind', 'category', 'amount', 'note'];
  const csv = [
    header.join(','),
    ...rows.map((row) => [
      row.date,
      row.category_kind,
      row.category_name,
      row.amount,
      row.note || '',
    ].map(csvEscape).join(',')),
  ].join('\n');
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="yenedesk-finance.csv"');
  res.send(`${csv}\n`);
});

router.post('/imports/:id/undo', validate(importBatchIdSchema), (req, res) => {
  const result = db.prepare(`
    UPDATE finance_transactions
    SET deleted_at = datetime('now'), updated_at = datetime('now')
    WHERE import_batch_id = ? AND deleted_at IS NULL
  `).run(req.params.id);
  res.json({ deleted: result.changes });
});

router.get('/categories', (_req, res) => {
  const categories = db.prepare('SELECT * FROM finance_categories ORDER BY created_at DESC').all();
  res.json(categories);
});

router.post('/categories', validate(createCategorySchema), (req, res) => {
  const { name, kind } = req.body;
  const result = db.prepare('INSERT INTO finance_categories (name, kind) VALUES (?, ?)').run(name, kind);
  const category = db.prepare('SELECT * FROM finance_categories WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(category);
});

router.patch('/categories/:id', validate(updateCategorySchema), (req, res) => {
  const { id } = req.params;
  const fields = [];
  const values = [];

  for (const key of ['name', 'kind']) {
    if (req.body[key] !== undefined) {
      fields.push(`${key} = ?`);
      values.push(req.body[key]);
    }
  }

  const result = db.prepare(`UPDATE finance_categories SET ${fields.join(', ')} WHERE id = ?`).run(
    ...values,
    id,
  );
  if (result.changes === 0) return res.status(404).json({ error: 'Category not found' });
  return res.json(db.prepare('SELECT * FROM finance_categories WHERE id = ?').get(id));
});

router.delete('/categories/:id', validate(deleteCategorySchema), (req, res) => {
  const { id } = req.params;
  const blockers = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM finance_transactions WHERE category_id = ? AND deleted_at IS NULL) AS transactions,
      (SELECT COUNT(*) FROM finance_budgets WHERE category_id = ?) AS budgets,
      (SELECT COUNT(*) FROM finance_recurring WHERE category_id = ? AND active = 1) AS recurring
  `).get(id, id, id);
  if (blockers.transactions || blockers.budgets || blockers.recurring) {
    return res.status(409).json({
      error: 'Cannot delete category while it is still used',
      blockers,
    });
  }

  const result = db.prepare('DELETE FROM finance_categories WHERE id = ?').run(id);
  if (result.changes === 0) return res.status(404).json({ error: 'Category not found' });
  return res.status(204).send();
});

router.get('/transactions', (req, res, next) => {
  try {
    const { from, to, limit } = req.query;
    res.json(listTransactions({
      from,
      to,
      limit: limit === undefined ? undefined : Number(limit),
    }));
  } catch (error) {
    next(error);
  }
});

router.post('/transactions', validate(createTransactionSchema), (req, res) => {
  const { category_id, amount, date, note, import_batch_id } = req.body;
  const result = db.transaction(() => {
    const inserted = db.prepare(`
      INSERT INTO finance_transactions (category_id, amount, date, note, import_batch_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(category_id, amount, date, note || '', import_batch_id || null);
    enableModuleSetting(db, 'finance');
    return inserted;
  })();
  const transaction = db.prepare(`
    SELECT t.*, c.name AS category_name, c.kind AS category_kind
    FROM finance_transactions t
    JOIN finance_categories c ON c.id = t.category_id
    WHERE t.id = ?
  `).get(result.lastInsertRowid);
  res.status(201).json(transaction);
});

router.patch('/transactions/:id', validate(updateTransactionSchema), (req, res) => {
  const { id } = req.params;
  const fields = [];
  const values = [];
  for (const key of ['category_id', 'amount', 'date', 'note']) {
    if (req.body[key] !== undefined) {
      fields.push(`${key} = ?`);
      values.push(req.body[key]);
    }
  }
  fields.push("updated_at = datetime('now')");
  const result = db.prepare(`UPDATE finance_transactions SET ${fields.join(', ')} WHERE id = ? AND deleted_at IS NULL`).run(...values, id);
  if (result.changes === 0) return res.status(404).json({ error: 'Transaction not found' });
  const transaction = db.prepare(`
    SELECT t.*, c.name AS category_name, c.kind AS category_kind
    FROM finance_transactions t
    JOIN finance_categories c ON c.id = t.category_id
    WHERE t.id = ?
  `).get(id);
  return res.json(transaction);
});

router.delete('/transactions/:id', validate(deleteTransactionSchema), (req, res) => {
  const result = db.prepare(`
    UPDATE finance_transactions
    SET deleted_at = datetime('now'), updated_at = datetime('now')
    WHERE id = ? AND deleted_at IS NULL
  `).run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Transaction not found' });
  return res.status(204).send();
});

module.exports = router;
module.exports.normalizeAmount = normalizeAmount;
module.exports.resolveUploadFilePath = resolveUploadFilePath;
