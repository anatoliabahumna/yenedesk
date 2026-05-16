const db = require('../../database');

function today() {
  return new Date().toISOString().slice(0, 10);
}

function findOrCreateCategory(name, kind) {
  const normalized = String(name || (kind === 'income' ? 'Income' : 'General')).trim();
  const existing = db.prepare('SELECT id FROM finance_categories WHERE LOWER(name) = LOWER(?) AND kind = ?').get(normalized, kind);
  if (existing) return existing.id;
  return db.prepare('INSERT INTO finance_categories (name, kind) VALUES (?, ?)').run(normalized, kind).lastInsertRowid;
}

function executeParsedCommand(parsed) {
  if (!parsed?.intent || !parsed.draft) return null;

  if (parsed.intent === 'navigation') {
    return { intent: parsed.intent, route: parsed.route || parsed.draft.navigation?.route || '/', id: null };
  }

  if (parsed.draft.setting) {
    const setting = parsed.draft.setting;
    if (setting.theme) {
      return { intent: 'setting', route: null, id: null, clientAction: { type: 'theme', value: setting.theme } };
    }
    if (setting.density) {
      return { intent: 'setting', route: null, id: null, clientAction: { type: 'density', value: setting.density } };
    }
  }

  const results = [];

  if (parsed.draft.task) {
    const task = parsed.draft.task;
    const result = db.prepare(`
      INSERT INTO tasks (content, type, due_date, created_at, updated_at)
      VALUES (?, ?, ?, datetime('now'), datetime('now'))
    `).run(task.content, task.type || 'general', task.due_date || null);
    results.push({ intent: 'task', route: '/tasks', id: result.lastInsertRowid });
  }

  if (parsed.draft.note) {
    const note = parsed.draft.note;
    const result = db.prepare(`
      INSERT INTO notes (title, content, content_text, kind, journal_date, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(note.title, note.content || '', note.content || '', note.kind || 'note', note.kind === 'journal' ? today() : null);
    results.push({ intent: note.kind === 'journal' ? 'journal' : 'note', route: '/notes', id: result.lastInsertRowid });
  }

  if (parsed.draft.transaction) {
    const transaction = parsed.draft.transaction;
    const categoryId = findOrCreateCategory(transaction.category, transaction.kind || 'expense');
    const result = db.prepare(`
      INSERT INTO finance_transactions (category_id, amount, date, note, created_at, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(categoryId, transaction.amount, transaction.date || today(), transaction.note || '');
    results.push({ intent: 'finance', route: '/finance', id: result.lastInsertRowid });
  }

  if (parsed.draft.workout) {
    const workout = parsed.draft.workout;
    const result = db.prepare(`
      INSERT INTO fitness_workouts (date, type, duration_minutes, calories_burned, steps, note)
      VALUES (?, ?, ?, 0, 0, '')
    `).run(workout.date || today(), workout.type || 'General', workout.duration_minutes || 0);
    results.push({ intent: 'fitness', route: '/fitness', id: result.lastInsertRowid });
  }

  if (parsed.draft.meal) {
    const meal = parsed.draft.meal;
    const result = db.prepare(`
      INSERT INTO meal_plans (date, type, recipe_id, note)
      VALUES (?, ?, NULL, ?)
    `).run(meal.date || today(), meal.type || 'dinner', meal.note || '');
    results.push({ intent: 'meal', route: '/meals', id: result.lastInsertRowid });
  }

  if (!results.length) return null;
  if (results.length === 1) return results[0];
  return {
    intent: parsed.intent,
    route: results[0].route,
    id: null,
    results,
  };
}

module.exports = { executeParsedCommand };
