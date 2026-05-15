const db = require('../../database');
const { chatComplete } = require('../ai/client');
const { assertEmbeddingConfig } = require('../ai/config');
const { nowInTimezone, addDays } = require('../dates');

/**
 * Resolve a period string into { start, end } date strings (YYYY-MM-DD).
 * Returns nulls for "all" (no date filtering).
 */
function resolveToday({ tz, today } = {}) {
  if (typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today)) {
    return today;
  }
  return nowInTimezone(tz || 'UTC');
}

function resolveDateRange(period, options = {}) {
  const today = resolveToday(options);
  const [year, month] = today.split('-').map(Number);

  switch (period) {
    case 'today':
      return { start: today, end: today };

    case 'tomorrow': {
      const dateStr = addDays(today, 1);
      return { start: dateStr, end: dateStr };
    }

    case 'yesterday': {
      const dateStr = addDays(today, -1);
      return { start: dateStr, end: dateStr };
    }

    case 'this_week': {
      // Monday through Sunday
      const dayOfWeek = new Date(`${today}T00:00:00.000Z`).getUTCDay(); // 0=Sun, 1=Mon...
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const monday = addDays(today, -diffToMonday);
      const sunday = addDays(monday, 6);
      return { start: monday, end: sunday };
    }

    case 'this_month': {
      const firstDay = `${year}-${String(month).padStart(2, '0')}-01`;
      const lastDayNumber = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const lastDay = `${year}-${String(month).padStart(2, '0')}-${String(lastDayNumber).padStart(2, '0')}`;
      return { start: firstDay, end: lastDay };
    }

    case 'all':
    default:
      return { start: null, end: null };
  }
}

function resolveQueryDateRange(payload, defaultPeriod) {
  if (payload.start_date && payload.end_date) {
    return { start: payload.start_date, end: payload.end_date };
  }

  return resolveDateRange(payload.period || defaultPeriod, {
    tz: payload.tz,
    today: payload.today,
  });
}

function buildDateClause(column, start, end) {
  if (!start && !end) return { clause: '', params: [] };
  if (start === end) return { clause: `AND ${column} = ?`, params: [start] };
  return { clause: `AND ${column} BETWEEN ? AND ?`, params: [start, end] };
}

function tableExists(activeDb, name) {
  return Boolean(
    activeDb
      .prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name = ?")
      .get(name),
  );
}

function columnExists(activeDb, tableName, columnName) {
  return activeDb
    .prepare(`PRAGMA table_info(${tableName})`)
    .all()
    .some((column) => column.name === columnName);
}

function isSemanticAvailable(activeDb = db) {
  if (typeof activeDb.isSemanticEnabled === 'function') {
    return activeDb.isSemanticEnabled();
  }
  if (typeof db.isSemanticEnabled === 'function') {
    return db.isSemanticEnabled();
  }
  return typeof globalThis.isSemanticEnabled === 'function' && globalThis.isSemanticEnabled();
}

function normalizeTopK(value) {
  const numeric = Number(value ?? 5);
  if (!Number.isFinite(numeric)) return 5;
  return Math.min(20, Math.max(1, Math.trunc(numeric)));
}

function vectorLiteral(embedding) {
  if (!Array.isArray(embedding) || embedding.length === 0) {
    throw new Error('AI embedding request returned no vector');
  }
  return JSON.stringify(embedding.map((value) => Number(value)));
}

async function embedSemanticQuery(query, options = {}) {
  const complete = options.chatComplete || chatComplete;
  const config = options.config || assertEmbeddingConfig();
  const result = await complete({
    purpose: 'embed',
    input: query,
  }, {
    ...options,
    config,
    surface: 'notes',
    callPurpose: 'embed',
    requestId: options.requestId || `semantic-query:${Date.now()}`,
  });
  return result.embedding;
}

function normalizeContains(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizeWithinDays(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return Math.trunc(numeric);
}

function recentCutoffDate({ withinDays, today, tz }) {
  const days = normalizeWithinDays(withinDays);
  if (!days) return null;
  return addDays(today || nowInTimezone(tz || 'UTC'), -days);
}

function appendContainsClause({ clauses, params, columns, contains }) {
  const normalized = normalizeContains(contains);
  if (!normalized) return;
  clauses.push(`AND (${columns.map((column) => `LOWER(COALESCE(${column}, '')) LIKE ?`).join(' OR ')})`);
  for (let i = 0; i < columns.length; i += 1) {
    params.push(`%${normalized}%`);
  }
}

function appendDateClause({ clauses, params, column, date, withinDays, today, tz }) {
  const normalizedDate = String(date || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
    clauses.push(`AND DATE(${column}) = ?`);
    params.push(normalizedDate);
    return;
  }

  const cutoff = recentCutoffDate({ withinDays, today, tz });
  if (cutoff) {
    clauses.push(`AND DATE(${column}) >= ?`);
    params.push(cutoff);
  }
}

function taskSummary(row) {
  return [row.content, row.type, row.due_date].filter(Boolean).join(' - ');
}

function transactionSummary(row) {
  return [row.date, row.category_name, row.amount, row.note]
    .filter((value) => value !== null && value !== undefined && value !== '')
    .join(' - ');
}

function workoutSummary(row) {
  return [row.date, row.type, row.duration_minutes ? `${row.duration_minutes} min` : '', row.note]
    .filter(Boolean)
    .join(' - ');
}

function mealSummary(row) {
  return [row.date, row.type, row.recipe_title, row.note].filter(Boolean).join(' - ');
}

// ---------------------------------------------------------------------------
// Module queries
// ---------------------------------------------------------------------------

function queryTasks(payload = {}) {
  const { filter } = payload;
  const { start, end } = resolveQueryDateRange(payload, 'all');

  let typeClause = '';
  let searchClause = '';
  const params = [];
  const trimmedFilter = String(filter || '').trim();
  const normalizedFilter = trimmedFilter.toLowerCase();

  if (normalizedFilter && ['reminder', 'focus', 'general'].includes(normalizedFilter)) {
    typeClause = 'AND type = ?';
    params.push(normalizedFilter);
  } else if (trimmedFilter) {
    searchClause = 'AND LOWER(content) LIKE ?';
    params.push(`%${normalizedFilter}%`);
  }

  const dateFilter = start
    ? `AND DATE(COALESCE(NULLIF(due_date, ''), created_at)) BETWEEN ? AND ?`
    : '';
  const dateFilterParams = start ? [start, end] : [];

  const items = db
    .prepare(
      `SELECT
         id,
         substr(content, 1, 200) AS content,
         type,
         due_date,
         is_completed,
         completed_at,
         recurrence_rule
       FROM tasks
       WHERE deleted_at IS NULL ${typeClause} ${searchClause} ${dateFilter}
       ORDER BY
         is_completed ASC,
         CASE WHEN due_date IS NULL OR due_date = '' THEN 1 ELSE 0 END ASC,
         due_date ASC,
         created_at DESC
       LIMIT 20`,
    )
    .all(...params, ...dateFilterParams);

  const completed = items.filter((t) => t.is_completed).length;

  return {
    total: items.length,
    completed,
    pending: items.length - completed,
    items,
  };
}

function queryNotes(payload = {}) {
  const { filter } = payload;
  const { start, end } = resolveQueryDateRange(payload, 'all');
  const contentProjection = payload.include_content_full
    ? 'content_text AS content, substr(content_text, 1, 240) AS content_preview'
    : 'substr(content_text, 1, 240) AS content_preview';

  let kindClause = '';
  let searchClause = '';
  const params = [];
  const trimmedFilter = String(filter || '').trim();
  const normalizedFilter = trimmedFilter.toLowerCase();

  if (normalizedFilter && ['note', 'journal'].includes(normalizedFilter)) {
    kindClause = 'AND kind = ?';
    params.push(normalizedFilter);
  } else if (trimmedFilter) {
    searchClause = 'AND (LOWER(title) LIKE ? OR LOWER(content_text) LIKE ?)';
    const keyword = `%${normalizedFilter}%`;
    params.push(keyword, keyword);
  }

  const dateFilter = start ? 'AND DATE(created_at) BETWEEN ? AND ?' : '';
  const dateFilterParams = start ? [start, end] : [];

  const items = db
    .prepare(
      `SELECT id, title, kind, ${contentProjection}, created_at
       FROM notes
       WHERE deleted_at IS NULL ${kindClause} ${searchClause} ${dateFilter}
       ORDER BY created_at DESC
       LIMIT 20`,
    )
    .all(...params, ...dateFilterParams);

  return { total: items.length, items };
}

async function executeNotesSemantic(payload = {}, options = {}) {
  const activeDb = options.db || db;
  if (!isSemanticAvailable(activeDb) || !tableExists(activeDb, 'notes_vec')) {
    return { error: 'semantic_disabled' };
  }

  const query = String(payload.query || '').trim();
  if (!query) return { error: 'empty_query' };

  const topK = normalizeTopK(payload.top_k);
  let embedding;
  try {
    embedding = await embedSemanticQuery(query, options);
  } catch (error) {
    if (error?.status === 400 && error?.expose) {
      return { error: 'semantic_disabled' };
    }
    throw error;
  }

  const matches = activeDb
    .prepare(`
      SELECT note_id, distance
      FROM notes_vec
      WHERE embedding MATCH ? AND k = ?
      ORDER BY distance
    `)
    .all(vectorLiteral(embedding), topK);

  if (!matches.length) return { total: 0, items: [] };

  const ids = matches.map((match) => Number(match.note_id));
  const placeholders = ids.map(() => '?').join(', ');
  const noteRows = activeDb
    .prepare(`
      SELECT id, title, kind, substr(content_text, 1, 240) AS content_preview, created_at
      FROM notes
      WHERE deleted_at IS NULL
        AND id IN (${placeholders})
    `)
    .all(...ids);

  const byId = new Map(noteRows.map((row) => [Number(row.id), row]));
  const items = matches
    .map((match) => {
      const row = byId.get(Number(match.note_id));
      return row ? { ...row, distance: Number(match.distance) } : null;
    })
    .filter(Boolean);

  return { total: items.length, items };
}

function queryFitness(payload = {}) {
  const { start, end } = resolveQueryDateRange(payload, 'this_week');

  const dateFilter = start ? 'AND date BETWEEN ? AND ?' : '';
  const dateFilterParams = start ? [start, end] : [];

  const stats = db
    .prepare(
      `SELECT
        COUNT(*) as totalWorkouts,
        COALESCE(SUM(duration_minutes), 0) as totalDuration,
        COALESCE(SUM(calories_burned), 0) as totalCalories,
        COALESCE(SUM(steps), 0) as totalSteps
      FROM fitness_workouts
      WHERE 1=1 ${dateFilter}`,
    )
    .get(...dateFilterParams);

  const workouts = db
    .prepare(
      `SELECT * FROM fitness_workouts WHERE 1=1 ${dateFilter} ORDER BY date DESC LIMIT 10`,
    )
    .all(...dateFilterParams);

  return { ...stats, workouts };
}

function queryFinance(payload = {}) {
  const { filter } = payload;
  const { start, end } = resolveQueryDateRange(payload, 'this_week');

  const dateFilter = start ? 'AND t.date BETWEEN ? AND ?' : '';
  const dateFilterParams = start ? [start, end] : [];

  // Category filter (match by name case-insensitive)
  let categoryClause = '';
  const categoryParams = [];
  if (filter) {
    categoryClause = 'AND LOWER(c.name) LIKE ?';
    categoryParams.push(`%${filter.toLowerCase()}%`);
  }

  const byCategory = db
    .prepare(
      `SELECT c.name, c.kind,
        SUM(t.amount) as total,
        COUNT(*) as count
      FROM finance_transactions t
      JOIN finance_categories c ON t.category_id = c.id
      WHERE t.deleted_at IS NULL ${dateFilter} ${categoryClause}
      GROUP BY c.id
      ORDER BY SUM(t.amount) DESC
      LIMIT 10`,
    )
    .all(...dateFilterParams, ...categoryParams);

  let totalIncome = 0;
  let totalExpense = 0;

  for (const row of byCategory) {
    if (row.kind === 'income') totalIncome += row.total;
    else totalExpense += row.total;
  }

  return {
    totalIncome,
    totalExpense,
    net: totalIncome - totalExpense,
    byCategory,
  };
}

function queryMeals(payload = {}) {
  const { start, end } = resolveQueryDateRange(payload, 'this_week');

  const dateFilter = start ? 'AND date BETWEEN ? AND ?' : '';
  const dateFilterParams = start ? [start, end] : [];
  const deletedFilter = columnExists(db, 'meal_plans', 'deleted_at') ? 'AND mp.deleted_at IS NULL' : '';

  const plans = db
    .prepare(
      `SELECT mp.*, mr.title as recipe_title
      FROM meal_plans mp
      LEFT JOIN meal_recipes mr ON mp.recipe_id = mr.id
      WHERE (mr.id IS NULL OR mr.deleted_at IS NULL) ${deletedFilter} ${dateFilter}
      ORDER BY date DESC, type ASC
      LIMIT 20`,
    )
    .all(...dateFilterParams);

  return { total: plans.length, plans };
}

// ---------------------------------------------------------------------------
// Recent row resolvers for edit/delete tools
// ---------------------------------------------------------------------------

function findRecentTask({ contains, withinDays, date, today, tz } = {}) {
  const clauses = ['AND deleted_at IS NULL'];
  const params = [];
  appendContainsClause({
    clauses,
    params,
    columns: ['content'],
    contains,
  });
  appendDateClause({
    clauses,
    params,
    column: "COALESCE(NULLIF(due_date, ''), created_at)",
    date,
    withinDays,
    today,
    tz,
  });

  const row = db
    .prepare(`
      SELECT id, content, type, due_date
      FROM tasks
      WHERE 1=1 ${clauses.join(' ')}
      ORDER BY DATE(COALESCE(NULLIF(due_date, ''), created_at)) DESC, id DESC
      LIMIT 1
    `)
    .get(...params);

  return row ? { id: row.id, summary: taskSummary(row) } : null;
}

function findRecentTransaction({ contains, withinDays, date, today, tz } = {}) {
  const clauses = ['AND t.deleted_at IS NULL'];
  const params = [];
  appendContainsClause({
    clauses,
    params,
    columns: ['t.note', 'c.name'],
    contains,
  });
  appendDateClause({
    clauses,
    params,
    column: 't.date',
    date,
    withinDays,
    today,
    tz,
  });

  const row = db
    .prepare(`
      SELECT t.id, t.amount, t.date, t.note, c.name AS category_name
      FROM finance_transactions t
      JOIN finance_categories c ON t.category_id = c.id
      WHERE 1=1 ${clauses.join(' ')}
      ORDER BY DATE(t.date) DESC, t.id DESC
      LIMIT 1
    `)
    .get(...params);

  return row ? { id: row.id, summary: transactionSummary(row) } : null;
}

function findRecentWorkout({ contains, withinDays, date, today, tz } = {}) {
  const clauses = [];
  const params = [];
  appendContainsClause({
    clauses,
    params,
    columns: ['type', 'note'],
    contains,
  });
  appendDateClause({
    clauses,
    params,
    column: 'date',
    date,
    withinDays,
    today,
    tz,
  });

  const row = db
    .prepare(`
      SELECT id, date, type, duration_minutes, note
      FROM fitness_workouts
      WHERE 1=1 ${clauses.join(' ')}
      ORDER BY DATE(date) DESC, id DESC
      LIMIT 1
    `)
    .get(...params);

  return row ? { id: row.id, summary: workoutSummary(row) } : null;
}

function findRecentMeal({ contains, withinDays, date, today, tz } = {}) {
  const clauses = ['AND (mr.id IS NULL OR mr.deleted_at IS NULL)'];
  const params = [];
  if (columnExists(db, 'meal_plans', 'deleted_at')) {
    clauses.push('AND mp.deleted_at IS NULL');
  }
  appendContainsClause({
    clauses,
    params,
    columns: ['mp.type', 'mp.note', 'mr.title'],
    contains,
  });
  appendDateClause({
    clauses,
    params,
    column: 'mp.date',
    date,
    withinDays,
    today,
    tz,
  });

  const row = db
    .prepare(`
      SELECT mp.id, mp.date, mp.type, mp.note, mr.title AS recipe_title
      FROM meal_plans mp
      LEFT JOIN meal_recipes mr ON mp.recipe_id = mr.id
      WHERE 1=1 ${clauses.join(' ')}
      ORDER BY DATE(mp.date) DESC, mp.id DESC
      LIMIT 1
    `)
    .get(...params);

  return row ? { id: row.id, summary: mealSummary(row) } : null;
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

function executeQuery(payload) {
  switch (payload.module) {
    case 'tasks':
      return queryTasks(payload);
    case 'notes':
      return queryNotes(payload);
    case 'fitness':
      return queryFitness(payload);
    case 'finance':
      return queryFinance(payload);
    case 'meals':
      return queryMeals(payload);
    default:
      return { error: `Unknown module: ${payload.module}` };
  }
}

module.exports = {
  resolveDateRange,
  executeQuery,
  executeNotesSemantic,
  findRecentTransaction,
  findRecentTask,
  findRecentWorkout,
  findRecentMeal,
  queryTasks,
  queryNotes,
  queryFitness,
  queryFinance,
  queryMeals,
};
