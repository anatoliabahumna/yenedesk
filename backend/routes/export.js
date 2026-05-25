const express = require('express');
const db = require('../database');
const { htmlToText } = require('../lib/html-to-text');

const router = express.Router();

function csvEscape(value) {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvCell(value) {
  const text = String(value ?? '');
  const safeText = typeof value === 'number' || !/^[=+\-@]/.test(text.trimStart())
    ? text
    : `'${text}`;
  return csvEscape(safeText);
}

router.get('/tasks', (_req, res) => {
  const tasks = db.prepare('SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY created_at DESC').all();
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="yenedesk-tasks.json"');
  res.send(JSON.stringify({ tasks }, null, 2));
});

router.get('/notes', (_req, res) => {
  const notes = db.prepare(`
    SELECT n.*, GROUP_CONCAT(nt.tag) AS tags
    FROM notes n
    LEFT JOIN note_tags nt ON nt.note_id = n.id
    WHERE n.deleted_at IS NULL
    GROUP BY n.id
    ORDER BY n.updated_at DESC
  `).all();

  const markdown = notes.map((note) => {
    const tags = note.tags ? `\n\nTags: ${note.tags.split(',').map((tag) => `#${tag}`).join(' ')}\n` : '';
    return `# ${note.title}\n\n${htmlToText(note.content || '')}${tags}\n`;
  }).join('\n---\n\n');

  res.set('Content-Type', 'text/markdown; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="yenedesk-notes.md"');
  res.send(markdown);
});

router.get('/finance', (req, res) => {
  const clauses = ['t.deleted_at IS NULL'];
  const params = [];
  if (req.query.from) {
    clauses.push('t.date >= ?');
    params.push(String(req.query.from));
  }
  if (req.query.to) {
    clauses.push('t.date <= ?');
    params.push(String(req.query.to));
  }

  const rows = db.prepare(`
    SELECT t.date, c.kind, c.name AS category, t.amount, t.note
    FROM finance_transactions t
    JOIN finance_categories c ON c.id = t.category_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY t.date DESC, t.created_at DESC
  `).all(...params);
  const csv = [
    'date,kind,category,amount,note',
    ...rows.map((row) => [
      row.date,
      row.kind,
      row.category,
      row.amount,
      row.note || '',
    ].map(csvCell).join(',')),
  ].join('\n');

  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="yenedesk-finance.csv"');
  res.send(`${csv}\n`);
});

module.exports = router;
