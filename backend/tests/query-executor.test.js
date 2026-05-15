const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function clearBackendModules() {
  for (const key of Object.keys(require.cache)) {
    if (key.includes(`${path.sep}backend${path.sep}`)) {
      delete require.cache[key];
    }
  }
}

function cleanupDatabaseFiles(dbPath) {
  for (const suffix of ['', '-shm', '-wal']) {
    try {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    } catch {}
  }
}

function loadTestContext() {
  const dbPath = path.join(
    os.tmpdir(),
    `yenedesk-query-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
  );
  const originalTimezone = process.env.TZ;

  process.env.DATABASE_PATH = dbPath;

  clearBackendModules();

  const db = require('../database');
  const {
    resolveDateRange,
    executeQuery,
    queryTasks,
    queryNotes,
    queryFitness,
    queryFinance,
    queryMeals,
  } = require('../lib/integrations/query-executor');

  return {
    db,
    dbPath,
    resolveDateRange,
    executeQuery,
    queryTasks,
    queryNotes,
    queryFitness,
    queryFinance,
    queryMeals,
    teardown() {
      db.close();
      cleanupDatabaseFiles(dbPath);
      delete process.env.DATABASE_PATH;
      if (originalTimezone === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = originalTimezone;
      }
    },
  };
}

function withMockedNow(isoString, run) {
  const RealDate = Date;
  const fixedTime = new RealDate(isoString).getTime();

  global.Date = class MockDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static now() {
      return fixedTime;
    }
  };

  try {
    run();
  } finally {
    global.Date = RealDate;
  }
}

// ---------------------------------------------------------------------------
// resolveDateRange tests
// ---------------------------------------------------------------------------

test('resolveDateRange returns same start and end for today', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('today');
    assert.ok(range.start);
    assert.ok(range.end);
    // Today should be a valid date string
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(range.start));
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange computes today from the saved user timezone', () => {
  const ctx = loadTestContext();
  try {
    process.env.TZ = 'UTC';
    ctx.db
      .prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, datetime('now'))`,
      )
      .run('user.timezone', 'Asia/Tokyo');

    withMockedNow('2025-01-01T15:30:00.000Z', () => {
      assert.deepEqual(ctx.resolveDateRange('today'), {
        start: '2025-01-02',
        end: '2025-01-02',
      });
    });
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange returns same start and end for yesterday', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('yesterday');
    assert.ok(range.start);
    assert.equal(range.start, range.end);
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange returns same start and end for tomorrow', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('tomorrow');
    assert.ok(range.start);
    assert.equal(range.start, range.end);
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange returns week range for this_week', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('this_week');
    assert.ok(range.start);
    assert.ok(range.end);
    assert.ok(range.start <= range.end);
    // Monday to Sunday = 6 day difference
    const start = new Date(range.start);
    const end = new Date(range.end);
    const diff = (end - start) / (1000 * 60 * 60 * 24);
    assert.equal(diff, 6);
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange returns month range for this_month', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('this_month');
    assert.ok(range.start);
    assert.ok(range.end);
    // Start should be first of month
    assert.ok(range.start.endsWith('-01'));
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange returns nulls for all', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('all');
    assert.equal(range.start, null);
    assert.equal(range.end, null);
  } finally {
    ctx.teardown();
  }
});

// ---------------------------------------------------------------------------
// queryTasks tests
// ---------------------------------------------------------------------------

test('queryTasks returns empty results when no tasks exist', () => {
  const ctx = loadTestContext();
  try {
    const result = ctx.queryTasks({ period: 'all' });
    assert.equal(result.total, 0);
    assert.equal(result.completed, 0);
    assert.equal(result.pending, 0);
    assert.deepEqual(result.items, []);
  } finally {
    ctx.teardown();
  }
});

test('queryTasks returns seeded tasks', () => {
  const ctx = loadTestContext();
  try {
    ctx.db.prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)").run('Task 1', 'general', 0);
    ctx.db.prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)").run('Task 2', 'focus', 1);
    ctx.db.prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)").run('Task 3', 'reminder', 0);

    const result = ctx.queryTasks({ period: 'all' });
    assert.equal(result.total, 3);
    assert.equal(result.completed, 1);
    assert.equal(result.pending, 2);
  } finally {
    ctx.teardown();
  }
});

test('queryTasks excludes soft-deleted tasks', () => {
  const ctx = loadTestContext();
  try {
    ctx.db.prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)").run('Visible task', 'general', 0);
    ctx.db.prepare("INSERT INTO tasks (content, type, is_completed, deleted_at) VALUES (?, ?, ?, datetime('now'))").run('Deleted task', 'general', 0);

    const result = ctx.queryTasks({ period: 'all' });
    assert.equal(result.total, 1);
    assert.equal(result.items[0].content, 'Visible task');
  } finally {
    ctx.teardown();
  }
});

test('queryTasks filters by type', () => {
  const ctx = loadTestContext();
  try {
    ctx.db.prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)").run('Task A', 'general', 0);
    ctx.db.prepare("INSERT INTO tasks (content, type, is_completed) VALUES (?, ?, ?)").run('Task B', 'focus', 0);

    const result = ctx.queryTasks({ period: 'all', filter: 'focus' });
    assert.equal(result.total, 1);
    assert.equal(result.items[0].content, 'Task B');
  } finally {
    ctx.teardown();
  }
});

test('queryTasks matches reminder keywords and uses due_date for tomorrow filtering', () => {
  const ctx = loadTestContext();
  try {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(8, 0, 0, 0);

    ctx.db
      .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
      .run('Doctor appointment', 'reminder', tomorrow.toISOString(), 0);

    ctx.db
      .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
      .run('Buy groceries', 'general', null, 0);

    const result = ctx.queryTasks({ period: 'tomorrow', filter: 'doctor' });
    assert.equal(result.total, 1);
    assert.equal(result.items[0].content, 'Doctor appointment');
  } finally {
    ctx.teardown();
  }
});

// ---------------------------------------------------------------------------
// queryNotes tests
// ---------------------------------------------------------------------------

test('queryNotes returns empty results when no notes exist', () => {
  const ctx = loadTestContext();
  try {
    const result = ctx.queryNotes({ period: 'all' });
    assert.equal(result.total, 0);
    assert.deepEqual(result.items, []);
  } finally {
    ctx.teardown();
  }
});

test('queryNotes returns seeded notes', () => {
  const ctx = loadTestContext();
  try {
    ctx.db.prepare("INSERT INTO notes (title, content, kind) VALUES (?, ?, ?)").run('Note 1', 'Content 1', 'note');
    ctx.db.prepare("INSERT INTO notes (title, content, kind) VALUES (?, ?, ?)").run('Journal 1', 'Content 2', 'journal');

    const result = ctx.queryNotes({ period: 'all' });
    assert.equal(result.total, 2);
  } finally {
    ctx.teardown();
  }
});

test('queryNotes filters by kind', () => {
  const ctx = loadTestContext();
  try {
    ctx.db.prepare("INSERT INTO notes (title, content, kind) VALUES (?, ?, ?)").run('Note 1', 'Content 1', 'note');
    ctx.db.prepare("INSERT INTO notes (title, content, kind) VALUES (?, ?, ?)").run('Journal 1', 'Content 2', 'journal');

    const result = ctx.queryNotes({ period: 'all', filter: 'journal' });
    assert.equal(result.total, 1);
    assert.equal(result.items[0].kind, 'journal');
  } finally {
    ctx.teardown();
  }
});

test('queryNotes excludes soft-deleted notes', () => {
  const ctx = loadTestContext();
  try {
    ctx.db.prepare("INSERT INTO notes (title, content, kind) VALUES (?, ?, ?)").run('Visible note', 'Content', 'note');
    ctx.db.prepare("INSERT INTO notes (title, content, kind, deleted_at) VALUES (?, ?, ?, datetime('now'))").run('Deleted note', 'Content', 'note');

    const result = ctx.queryNotes({ period: 'all' });
    assert.equal(result.total, 1);
    assert.equal(result.items[0].title, 'Visible note');
  } finally {
    ctx.teardown();
  }
});

// ---------------------------------------------------------------------------
// queryFitness tests
// ---------------------------------------------------------------------------

test('queryFitness returns zero stats when no workouts exist', () => {
  const ctx = loadTestContext();
  try {
    const result = ctx.queryFitness({ period: 'all' });
    assert.equal(result.totalWorkouts, 0);
    assert.equal(result.totalDuration, 0);
    assert.equal(result.totalCalories, 0);
    assert.equal(result.totalSteps, 0);
    assert.deepEqual(result.workouts, []);
  } finally {
    ctx.teardown();
  }
});

test('queryFitness aggregates workout data', () => {
  const ctx = loadTestContext();
  try {
    const today = new Date().toISOString().split('T')[0];
    ctx.db.prepare(
      "INSERT INTO fitness_workouts (date, type, duration_minutes, calories_burned, steps, note) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(today, 'Running', 30, 300, 5000, 'Morning run');
    ctx.db.prepare(
      "INSERT INTO fitness_workouts (date, type, duration_minutes, calories_burned, steps, note) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(today, 'Gym', 60, 500, 0, 'Weights');

    const result = ctx.queryFitness({ period: 'all' });
    assert.equal(result.totalWorkouts, 2);
    assert.equal(result.totalDuration, 90);
    assert.equal(result.totalCalories, 800);
    assert.equal(result.totalSteps, 5000);
    assert.equal(result.workouts.length, 2);
  } finally {
    ctx.teardown();
  }
});

// ---------------------------------------------------------------------------
// queryFinance tests
// ---------------------------------------------------------------------------

test('queryFinance returns zero totals when no transactions exist', () => {
  const ctx = loadTestContext();
  try {
    const result = ctx.queryFinance({ period: 'all' });
    assert.equal(result.totalIncome, 0);
    assert.equal(result.totalExpense, 0);
    assert.equal(result.net, 0);
    assert.deepEqual(result.byCategory, []);
  } finally {
    ctx.teardown();
  }
});

test('queryFinance aggregates income and expenses', () => {
  const ctx = loadTestContext();
  try {
    const today = new Date().toISOString().split('T')[0];

    const cat1 = ctx.db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Salary', 'income');
    const cat2 = ctx.db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Food', 'expense');

    ctx.db.prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)").run(cat1.lastInsertRowid, 2000, today, 'Monthly salary');
    ctx.db.prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)").run(cat2.lastInsertRowid, 150, today, 'Groceries');
    ctx.db.prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)").run(cat2.lastInsertRowid, 50, today, 'Snacks');

    const result = ctx.queryFinance({ period: 'all' });
    assert.equal(result.totalIncome, 2000);
    assert.equal(result.totalExpense, 200);
    assert.equal(result.net, 1800);
    assert.equal(result.byCategory.length, 2);
  } finally {
    ctx.teardown();
  }
});

test('queryFinance excludes soft-deleted transactions', () => {
  const ctx = loadTestContext();
  try {
    const today = new Date().toISOString().split('T')[0];
    const category = ctx.db
      .prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)")
      .run('Food', 'expense');

    ctx.db
      .prepare(
        "INSERT INTO finance_transactions (category_id, amount, date, note, deleted_at) VALUES (?, ?, ?, ?, datetime('now'))",
      )
      .run(category.lastInsertRowid, 100, today, 'Deleted lunch');

    const result = ctx.queryFinance({ period: 'all' });
    assert.equal(result.totalExpense, 0);
    assert.deepEqual(result.byCategory, []);
  } finally {
    ctx.teardown();
  }
});

test('queryFinance filters by category name', () => {
  const ctx = loadTestContext();
  try {
    const today = new Date().toISOString().split('T')[0];

    const cat1 = ctx.db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Food', 'expense');
    const cat2 = ctx.db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Transport', 'expense');

    ctx.db.prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)").run(cat1.lastInsertRowid, 100, today, '');
    ctx.db.prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)").run(cat2.lastInsertRowid, 50, today, '');

    const result = ctx.queryFinance({ period: 'all', filter: 'food' });
    assert.equal(result.byCategory.length, 1);
    assert.equal(result.byCategory[0].name, 'Food');
  } finally {
    ctx.teardown();
  }
});

// ---------------------------------------------------------------------------
// queryMeals tests
// ---------------------------------------------------------------------------

test('queryMeals returns empty results when no meals exist', () => {
  const ctx = loadTestContext();
  try {
    const result = ctx.queryMeals({ period: 'all' });
    assert.equal(result.total, 0);
    assert.deepEqual(result.plans, []);
  } finally {
    ctx.teardown();
  }
});

test('queryMeals returns seeded meals', () => {
  const ctx = loadTestContext();
  try {
    const today = new Date().toISOString().split('T')[0];
    ctx.db.prepare("INSERT INTO meal_plans (date, type, note) VALUES (?, ?, ?)").run(today, 'lunch', 'Chicken salad');
    ctx.db.prepare("INSERT INTO meal_plans (date, type, note) VALUES (?, ?, ?)").run(today, 'dinner', 'Pasta');

    const result = ctx.queryMeals({ period: 'all' });
    assert.equal(result.total, 2);
  } finally {
    ctx.teardown();
  }
});

test('queryMeals excludes plans linked to soft-deleted recipes', () => {
  const ctx = loadTestContext();
  try {
    const today = new Date().toISOString().split('T')[0];
    const visible = ctx.db.prepare("INSERT INTO meal_recipes (title) VALUES (?)").run('Visible recipe');
    const deleted = ctx.db.prepare("INSERT INTO meal_recipes (title, deleted_at) VALUES (?, datetime('now'))").run('Deleted recipe');

    ctx.db.prepare("INSERT INTO meal_plans (date, type, recipe_id, note) VALUES (?, ?, ?, ?)").run(today, 'lunch', visible.lastInsertRowid, '');
    ctx.db.prepare("INSERT INTO meal_plans (date, type, recipe_id, note) VALUES (?, ?, ?, ?)").run(today, 'dinner', deleted.lastInsertRowid, '');

    const result = ctx.queryMeals({ period: 'all' });
    assert.equal(result.total, 1);
    assert.equal(result.plans[0].recipe_title, 'Visible recipe');
  } finally {
    ctx.teardown();
  }
});

// ---------------------------------------------------------------------------
// executeQuery dispatcher tests
// ---------------------------------------------------------------------------

test('executeQuery dispatches to correct module', () => {
  const ctx = loadTestContext();
  try {
    const tasksResult = ctx.executeQuery({ module: 'tasks', period: 'all' });
    assert.ok('total' in tasksResult);
    assert.ok('pending' in tasksResult);

    const fitnessResult = ctx.executeQuery({ module: 'fitness', period: 'all' });
    assert.ok('totalWorkouts' in fitnessResult);

    const financeResult = ctx.executeQuery({ module: 'finance', period: 'all' });
    assert.ok('net' in financeResult);
  } finally {
    ctx.teardown();
  }
});

test('executeQuery returns error for unknown module', () => {
  const ctx = loadTestContext();
  try {
    const result = ctx.executeQuery({ module: 'unknown_module' });
    assert.ok(result.error);
    assert.ok(result.error.includes('Unknown module'));
  } finally {
    ctx.teardown();
  }
});
