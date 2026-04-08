const db = require('../../database');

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

function findOrCreateCategory(name, kind) {
  const existing = db
    .prepare('SELECT id FROM finance_categories WHERE LOWER(name) = LOWER(?) AND kind = ?')
    .get(name, kind);

  if (existing) return existing.id;

  const result = db
    .prepare('INSERT INTO finance_categories (name, kind) VALUES (?, ?)')
    .run(name, kind);

  return result.lastInsertRowid;
}

// ---------------------------------------------------------------------------
// Apply ingestion — transactionally insert records into the workspace
// ---------------------------------------------------------------------------

const applyIngestionTransaction = db.transaction((id) => {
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

  for (const action of ingestion.draft_actions) {
    // Notes and journals
    if (action.kind === 'note' || action.kind === 'journal') {
      const noteResult = db
        .prepare('INSERT INTO notes (title, content, kind) VALUES (?, ?, ?)')
        .run(action.title, action.content, action.kind);
      created.notes.push(
        db.prepare('SELECT * FROM notes WHERE id = ?').get(noteResult.lastInsertRowid),
      );
      continue;
    }

    // Reminders
    if (action.kind === 'reminder') {
      const taskResult = db
        .prepare(
          `
            INSERT INTO tasks (content, type, due_date, is_completed)
            VALUES (?, 'reminder', ?, 0)
          `,
        )
        .run(action.content, action.due_date || null);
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
      continue;
    }

    // Expenses / income
    if (action.kind === 'expense') {
      const categoryId = findOrCreateCategory(
        action.category_name,
        action.category_kind || 'expense',
      );
      const txnResult = db
        .prepare(
          `INSERT INTO finance_transactions (category_id, amount, date, note)
           VALUES (?, ?, ?, ?)`,
        )
        .run(categoryId, action.amount, action.date, action.note || '');
      created.transactions.push(
        db.prepare('SELECT * FROM finance_transactions WHERE id = ?').get(txnResult.lastInsertRowid),
      );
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
      continue;
    }

    // Tasks (focus / general)
    if (action.kind === 'task') {
      const taskResult = db
        .prepare(
          `INSERT INTO tasks (content, type, due_date, is_completed)
           VALUES (?, ?, ?, 0)`,
        )
        .run(action.content, action.type || 'general', action.due_date || null);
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
  };
});

function applyIngestion(id) {
  return applyIngestionTransaction(id);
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
