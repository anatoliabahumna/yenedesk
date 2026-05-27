const db = require('../../database');
const { sanitizeNoteHtml } = require('../sanitize');
const crypto = require('node:crypto');
const { htmlToText } = require('../html-to-text');
const { scheduleEmbedNote } = require('../ai/embed');
const { parseUserDate } = require('../datetime');
const { ingestionActionSchema } = require('../../validators/inbox');

function normalizeTag(tag) {
  return String(tag || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 50);
}

function normalizeActionDate(value) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value).trim())) return String(value).trim();
  const parsed = parseUserDate(String(value), {
    reference: new Date(),
    timezone: process.env.TZ || 'UTC',
  });
  return parsed || String(value);
}

function safeJsonParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function mapIngestion(row) {
  if (!row) return null;

  return {
    ...row,
    draft_actions: safeJsonParse(row.draft_actions_json, []),
  };
}

function getIngestionById(id) {
  const row = db.prepare('SELECT * FROM message_ingestions WHERE id = ?').get(id);
  return mapIngestion(row);
}

function getIngestionByProviderMessage({ provider, providerChatId, providerMessageId }) {
  const row = db
    .prepare(
      `
        SELECT * FROM message_ingestions
        WHERE provider = ? AND provider_chat_id = ? AND provider_message_id = ?
      `,
    )
    .get(provider, providerChatId, providerMessageId);

  return mapIngestion(row);
}

function listIngestions({ statuses = [], limit = 20 } = {}) {
  const normalizedLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
  const normalizedStatuses = Array.isArray(statuses)
    ? statuses.filter(Boolean).map((status) => String(status).trim())
    : [];

  let query = 'SELECT * FROM message_ingestions';
  const params = [];

  if (normalizedStatuses.length) {
    const placeholders = normalizedStatuses.map(() => '?').join(', ');
    query += ` WHERE status IN (${placeholders})`;
    params.push(...normalizedStatuses);
  }

  query += ' ORDER BY created_at DESC, id DESC LIMIT ?';
  params.push(normalizedLimit);

  const rows = db.prepare(query).all(...params);
  return rows.map(mapIngestion);
}

function createIngestion({
  provider,
  providerUserId,
  providerChatId,
  providerMessageId,
  rawText,
  draftActions,
  status = 'pending',
  errorMessage = null,
}) {
  const existing = getIngestionByProviderMessage({
    provider,
    providerChatId,
    providerMessageId,
  });

  if (existing) return existing;

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  const result = db
    .prepare(
      `
        INSERT INTO message_ingestions (
          provider,
          provider_user_id,
          provider_chat_id,
          provider_message_id,
          raw_text,
          draft_actions_json,
          status,
          error_message,
          expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      provider,
      String(providerUserId),
      String(providerChatId),
      String(providerMessageId),
      rawText,
      JSON.stringify(draftActions || []),
      status,
      errorMessage,
      expiresAt,
    );

  return getIngestionById(result.lastInsertRowid);
}

function updateIngestionFields(id, fields) {
  const nextFields = [];
  const values = [];

  if (fields.status !== undefined) {
    nextFields.push('status = ?');
    values.push(fields.status);
  }

  if (fields.preview_message_id !== undefined) {
    nextFields.push('preview_message_id = ?');
    values.push(fields.preview_message_id);
  }

  if (fields.error_message !== undefined) {
    nextFields.push('error_message = ?');
    values.push(fields.error_message);
  }

  if (fields.applied_at !== undefined) {
    nextFields.push('applied_at = ?');
    values.push(fields.applied_at);
  }

  if (!nextFields.length) return getIngestionById(id);

  db.prepare(`UPDATE message_ingestions SET ${nextFields.join(', ')} WHERE id = ?`).run(
    ...values,
    id,
  );

  return getIngestionById(id);
}

function setPreviewMessageId(id, previewMessageId) {
  return updateIngestionFields(id, { preview_message_id: String(previewMessageId) });
}

function markIngestionStatus(id, status, errorMessage = undefined) {
  return updateIngestionFields(id, {
    status,
    error_message: errorMessage,
    applied_at: status === 'applied' ? new Date().toISOString() : undefined,
  });
}

function isExpired(ingestion) {
  if (!ingestion?.expires_at) return false;
  return new Date(ingestion.expires_at).getTime() < Date.now();
}

function replaceDraftActions(id, draftActions) {
  db.prepare('UPDATE message_ingestions SET draft_actions_json = ? WHERE id = ?').run(
    JSON.stringify(draftActions || []),
    id,
  );

  return getIngestionById(id);
}

// ---------------------------------------------------------------------------
// Finance helper: find or create a category by name (case-insensitive)
// ---------------------------------------------------------------------------

const CATEGORY_SYNONYMS = Object.freeze({
  food: ['groceries'],
  groceries: ['food'],
  transit: ['transport'],
  transport: ['transit'],
});

function categorySearchTerms(name) {
  const normalized = String(name || '').trim().toLowerCase();
  if (!normalized) return [];
  return [...new Set([normalized, ...(CATEGORY_SYNONYMS[normalized] || [])])];
}

function findRecentCategoryByHint(name, kind) {
  const terms = categorySearchTerms(name);
  if (!terms.length) return null;

  const matches = new Map();
  const stmt = db.prepare(`
    SELECT id, name
    FROM finance_categories
    WHERE kind = ?
      AND created_at >= datetime('now', '-30 days')
      AND LOWER(name) LIKE ?
    ORDER BY created_at DESC, id DESC
    LIMIT 2
  `);

  for (const term of terms) {
    for (const row of stmt.all(kind, `%${term}%`)) {
      matches.set(row.id, row);
    }
  }

  return matches.size === 1 ? [...matches.values()][0] : null;
}

function findOrCreateCategory(name, kind) {
  const fallbackName = kind === 'income' ? 'Income' : 'General';
  const normalizedName = String(name || fallbackName).trim() || fallbackName;
  const existing = db
    .prepare('SELECT id FROM finance_categories WHERE LOWER(name) = LOWER(?) AND kind = ?')
    .get(normalizedName, kind);

  if (existing) return existing.id;

  const recentMatch = findRecentCategoryByHint(normalizedName, kind);
  if (recentMatch) return recentMatch.id;

  const result = db
    .prepare('INSERT INTO finance_categories (name, kind) VALUES (?, ?)')
    .run(normalizedName, kind);

  return result.lastInsertRowid;
}

function validateDraftActions(actions) {
  const parsed = [];
  for (const action of actions || []) {
    const result = ingestionActionSchema.safeParse(action);
    if (!result.success) {
      const message = result.error.issues
        .map((issue) => `${issue.path.join('.') || 'action'}: ${issue.message}`)
        .join('; ');
      throw new Error(`Capture validation failed: ${message}`);
    }
    parsed.push(result.data);
  }
  return parsed;
}

function hasActionField(action, field) {
  return Object.prototype.hasOwnProperty.call(action, field);
}

function pushActionField(action, fields, values, field, value = action[field]) {
  if (!hasActionField(action, field)) return;
  fields.push(`${field} = ?`);
  values.push(value);
}

function requireChangedRow(result, label) {
  if (result.changes === 0) {
    throw new Error(`${label} target not found`);
  }
}

function addTaskSubtasks(parentId, subtasks) {
  const insert = db.prepare(`
    INSERT INTO tasks (content, type, parent_task_id, is_completed, created_at, updated_at)
    VALUES (?, 'general', ?, 0, datetime('now'), datetime('now'))
  `);
  for (const subtask of subtasks || []) {
    insert.run(subtask, parentId);
  }
}

function replaceNoteTags(noteId, tags) {
  const insertTag = db.prepare('INSERT OR IGNORE INTO note_tags (note_id, tag) VALUES (?, ?)');
  for (const tag of [...new Set((tags || []).map(normalizeTag).filter(Boolean))]) {
    insertTag.run(noteId, tag);
  }
}

const MODULE_SETTING_KEYS = Object.freeze({
  finance: 'modules.finance.enabled',
  fitness: 'modules.fitness.enabled',
  meal: 'modules.meal.enabled',
});

function enableModuleSetting(module) {
  const key = MODULE_SETTING_KEYS[module];
  if (!key) return null;

  const current = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  if (String(current?.value || '').trim().toLowerCase() === 'true') return null;

  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, 'true', datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value = 'true',
      updated_at = datetime('now')
  `).run(key);

  return module;
}

// ---------------------------------------------------------------------------
// Apply ingestion — transactionally insert records into the workspace
// ---------------------------------------------------------------------------

const applyIngestionTransaction = db.isPostgresDataBackend ? () => {
  throw new Error('Legacy SQLite ingestion application is unavailable for the Postgres data backend');
} : db.transaction((id) => {
  const row = db.prepare('SELECT * FROM message_ingestions WHERE id = ?').get(id);
  const ingestion = mapIngestion(row);

  if (!ingestion) {
    throw new Error('Ingestion not found');
  }

  if (ingestion.status !== 'pending') {
    throw new Error(`Ingestion is already ${ingestion.status}`);
  }

  db.prepare('UPDATE message_ingestions SET status = ? WHERE id = ?').run('confirmed', id);

  const created = {
    notes: [],
    tasks: [],
    workouts: [],
    transactions: [],
    meals: [],
  };
  const newlyEnabledModules = [];

  function noteEnabledModule(module) {
    const enabled = enableModuleSetting(module);
    if (enabled && !newlyEnabledModules.includes(enabled)) {
      newlyEnabledModules.push(enabled);
    }
  }

  const draftActions = validateDraftActions(ingestion.draft_actions);

  for (const action of draftActions) {
    // Notes and journals
    if (action.kind === 'note' || action.kind === 'journal') {
      const safeContent = sanitizeNoteHtml(action.content || '');
      const noteResult = db
        .prepare(`
          INSERT INTO notes (title, content, content_text, kind, created_at, updated_at)
          VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
        `)
        .run(action.title, safeContent, htmlToText(safeContent), action.kind);
      replaceNoteTags(noteResult.lastInsertRowid, action.tags || []);
      created.notes.push(
        db.prepare('SELECT * FROM notes WHERE id = ?').get(noteResult.lastInsertRowid),
      );
      continue;
    }

    // Reminders
    if (action.kind === 'reminder') {
      const recurrenceGroupId = action.recurrence_rule ? crypto.randomUUID() : null;
      const taskResult = db
        .prepare(
          `
            INSERT INTO tasks (
              content, type, due_date, is_completed, recurrence_rule, recurrence_group_id, parent_task_id, created_at, updated_at
            )
            VALUES (?, 'reminder', ?, 0, ?, ?, ?, datetime('now'), datetime('now'))
          `,
        )
        .run(
          action.content,
          normalizeActionDate(action.due_date),
          action.recurrence_rule || null,
          recurrenceGroupId,
          action.parent_task_id || null,
        );
      addTaskSubtasks(taskResult.lastInsertRowid, action.subtasks || []);
      created.tasks.push(
        db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskResult.lastInsertRowid),
      );
      continue;
    }

    // Workouts
    if (action.kind === 'workout') {
      const workoutResult = db
        .prepare(
          `INSERT INTO fitness_workouts (date, type, duration_minutes, calories_burned, steps, note)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          action.date,
          action.type || 'Gym',
          action.duration_minutes || 0,
          action.calories_burned || 0,
          action.steps || 0,
          action.note || '',
        );
      created.workouts.push(
        db.prepare('SELECT * FROM fitness_workouts WHERE id = ?').get(workoutResult.lastInsertRowid),
      );
      noteEnabledModule('fitness');
      continue;
    }

    // Expenses / income
    if (action.kind === 'expense') {
      const categoryId = findOrCreateCategory(
        action.category_name || action.category_hint,
        action.category_kind || 'expense',
      );
      const txnResult = db
        .prepare(
          `INSERT INTO finance_transactions (category_id, amount, date, note)
           VALUES (?, ?, ?, ?)`,
        )
        .run(categoryId, action.amount, action.date, action.note || '');
      if (action.recurrence_rule) {
        db.prepare(`
          INSERT INTO finance_recurring (
            category_id, amount, recurrence_rule, next_due_date, note, active, created_at, updated_at
          )
          VALUES (?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))
        `).run(categoryId, action.amount, action.recurrence_rule, action.date, action.note || '');
      }
      created.transactions.push(
        db.prepare('SELECT * FROM finance_transactions WHERE id = ?').get(txnResult.lastInsertRowid),
      );
      noteEnabledModule('finance');
      continue;
    }

    if (action.kind === 'budget') {
      const categoryId = findOrCreateCategory(action.category_name, 'expense');
      const month = action.month || new Date().toISOString().slice(0, 7);
      db.prepare(`
        INSERT INTO finance_budgets (category_id, month, amount, created_at, updated_at)
        VALUES (?, ?, ?, datetime('now'), datetime('now'))
        ON CONFLICT(category_id, month) DO UPDATE SET
          amount = excluded.amount,
          updated_at = datetime('now')
      `).run(categoryId, month, action.amount);
      noteEnabledModule('finance');
      continue;
    }

    if (action.kind === 'edit_task') {
      const fields = [];
      const values = [];
      pushActionField(action, fields, values, 'content');
      pushActionField(action, fields, values, 'type');
      pushActionField(action, fields, values, 'due_date', normalizeActionDate(action.due_date));
      pushActionField(action, fields, values, 'recurrence_rule', action.recurrence_rule || null);
      if (!fields.length) throw new Error('edit_task requires at least one field');
      fields.push("updated_at = datetime('now')");
      const result = db
        .prepare(`UPDATE tasks SET ${fields.join(', ')} WHERE id = ? AND deleted_at IS NULL`)
        .run(...values, action.target_id);
      requireChangedRow(result, 'Task');
      continue;
    }

    if (action.kind === 'delete_task') {
      const result = db
        .prepare("UPDATE tasks SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL")
        .run(action.target_id);
      requireChangedRow(result, 'Task');
      continue;
    }

    if (action.kind === 'edit_finance_transaction') {
      const fields = [];
      const values = [];
      pushActionField(action, fields, values, 'amount');
      pushActionField(action, fields, values, 'date');
      pushActionField(action, fields, values, 'note', action.note || '');
      if (hasActionField(action, 'category_name') || hasActionField(action, 'category_kind')) {
        const current = db
          .prepare(`
            SELECT c.name, c.kind
            FROM finance_transactions t
            JOIN finance_categories c ON c.id = t.category_id
            WHERE t.id = ? AND t.deleted_at IS NULL
          `)
          .get(action.target_id);
        if (!current) throw new Error('Transaction target not found');
        const categoryId = findOrCreateCategory(
          action.category_name || current.name,
          action.category_kind || current.kind,
        );
        fields.push('category_id = ?');
        values.push(categoryId);
      }
      if (!fields.length) throw new Error('edit_finance_transaction requires at least one field');
      fields.push("updated_at = datetime('now')");
      const result = db
        .prepare(`UPDATE finance_transactions SET ${fields.join(', ')} WHERE id = ? AND deleted_at IS NULL`)
        .run(...values, action.target_id);
      requireChangedRow(result, 'Transaction');
      noteEnabledModule('finance');
      continue;
    }

    if (action.kind === 'delete_finance_transaction') {
      const result = db
        .prepare("UPDATE finance_transactions SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL")
        .run(action.target_id);
      requireChangedRow(result, 'Transaction');
      noteEnabledModule('finance');
      continue;
    }

    if (action.kind === 'edit_workout') {
      const fields = [];
      const values = [];
      for (const field of ['date', 'type', 'duration_minutes', 'calories_burned', 'steps', 'note']) {
        pushActionField(action, fields, values, field);
      }
      if (!fields.length) throw new Error('edit_workout requires at least one field');
      const result = db
        .prepare(`UPDATE fitness_workouts SET ${fields.join(', ')} WHERE id = ?`)
        .run(...values, action.target_id);
      requireChangedRow(result, 'Workout');
      noteEnabledModule('fitness');
      continue;
    }

    if (action.kind === 'delete_meal') {
      const result = db
        .prepare("UPDATE meal_plans SET deleted_at = datetime('now') WHERE id = ? AND deleted_at IS NULL")
        .run(action.target_id);
      requireChangedRow(result, 'Meal');
      noteEnabledModule('meal');
      continue;
    }

    // Meal plans
    if (action.kind === 'meal') {
      const mealResult = db
        .prepare(
          `INSERT INTO meal_plans (date, type, note) VALUES (?, ?, ?)`,
        )
        .run(action.date, action.type || 'dinner', action.note || '');
      created.meals.push(
        db.prepare('SELECT * FROM meal_plans WHERE id = ?').get(mealResult.lastInsertRowid),
      );
      noteEnabledModule('meal');
      continue;
    }

    // Tasks (focus / general)
    if (action.kind === 'task') {
      const recurrenceGroupId = action.recurrence_rule ? crypto.randomUUID() : null;
      const taskResult = db
        .prepare(
          `INSERT INTO tasks (
             content, type, due_date, is_completed, recurrence_rule, recurrence_group_id, parent_task_id, created_at, updated_at
           )
           VALUES (?, ?, ?, 0, ?, ?, ?, datetime('now'), datetime('now'))`,
        )
        .run(
          action.content,
          action.type || 'general',
          normalizeActionDate(action.due_date),
          action.recurrence_rule || null,
          recurrenceGroupId,
          action.parent_task_id || null,
        );
      addTaskSubtasks(taskResult.lastInsertRowid, action.subtasks || []);
      created.tasks.push(
        db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskResult.lastInsertRowid),
      );
      continue;
    }
  }

  db.prepare('UPDATE message_ingestions SET status = ?, applied_at = ? WHERE id = ?').run(
    'applied',
    new Date().toISOString(),
    id,
  );

  return {
    ingestion: getIngestionById(id),
    created,
    enabledModule: newlyEnabledModules[0] || null,
    enabledModules: newlyEnabledModules,
  };
});

function applyIngestion(id) {
  const result = applyIngestionTransaction(id);
  for (const note of result.created.notes) {
    scheduleEmbedNote(note.id, note.content_text || '');
  }
  return result;
}

module.exports = {
  applyIngestion,
  createIngestion,
  findOrCreateCategory,
  getIngestionById,
  getIngestionByProviderMessage,
  isExpired,
  listIngestions,
  markIngestionStatus,
  replaceDraftActions,
  safeJsonParse,
  setPreviewMessageId,
  updateIngestionFields,
};
