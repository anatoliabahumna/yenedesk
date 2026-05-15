const crypto = require('node:crypto');
const express = require('express');
const router = express.Router();
const db = require('../database');
const { validate } = require('../validators/middleware');
const {
  completeTaskSchema,
  createTaskSchema,
  deleteTaskSchema,
  getTasksSchema,
  reorderTasksSchema,
  snoozeTaskSchema,
  toggleTaskSchema,
  updateTaskSchema,
} = require('../validators/tasks');
const { parseUserDate } = require('../lib/datetime');
const { nextOccurrence, parseRule } = require('../lib/recurrence');

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function isoOrParsedDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = parseUserDate(String(value), {
    reference: new Date(),
    timezone: process.env.TZ || 'UTC',
  });
  return parsed || String(value).trim();
}

const WEEKDAY_ALIASES = {
  sunday: 'sun',
  monday: 'mon',
  tuesday: 'tue',
  wednesday: 'wed',
  thursday: 'thu',
  friday: 'fri',
  saturday: 'sat',
  sun: 'sun',
  mon: 'mon',
  tue: 'tue',
  wed: 'wed',
  thu: 'thu',
  fri: 'fri',
  sat: 'sat',
};

function inferRecurrenceRule(text) {
  const lower = String(text || '').toLowerCase();
  if (/\b(every\s+day|daily)\b/.test(lower)) return 'daily@09:00';
  if (/\b(every\s+weekday|weekdays)\b/.test(lower)) return 'weekdays@09:00';

  const weeklyDays = [...lower.matchAll(/\b(?:every|on)\s+(sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sun|mon|tue|wed|thu|fri|sat)\b/g)]
    .map((match) => match[1].replace(/s$/, ''))
    .map((day) => WEEKDAY_ALIASES[day])
    .filter(Boolean);
  if (weeklyDays.length) return `weekly:${[...new Set(weeklyDays)].join(',')}@09:00`;
  if (/\b(every\s+week|weekly)\b/.test(lower)) return 'weekly:mon@09:00';

  const monthlyDay = /\b(?:on\s+the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?every\s+month\b/.exec(lower);
  if (monthlyDay) {
    const day = Math.max(1, Math.min(31, Number(monthlyDay[1])));
    return `monthly:${day}@09:00`;
  }
  if (/\b(every\s+month|monthly)\b/.test(lower)) return 'monthly:1@09:00';

  const yearly = /\bevery\s+year\s+(?:on\s+)?(\d{1,2})[/-](\d{1,2})\b/.exec(lower);
  if (yearly) return `yearly:${Number(yearly[1])}-${Number(yearly[2])}@09:00`;

  return null;
}

function nextDueFromRule(ruleText) {
  const parsed = parseRule(ruleText);
  if (!parsed) return null;
  const after = new Date(Date.now() - 60 * 1000);
  return nextOccurrence(parsed, after, process.env.TZ || 'UTC').toISOString();
}

function parseTask(row) {
  if (!row) return null;
  return {
    ...row,
    is_completed: row.is_completed ? 1 : 0,
    subtask_count: Number(row.subtask_count || 0),
    completed_subtask_count: Number(row.completed_subtask_count || 0),
  };
}

function selectTask(id) {
  return parseTask(db.prepare(`
    SELECT
      t.*,
      COUNT(c.id) AS subtask_count,
      COALESCE(SUM(CASE WHEN c.is_completed = 1 THEN 1 ELSE 0 END), 0) AS completed_subtask_count
    FROM tasks t
    LEFT JOIN tasks c ON c.parent_task_id = t.id AND c.deleted_at IS NULL
    WHERE t.id = ? AND t.deleted_at IS NULL
    GROUP BY t.id
  `).get(id));
}

function listTasks({ view, type, completed, limit, q, parent_id, recurrence_group_id }) {
  const clauses = ['t.deleted_at IS NULL'];
  const params = [];
  const today = todayString();

  if (type) {
    clauses.push('t.type = ?');
    params.push(type);
  }

  if (completed !== undefined) {
    clauses.push('t.is_completed = ?');
    params.push(completed ? 1 : 0);
  }

  if (parent_id !== undefined) {
    clauses.push('t.parent_task_id = ?');
    params.push(parent_id);
  } else if (view === 'today' || view === 'upcoming' || view === 'done') {
    clauses.push('t.parent_task_id IS NULL');
  }

  if (recurrence_group_id) {
    clauses.push('t.recurrence_group_id = ?');
    params.push(recurrence_group_id);
  }

  if (q) {
    clauses.push('LOWER(t.content) LIKE ?');
    params.push(`%${String(q).toLowerCase()}%`);
  }

  if (view === 'today') {
    clauses.push(`t.is_completed = 0 AND (
      (t.due_date IS NOT NULL AND substr(t.due_date, 1, 10) <= ?)
      OR (t.due_date IS NULL AND datetime(t.created_at) >= datetime('now', '-1 day'))
    )`);
    params.push(today);
  } else if (view === 'upcoming') {
    clauses.push("t.is_completed = 0 AND t.due_date IS NOT NULL AND substr(t.due_date, 1, 10) > ?");
    params.push(today);
  } else if (view === 'done') {
    clauses.push("t.is_completed = 1 AND datetime(COALESCE(t.completed_at, t.updated_at, t.created_at)) >= datetime('now', '-14 days')");
  }

  let orderBy = `
    ORDER BY
      t.is_completed ASC,
      CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END ASC,
      substr(t.due_date, 1, 10) ASC,
      t.sort_order ASC,
      t.created_at DESC
  `;

  if (view === 'done') {
    orderBy = 'ORDER BY COALESCE(t.completed_at, t.updated_at, t.created_at) DESC';
  } else if (view === 'all') {
    orderBy = 'ORDER BY t.is_completed ASC, t.updated_at DESC, t.created_at DESC';
  }

  let sql = `
    SELECT
      t.*,
      COUNT(c.id) AS subtask_count,
      COALESCE(SUM(CASE WHEN c.is_completed = 1 THEN 1 ELSE 0 END), 0) AS completed_subtask_count
    FROM tasks t
    LEFT JOIN tasks c ON c.parent_task_id = t.id AND c.deleted_at IS NULL
    WHERE ${clauses.join(' AND ')}
    GROUP BY t.id
    ${orderBy}
  `;

  if (limit !== undefined) {
    sql += ' LIMIT ?';
    params.push(limit);
  }

  return db.prepare(sql).all(...params).map(parseTask);
}

function createTaskWithChildren(payload) {
  const createdAt = new Date().toISOString();
  const recurrenceRule = payload.recurrence_rule || inferRecurrenceRule(payload.content);
  const dueDate = isoOrParsedDate(payload.due_date) || (recurrenceRule ? nextDueFromRule(recurrenceRule) : null);
  const recurrenceGroupId = recurrenceRule
    ? payload.recurrence_group_id || crypto.randomUUID()
    : payload.recurrence_group_id || null;
  const insert = db.prepare(`
    INSERT INTO tasks (
      content,
      type,
      due_date,
      recurrence_rule,
      recurrence_group_id,
      parent_task_id,
      is_completed,
      completed_at,
      created_at,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    const completed = payload.is_completed ? 1 : 0;
    const result = insert.run(
      payload.content,
      payload.type || 'general',
      dueDate,
      recurrenceRule || null,
      recurrenceGroupId,
      payload.parent_task_id || null,
      completed,
      completed ? createdAt : null,
      createdAt,
      createdAt,
    );
    const taskId = result.lastInsertRowid;

    for (const subtask of payload.subtasks || []) {
      insert.run(
        subtask,
        'general',
        null,
        null,
        null,
        taskId,
        0,
        null,
        createdAt,
        createdAt,
      );
    }

    return taskId;
  });

  return selectTask(tx());
}

router.get('/', validate(getTasksSchema), (req, res) => {
  res.json(listTasks(req.query));
});

router.patch('/order', validate(reorderTasksSchema), (req, res) => {
  const { ids, view } = req.body;
  const update = db.prepare('UPDATE tasks SET sort_order = ?, updated_at = datetime(\'now\') WHERE id = ? AND deleted_at IS NULL');
  const allowed = new Set(
    listTasks({ view, limit: 500 })
      .map((task) => Number(task.id)),
  );

  if (ids.some((id) => !allowed.has(Number(id)))) {
    return res.status(400).json({ error: 'Cannot reorder tasks outside the current view' });
  }

  const tx = db.transaction(() => {
    ids.forEach((id, index) => {
      update.run(index, id);
    });
  });
  tx();

  res.json({ ok: true });
});

// Back-compat for the previous frontend route.
router.patch('/reorder', validate(reorderTasksSchema), (req, res) => {
  const allowed = new Set(
    db.prepare('SELECT id FROM tasks WHERE deleted_at IS NULL AND is_completed = 0')
      .all()
      .map((task) => Number(task.id)),
  );
  const update = db.prepare('UPDATE tasks SET sort_order = ?, updated_at = datetime(\'now\') WHERE id = ? AND deleted_at IS NULL');

  if (req.body.ids.some((id) => !allowed.has(Number(id)))) {
    return res.status(400).json({ error: 'Cannot reorder tasks outside the open task set' });
  }

  const tx = db.transaction((orderedIds) => {
    orderedIds.forEach((id, index) => update.run(index, id));
  });
  tx(req.body.ids);
  res.status(204).send();
});

router.get('/:id', (req, res) => {
  const { id } = req.params;
  if (!/^\d+$/.test(id)) return res.status(400).json({ error: 'ID must be a valid number' });
  const task = selectTask(id);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  return res.json(task);
});

router.post('/', validate(createTaskSchema), (req, res) => {
  const task = createTaskWithChildren(req.body);
  res.status(201).json(task);
});

router.patch('/:id', validate(updateTaskSchema), (req, res) => {
  const { id } = req.params;
  if (!selectTask(id)) return res.status(404).json({ error: 'Task not found' });

  if (req.body.parent_task_id !== undefined && req.body.parent_task_id !== null) {
    if (Number(req.body.parent_task_id) === Number(id)) {
      return res.status(400).json({ error: 'Task cannot be its own parent' });
    }

    const parent = db.prepare('SELECT id FROM tasks WHERE id = ? AND deleted_at IS NULL').get(req.body.parent_task_id);
    if (!parent) {
      return res.status(400).json({ error: 'Parent task not found' });
    }

    const cycle = db.prepare(`
      WITH RECURSIVE descendants(id) AS (
        SELECT id FROM tasks WHERE parent_task_id = ?
        UNION ALL
        SELECT t.id FROM tasks t JOIN descendants d ON t.parent_task_id = d.id
      )
      SELECT 1 FROM descendants WHERE id = ?
    `).get(id, req.body.parent_task_id);
    if (cycle) {
      return res.status(400).json({ error: 'Would create a cycle' });
    }
  }

  const fields = [];
  const values = [];
  const allowed = {
    content: 'content',
    type: 'type',
    sort_order: 'sort_order',
    parent_task_id: 'parent_task_id',
  };

  for (const [key, column] of Object.entries(allowed)) {
    if (req.body[key] !== undefined) {
      fields.push(`${column} = ?`);
      values.push(req.body[key]);
    }
  }

  if (req.body.due_date !== undefined) {
    fields.push('due_date = ?');
    values.push(isoOrParsedDate(req.body.due_date));
  }

  if (req.body.recurrence_rule !== undefined) {
    fields.push('recurrence_rule = ?');
    values.push(req.body.recurrence_rule || null);
    if (req.body.recurrence_rule) {
      fields.push('recurrence_group_id = COALESCE(recurrence_group_id, ?)');
      values.push(crypto.randomUUID());
    }
  }

  if (req.body.is_completed !== undefined) {
    fields.push('is_completed = ?');
    fields.push('completed_at = ?');
    values.push(req.body.is_completed ? 1 : 0, req.body.is_completed ? new Date().toISOString() : null);
  }

  fields.push("updated_at = datetime('now')");
  db.prepare(`UPDATE tasks SET ${fields.join(', ')} WHERE id = ? AND deleted_at IS NULL`).run(...values, id);
  return res.json(selectTask(id));
});

router.patch('/:id/snooze', validate(snoozeTaskSchema), (req, res) => {
  const { id } = req.params;
  const task = selectTask(id);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const nextDueDate = isoOrParsedDate(req.body.until);
  if (!nextDueDate) return res.status(400).json({ error: 'Pick a valid date' });

  db.prepare(`
    UPDATE tasks
    SET original_due_date = COALESCE(original_due_date, due_date),
        due_date = ?,
        updated_at = datetime('now')
    WHERE id = ? AND deleted_at IS NULL
  `).run(nextDueDate, id);

  return res.json(selectTask(id));
});

router.patch('/:id/complete', validate(completeTaskSchema), (req, res) => {
  const { id } = req.params;
  const task = selectTask(id);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const completed = req.body.completed ? 1 : 0;
  db.prepare(`
    UPDATE tasks
    SET is_completed = ?,
        completed_at = ?,
        updated_at = datetime('now')
    WHERE id = ? AND deleted_at IS NULL
  `).run(completed, completed ? new Date().toISOString() : null, id);

  return res.json(selectTask(id));
});

router.put('/:id/toggle', validate(toggleTaskSchema), (req, res) => {
  const task = selectTask(req.params.id);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const completed = task.is_completed ? 0 : 1;
  db.prepare(`
    UPDATE tasks
    SET is_completed = ?,
        completed_at = ?,
        updated_at = datetime('now')
    WHERE id = ? AND deleted_at IS NULL
  `).run(completed, completed ? new Date().toISOString() : null, req.params.id);

  return res.json(selectTask(req.params.id));
});

router.delete('/:id', validate(deleteTaskSchema), (req, res) => {
  const { id } = req.params;
  const tx = db.transaction(() => {
    const result = db.prepare(
      "UPDATE tasks SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL",
    ).run(id);
    if (result.changes === 0) return 0;
    db.prepare(
      "UPDATE tasks SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE parent_task_id = ? AND deleted_at IS NULL",
    ).run(id);
    return result.changes;
  });

  if (tx() === 0) return res.status(404).json({ error: 'Task not found' });
  return res.status(204).send();
});

module.exports = router;
