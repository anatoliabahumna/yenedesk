const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const queryTool = require('../lib/ai/tools/query');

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
    } catch {
      // Cleanup should not hide the test result.
    }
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
  } = require('../lib/integrations/query-executor');

  return {
    db,
    dbPath,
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

const EMBED_CONFIG = Object.freeze({
  provider: 'openai',
  adapter: 'openai-compatible',
  baseURL: 'https://api.example.com/v1',
  model: 'text-embedding-3-small',
  apiKey: 'sk-test',
  apiKeyEnvName: 'OPENAI_API_KEY',
});

function sampleEmbedding(value) {
  return Array.from({ length: 1536 }, () => value);
}

// ---------------------------------------------------------------------------
// resolveDateRange tests
// ---------------------------------------------------------------------------

test('resolveDateRange returns same start and end for today', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('today', { today: '2026-03-30' });
    assert.deepEqual(range, { start: '2026-03-30', end: '2026-03-30' });
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange uses caller-provided timezone date context', () => {
  const ctx = loadTestContext();
  try {
    process.env.TZ = 'UTC';
    assert.deepEqual(ctx.resolveDateRange('today', {
      tz: 'Asia/Tokyo',
      today: '2025-01-02',
    }), {
      start: '2025-01-02',
      end: '2025-01-02',
    });
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange returns same start and end for yesterday', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('yesterday', { today: '2026-03-30' });
    assert.ok(range.start);
    assert.equal(range.start, range.end);
    assert.equal(range.start, '2026-03-29');
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange returns same start and end for tomorrow', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('tomorrow', { today: '2026-03-30' });
    assert.ok(range.start);
    assert.equal(range.start, range.end);
    assert.equal(range.start, '2026-03-31');
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange returns week range for this_week', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('this_week', { today: '2026-04-01' });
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
    const range = ctx.resolveDateRange('this_month', { today: '2026-02-14' });
    assert.ok(range.start);
    assert.ok(range.end);
    assert.deepEqual(range, { start: '2026-02-01', end: '2026-02-28' });
  } finally {
    ctx.teardown();
  }
});

test('resolveDateRange returns nulls for all', () => {
  const ctx = loadTestContext();
  try {
    const range = ctx.resolveDateRange('all', { today: '2026-03-30' });
    assert.equal(range.start, null);
    assert.equal(range.end, null);
  } finally {
    ctx.teardown();
  }
});

test('query_data tool schema accepts explicit start and end dates', () => {
  const result = queryTool.zodSchema.safeParse({
    module: 'tasks',
    period: 'all',
    start_date: '2026-04-01',
    end_date: '2026-04-30',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.start_date, '2026-04-01');
  assert.equal(result.data.end_date, '2026-04-30');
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

test('queryTasks trims content to 200 characters and projects narrow columns', () => {
  const ctx = loadTestContext();
  try {
    const longContent = 'x'.repeat(260);
    ctx.db
      .prepare("INSERT INTO tasks (content, type, is_completed, recurrence_rule) VALUES (?, ?, ?, ?)")
      .run(longContent, 'general', 0, 'weekdays@08:30');

    const result = ctx.queryTasks({ period: 'all' });

    assert.equal(result.items[0].content.length, 200);
    assert.equal(result.items[0].type, 'general');
    assert.equal(result.items[0].recurrence_rule, 'weekdays@08:30');
    assert.equal(Object.prototype.hasOwnProperty.call(result.items[0], 'created_at'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(result.items[0], 'deleted_at'), false);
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
    ctx.db
      .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
      .run('Doctor appointment', 'reminder', '2026-03-31T08:00:00.000Z', 0);

    ctx.db
      .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
      .run('Buy groceries', 'general', null, 0);

    const result = ctx.queryTasks({ period: 'tomorrow', filter: 'doctor', today: '2026-03-30' });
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

test('queryNotes returns content_preview without full content by default', () => {
  const ctx = loadTestContext();
  try {
    const body = 'Preview text '.repeat(40);
    ctx.db
      .prepare("INSERT INTO notes (title, content, content_text, kind) VALUES (?, ?, ?, ?)")
      .run('Preview note', `<p>${body}</p>`, body, 'note');

    const result = ctx.queryNotes({ period: 'all' });

    assert.equal(result.total, 1);
    assert.equal(Object.prototype.hasOwnProperty.call(result.items[0], 'content'), false);
    assert.equal(result.items[0].content_preview, body.slice(0, 240));
  } finally {
    ctx.teardown();
  }
});

test('queryNotes payload size drops by at least 90 percent for large notes', () => {
  const ctx = loadTestContext();
  try {
    const largeBody = 'a'.repeat(4096);
    const insert = ctx.db.prepare("INSERT INTO notes (title, content, content_text, kind) VALUES (?, ?, ?, ?)");
    for (let i = 0; i < 10; i += 1) {
      insert.run(`Large note ${i}`, `<p>${largeBody}</p>`, largeBody, 'note');
    }

    const fullPayload = JSON.stringify(ctx.queryNotes({ period: 'all', include_content_full: true }));
    const previewPayload = JSON.stringify(ctx.queryNotes({ period: 'all' }));

    assert.ok(previewPayload.length <= fullPayload.length * 0.1);
  } finally {
    ctx.teardown();
  }
});

test('executeNotesSemantic returns semantic_disabled when sqlite-vec is unavailable', async () => {
  const ctx = loadTestContext();
  try {
    const result = await ctx.executeNotesSemantic(
      { query: 'project memory' },
      { db: { isSemanticEnabled: () => false } },
    );

    assert.deepEqual(result, { error: 'semantic_disabled' });
  } finally {
    ctx.teardown();
  }
});

test('executeNotesSemantic embeds a query and returns ordered narrow note rows', async () => {
  const ctx = loadTestContext();
  try {
    const insertNote = ctx.db.prepare(`
      INSERT INTO notes (title, content, content_text, kind, created_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const far = insertNote.run(
      'Far note',
      '<p>archive policy</p>',
      'archive policy '.repeat(40),
      'note',
      '2026-03-01T10:00:00.000Z',
      null,
    ).lastInsertRowid;
    const middle = insertNote.run(
      'Middle note',
      '<p>roadmap beta</p>',
      'roadmap beta',
      'note',
      '2026-03-02T10:00:00.000Z',
      null,
    ).lastInsertRowid;
    const near = insertNote.run(
      'Near note',
      '<p>semantic project alpha</p>',
      'semantic project alpha',
      'journal',
      '2026-03-03T10:00:00.000Z',
      null,
    ).lastInsertRowid;
    const deleted = insertNote.run(
      'Deleted exact note',
      '<p>deleted semantic project</p>',
      'deleted semantic project',
      'note',
      '2026-03-04T10:00:00.000Z',
      '2026-03-05T10:00:00.000Z',
    ).lastInsertRowid;

    const insertVector = ctx.db.prepare('INSERT INTO notes_vec (note_id, embedding) VALUES (?, ?)');
    insertVector.run(BigInt(far), JSON.stringify(sampleEmbedding(0.1)));
    insertVector.run(BigInt(middle), JSON.stringify(sampleEmbedding(0.5)));
    insertVector.run(BigInt(near), JSON.stringify(sampleEmbedding(1)));
    insertVector.run(BigInt(deleted), JSON.stringify(sampleEmbedding(0.9)));

    const calls = [];
    const result = await ctx.executeNotesSemantic({
      query: 'semantic project',
      top_k: 4,
    }, {
      chatComplete: async (request, options) => {
        calls.push({ request, options });
        return { embedding: sampleEmbedding(0.9) };
      },
      config: EMBED_CONFIG,
      requestId: 'semantic-test',
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].request.purpose, 'embed');
    assert.equal(calls[0].request.input, 'semantic project');
    assert.equal(calls[0].options.callPurpose, 'embed');
    assert.equal(result.total, 3);
    assert.deepEqual(result.items.map((item) => item.title), ['Near note', 'Middle note', 'Far note']);
    assert.equal(result.items[0].kind, 'journal');
    assert.equal(result.items[0].content_preview, 'semantic project alpha');
    assert.equal(Object.prototype.hasOwnProperty.call(result.items[0], 'content'), false);
    assert.equal(typeof result.items[0].distance, 'number');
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

test('queryMeals excludes soft-deleted meal plans', () => {
  const ctx = loadTestContext();
  try {
    ctx.db.prepare("INSERT INTO meal_plans (date, type, note) VALUES (?, ?, ?)").run('2026-05-14', 'lunch', 'Visible soup');
    ctx.db
      .prepare("INSERT INTO meal_plans (date, type, note, deleted_at) VALUES (?, ?, ?, datetime('now'))")
      .run('2026-05-14', 'dinner', 'Deleted pasta');

    const result = ctx.queryMeals({ period: 'all' });

    assert.equal(result.total, 1);
    assert.equal(result.plans[0].note, 'Visible soup');
  } finally {
    ctx.teardown();
  }
});

// ---------------------------------------------------------------------------
// findRecent* helper tests
// ---------------------------------------------------------------------------

test('findRecentTask returns the newest matching active task', () => {
  const ctx = loadTestContext();
  try {
    ctx.db
      .prepare("INSERT INTO tasks (content, type, due_date, created_at, deleted_at) VALUES (?, ?, ?, ?, ?)")
      .run('Send report draft', 'general', '2026-05-10', '2026-05-09T08:00:00.000Z', null);
    const newest = ctx.db
      .prepare("INSERT INTO tasks (content, type, due_date, created_at, deleted_at) VALUES (?, ?, ?, ?, ?)")
      .run('Send report final', 'focus', '2026-05-14', '2026-05-12T08:00:00.000Z', null);
    ctx.db
      .prepare("INSERT INTO tasks (content, type, due_date, created_at, deleted_at) VALUES (?, ?, ?, ?, datetime('now'))")
      .run('Send report deleted', 'focus', '2026-05-15', '2026-05-13T08:00:00.000Z');

    const result = ctx.findRecentTask({
      contains: 'REPORT',
      withinDays: 7,
      today: '2026-05-15',
    });

    assert.equal(result.id, newest.lastInsertRowid);
    assert.match(result.summary, /Send report final/);
    assert.equal(ctx.findRecentTask({ contains: 'missing' }), null);
  } finally {
    ctx.teardown();
  }
});

test('findRecentTransaction returns the newest matching active transaction', () => {
  const ctx = loadTestContext();
  try {
    const food = ctx.db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Food', 'expense');
    const travel = ctx.db.prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)").run('Travel', 'expense');
    ctx.db
      .prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)")
      .run(food.lastInsertRowid, 12, '2026-05-10', 'lunch');
    const newest = ctx.db
      .prepare("INSERT INTO finance_transactions (category_id, amount, date, note) VALUES (?, ?, ?, ?)")
      .run(food.lastInsertRowid, 18.5, '2026-05-14', 'team lunch');
    ctx.db
      .prepare("INSERT INTO finance_transactions (category_id, amount, date, note, deleted_at) VALUES (?, ?, ?, ?, datetime('now'))")
      .run(travel.lastInsertRowid, 90, '2026-05-15', 'lunch train');

    const result = ctx.findRecentTransaction({
      contains: 'lunch',
      withinDays: 10,
      today: '2026-05-15',
    });

    assert.equal(result.id, newest.lastInsertRowid);
    assert.match(result.summary, /Food/);
    assert.match(result.summary, /18\.5/);
  } finally {
    ctx.teardown();
  }
});

test('findRecentWorkout returns the newest matching workout within the window', () => {
  const ctx = loadTestContext();
  try {
    ctx.db
      .prepare("INSERT INTO fitness_workouts (date, type, duration_minutes, note) VALUES (?, ?, ?, ?)")
      .run('2026-05-01', 'Running', 20, 'trail intervals');
    const newest = ctx.db
      .prepare("INSERT INTO fitness_workouts (date, type, duration_minutes, note) VALUES (?, ?, ?, ?)")
      .run('2026-05-14', 'Running', 35, 'trail tempo');

    const result = ctx.findRecentWorkout({
      contains: 'trail',
      withinDays: 3,
      today: '2026-05-15',
    });

    assert.equal(result.id, newest.lastInsertRowid);
    assert.match(result.summary, /35 min/);
    assert.equal(ctx.findRecentWorkout({ contains: 'trail', withinDays: 1, today: '2026-05-16' }), null);
  } finally {
    ctx.teardown();
  }
});

test('findRecentMeal returns the newest matching plan and ignores deleted recipes', () => {
  const ctx = loadTestContext();
  try {
    const visibleRecipe = ctx.db.prepare("INSERT INTO meal_recipes (title) VALUES (?)").run('Lentil Soup');
    const deletedRecipe = ctx.db.prepare("INSERT INTO meal_recipes (title, deleted_at) VALUES (?, datetime('now'))").run('Deleted Soup');
    const newest = ctx.db
      .prepare("INSERT INTO meal_plans (date, type, recipe_id, note) VALUES (?, ?, ?, ?)")
      .run('2026-05-14', 'lunch', visibleRecipe.lastInsertRowid, 'soup with bread');
    ctx.db
      .prepare("INSERT INTO meal_plans (date, type, recipe_id, note) VALUES (?, ?, ?, ?)")
      .run('2026-05-15', 'dinner', deletedRecipe.lastInsertRowid, 'soup hidden');

    const result = ctx.findRecentMeal({
      contains: 'soup',
      withinDays: 7,
      today: '2026-05-15',
    });

    assert.equal(result.id, newest.lastInsertRowid);
    assert.match(result.summary, /Lentil Soup/);
  } finally {
    ctx.teardown();
  }
});

test('executeQuery uses caller supplied today for timezone-shifted task dates', () => {
  const ctx = loadTestContext();
  try {
    ctx.db
      .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
      .run('Tokyo morning reminder', 'reminder', '2025-01-02T08:00:00.000Z', 0);

    const utcResult = ctx.executeQuery({
      module: 'tasks',
      period: 'today',
      today: '2025-01-01',
      tz: 'UTC',
    });
    const tokyoResult = ctx.executeQuery({
      module: 'tasks',
      period: 'today',
      today: '2025-01-02',
      tz: 'Asia/Tokyo',
    });

    assert.equal(utcResult.total, 0);
    assert.equal(tokyoResult.total, 1);
    assert.equal(tokyoResult.items[0].content, 'Tokyo morning reminder');
  } finally {
    ctx.teardown();
  }
});

test('executeQuery start_date and end_date override period', () => {
  const ctx = loadTestContext();
  try {
    ctx.db
      .prepare("INSERT INTO tasks (content, type, due_date, is_completed) VALUES (?, ?, ?, ?)")
      .run('Custom range task', 'general', '2026-04-15T09:00:00.000Z', 0);

    const result = ctx.executeQuery({
      module: 'tasks',
      period: 'today',
      start_date: '2026-04-15',
      end_date: '2026-04-15',
      today: '2026-03-30',
    });

    assert.equal(result.total, 1);
    assert.equal(result.items[0].content, 'Custom range task');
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
