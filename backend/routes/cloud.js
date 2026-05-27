const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { asyncRoute, createHttpError } = require('../lib/http-errors');
const { validate } = require('../validators/middleware');
const {
  createNoteSchema,
  deleteNoteSchema,
  getNotesSchema,
  noteIdParamsSchema,
  renameTagSchema,
  restoreRevisionSchema,
  searchNotesSchema,
  tagParamsSchema,
  updateNoteSchema,
} = require('../validators/notes');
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
const { createWorkoutSchema, deleteWorkoutSchema, updateWorkoutSchema } = require('../validators/fitness');
const {
  budgetsQuerySchema,
  createCategorySchema,
  createRecurringSchema,
  createTransactionSchema,
  deleteCategorySchema,
  deleteTransactionSchema,
  quickAddSchema,
  recurringIdSchema,
  summaryQuerySchema,
  updateCategorySchema,
  updateRecurringSchema,
  updateTransactionSchema,
  upsertBudgetSchema,
} = require('../validators/finance');
const {
  createPlanSchema,
  createRecipeSchema,
  deletePlanSchema,
  deleteRecipeSchema,
  updatePlanSchema,
  updateRecipeSchema,
} = require('../validators/meals');
const { dateRangeQuerySchema } = require('../validators/common');
const { askQuestionSchema } = require('../validators/dashboard');
const {
  createConversationBodySchema,
  listConversationsQuerySchema,
  messagePaginationSchema,
  renameConversationSchema,
  conversationIdParamSchema,
  aiCallsQuerySchema,
} = require('../validators/ai');
const { ingestionIdParamsSchema, updateIngestionSchema } = require('../validators/inbox');
const { executeCommandSchema, previewCommandSchema } = require('../validators/commands');
const { parseCommand } = require('../lib/commands/parser');
const { getBaseExternalKey } = require('../lib/ai/external-key');
const { runAgent } = require('../lib/ai/agent');
const { normalizeTelegramInput } = require('../lib/integrations/input-normalizer');
const {
  answerTelegramCallbackQuery,
  buildPreviewKeyboard,
  editTelegramMessageText,
  getTelegramWebhookInfo,
  sendTelegramMessage,
  setTelegramWebhook,
} = require('../lib/integrations/telegram-api');
const { formatPreviewMessage } = require('../lib/integrations/telegram-preview');
const { safeCompare } = require('../lib/session');
const { getIntegrationStatus, getTelegramWebhookUrl } = require('../lib/integrations/config');
const { many, one, query, runWithRlsContext, withTransaction } = require('../lib/postgres');
const {
  appendMessage,
  applyIngestion,
  createConversation,
  createNote,
  createProfileIfMissing,
  createTask,
  deleteConversation,
  deleteNote,
  deleteNoteTag,
  deleteTask,
  getConversation,
  getIngestion,
  getOrCreateConversation,
  getOrCreateTodayJournal,
  getSettings,
  getTelegramCallbackIngestion,
  isExpiredIngestion,
  listConversations,
  listIngestions,
  listMessages,
  listNoteTags,
  listNotes,
  listTasks,
  makeAgentWorkspace,
  makeAIObserver,
  markIngestionStatus,
  ownerIdFromRequest,
  renameConversation,
  renameNoteTag,
  reorderTasks,
  replaceDraftActions,
  saveSettings,
  searchNotes,
  selectNote,
  selectTask,
  setPreviewMessageId,
  setTaskComplete,
  toggleTask,
  updateNote,
  updateTask,
} = require('../lib/cloud-workspace');
const {
  deleteSecret,
  getAIConfig,
  getAIStatus,
  getTelegramSecret,
  getTelegramSecretByChatId,
  getTelegramStatus,
  saveAISecret,
  saveTelegramSecret,
} = require('../lib/cloud-secrets');

const router = express.Router();
const listPlansSchema = z.object({ query: dateRangeQuerySchema });
const listWorkoutsSchema = z.object({ query: dateRangeQuerySchema });
const webhookSecret = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();

const askLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: { error: 'Too many AI requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const aiKeySchema = z.object({
  provider: z.enum(['openai', 'anthropic', 'gemini']),
  apiKey: z.string().trim().min(1),
  model: z.string().trim().optional(),
  baseURL: z.string().trim().url().optional(),
});
const telegramKeySchema = z.object({
  botToken: z.string().trim().min(1),
  botUsername: z.string().trim().optional(),
});

function today() {
  return new Date().toISOString().slice(0, 10);
}

function notFound(res, entity) {
  return res.status(404).json({ error: `${entity} not found` });
}

function toIntBool(row, fields = []) {
  if (!row) return null;
  const next = { ...row };
  for (const field of fields) next[field] = row[field] ? 1 : 0;
  return next;
}

function requireOwner(req) {
  return ownerIdFromRequest(req);
}

async function currentUser(req, _res, next) {
  try {
    if (req.user?.id) await createProfileIfMissing(req.user);
    next();
  } catch (error) {
    next(error);
  }
}

router.use((req, _res, next) => {
  const ownerId = req.userId || req.user?.id;
  if (!ownerId) return next();
  return runWithRlsContext(ownerId, () => next());
});

router.use(currentUser);

// Notes
router.get('/notes/search', validate(searchNotesSchema), asyncRoute(async (req, res) => {
  res.json({ results: await searchNotes(requireOwner(req), req.query) });
}));

router.get('/notes/tags', asyncRoute(async (req, res) => {
  res.json(await listNoteTags(requireOwner(req)));
}));

router.patch('/notes/tags/:tag', validate(renameTagSchema), asyncRoute(async (req, res) => {
  res.json(await renameNoteTag(requireOwner(req), req.params.tag, req.body.to));
}));

router.delete('/notes/tags/:tag', validate(tagParamsSchema), asyncRoute(async (req, res) => {
  await deleteNoteTag(requireOwner(req), req.params.tag);
  res.status(204).send();
}));

router.post('/journal/today', asyncRoute(async (req, res) => {
  res.json(await getOrCreateTodayJournal(requireOwner(req)));
}));

router.post('/notes/journal/today', asyncRoute(async (req, res) => {
  res.json(await getOrCreateTodayJournal(requireOwner(req)));
}));

router.get('/notes/export', (_req, res) => res.status(410).json({ error: 'Notes export is not part of the public v1 launch.' }));

router.get('/notes', validate(getNotesSchema), asyncRoute(async (req, res) => {
  res.json(await listNotes(requireOwner(req), req.query));
}));

router.get('/notes/:id/export', validate(noteIdParamsSchema), (_req, res) => res.status(410).json({ error: 'Notes export is not part of the public v1 launch.' }));

router.get('/notes/:id/revisions', validate(noteIdParamsSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  if (!await selectNote(ownerId, req.params.id)) return notFound(res, 'Note');
  const rows = await many(
    `select id::int, note_id::int, title, content_html, saved_at
     from public.note_revisions
     where owner_id = $1 and note_id = $2
     order by saved_at desc, id desc
     limit 20`,
    [ownerId, req.params.id],
  );
  return res.json(rows);
}));

router.post('/notes/:id/revisions/:revisionId/restore', validate(restoreRevisionSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const restored = await withTransaction(async (client) => {
    const revision = await client.query(
      `select * from public.note_revisions
       where owner_id = $1 and note_id = $2 and id = $3`,
      [ownerId, req.params.id, req.params.revisionId],
    );
    if (!revision.rows[0]) return null;
    await client.query(
      `update public.notes
       set title = $4, content = $5, content_text = $5, updated_at = now()
       where owner_id = $1 and id = $2 and deleted_at is null`,
      [ownerId, req.params.id, req.params.revisionId, revision.rows[0].title, revision.rows[0].content_html || ''],
    );
    return selectNote(ownerId, req.params.id, client);
  });
  if (!restored) return notFound(res, 'Revision');
  return res.json(restored);
}));

router.get('/notes/:id', validate(noteIdParamsSchema), asyncRoute(async (req, res) => {
  const note = await selectNote(requireOwner(req), req.params.id);
  if (!note) return notFound(res, 'Note');
  return res.json(note);
}));

router.post('/notes', validate(createNoteSchema), asyncRoute(async (req, res) => {
  res.status(201).json(await createNote(requireOwner(req), req.body));
}));

router.patch('/notes/:id', validate(updateNoteSchema), asyncRoute(async (req, res) => {
  const note = await updateNote(requireOwner(req), req.params.id, req.body);
  if (!note) return notFound(res, 'Note');
  return res.json(note);
}));

router.delete('/notes/:id', validate(deleteNoteSchema), asyncRoute(async (req, res) => {
  if (!await deleteNote(requireOwner(req), req.params.id)) return notFound(res, 'Note');
  return res.status(204).send();
}));

// Tasks
router.get('/tasks', validate(getTasksSchema), asyncRoute(async (req, res) => {
  res.json(await listTasks(requireOwner(req), req.query));
}));

router.patch('/tasks/order', validate(reorderTasksSchema), asyncRoute(async (req, res) => {
  await reorderTasks(requireOwner(req), req.body.ids);
  res.json({ ok: true });
}));

router.patch('/tasks/reorder', validate(reorderTasksSchema), asyncRoute(async (req, res) => {
  await reorderTasks(requireOwner(req), req.body.ids);
  res.json({ ok: true });
}));

router.post('/tasks', validate(createTaskSchema), asyncRoute(async (req, res) => {
  res.status(201).json(await createTask(requireOwner(req), req.body));
}));

router.patch('/tasks/:id', validate(updateTaskSchema), asyncRoute(async (req, res) => {
  const task = await updateTask(requireOwner(req), req.params.id, req.body);
  if (!task) return notFound(res, 'Task');
  return res.json(task);
}));

router.patch('/tasks/:id/complete', validate(completeTaskSchema), asyncRoute(async (req, res) => {
  const task = await setTaskComplete(requireOwner(req), req.params.id, req.body.completed ?? true);
  if (!task) return notFound(res, 'Task');
  return res.json(task);
}));

router.put('/tasks/:id/toggle', validate(toggleTaskSchema), asyncRoute(async (req, res) => {
  const task = await toggleTask(requireOwner(req), req.params.id);
  if (!task) return notFound(res, 'Task');
  return res.json(task);
}));

router.post('/tasks/:id/snooze', validate(snoozeTaskSchema), asyncRoute(async (req, res) => {
  const task = await updateTask(requireOwner(req), req.params.id, { due_date: req.body.until });
  if (!task) return notFound(res, 'Task');
  return res.json(task);
}));

router.get('/tasks/:id', validate(toggleTaskSchema), asyncRoute(async (req, res) => {
  const task = await selectTask(requireOwner(req), req.params.id);
  if (!task) return notFound(res, 'Task');
  return res.json(task);
}));

router.delete('/tasks/:id', validate(deleteTaskSchema), asyncRoute(async (req, res) => {
  if (!await deleteTask(requireOwner(req), req.params.id)) return notFound(res, 'Task');
  return res.status(204).send();
}));

// Settings
const settingsSchema = z.object({
  body: z.object({
    values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  }),
});

router.get('/settings', asyncRoute(async (req, res) => {
  res.json(await getSettings(requireOwner(req)));
}));

router.put('/settings', validate(settingsSchema), asyncRoute(async (req, res) => {
  res.json(await saveSettings(requireOwner(req), req.body.values));
}));

// Finance
async function ensureCategory(ownerId, { name, kind }, client = { query }) {
  const existing = await client.query(
    `select id::int, name, kind, created_at
     from public.finance_categories
     where owner_id = $1 and lower(name) = lower($2) and kind = $3
     limit 1`,
    [ownerId, name, kind],
  );
  if (existing.rows[0]) return existing.rows[0];
  const inserted = await client.query(
    `insert into public.finance_categories (owner_id, name, kind)
     values ($1, $2, $3)
     returning id::int, name, kind, created_at`,
    [ownerId, name, kind],
  );
  return inserted.rows[0];
}

async function selectTransaction(ownerId, id) {
  return one(
    `select t.id::int, t.category_id::int, t.amount::float, t.date, t.note,
            t.import_batch_id::int, t.created_at, t.updated_at, t.deleted_at,
            c.name as category_name, c.kind as category_kind
     from public.finance_transactions t
     join public.finance_categories c on c.owner_id = t.owner_id and c.id = t.category_id
     where t.owner_id = $1 and t.id = $2 and t.deleted_at is null`,
    [ownerId, id],
  );
}

router.get('/finance/categories', asyncRoute(async (req, res) => {
  res.json(await many(
    `select id::int, name, kind, created_at
     from public.finance_categories
     where owner_id = $1
     order by lower(name) asc`,
    [requireOwner(req)],
  ));
}));

router.post('/finance/categories', validate(createCategorySchema), asyncRoute(async (req, res) => {
  res.status(201).json(await ensureCategory(requireOwner(req), req.body));
}));

router.patch('/finance/categories/:id', validate(updateCategorySchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const fields = [];
  const params = [ownerId, req.params.id];
  for (const key of ['name', 'kind']) {
    if (req.body[key] !== undefined) {
      params.push(req.body[key]);
      fields.push(`${key} = $${params.length}`);
    }
  }
  const updated = await one(
    `update public.finance_categories
     set ${fields.join(', ')}
     where owner_id = $1 and id = $2
     returning id::int, name, kind, created_at`,
    params,
  );
  if (!updated) return notFound(res, 'Category');
  return res.json(updated);
}));

router.delete('/finance/categories/:id', validate(deleteCategorySchema), asyncRoute(async (req, res) => {
  const result = await query(
    'delete from public.finance_categories where owner_id = $1 and id = $2',
    [requireOwner(req), req.params.id],
  );
  if (result.rowCount === 0) return notFound(res, 'Category');
  return res.status(204).send();
}));

router.get('/finance/transactions', asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const rows = await many(
    `select t.id::int, t.category_id::int, t.amount::float, t.date, t.note,
            t.import_batch_id::int, t.created_at, t.updated_at,
            c.name as category_name, c.kind as category_kind
     from public.finance_transactions t
     join public.finance_categories c on c.owner_id = t.owner_id and c.id = t.category_id
     where t.owner_id = $1 and t.deleted_at is null
     order by t.date desc, t.id desc`,
    [ownerId],
  );
  res.json(rows);
}));

router.post('/finance/transactions', validate(createTransactionSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const inserted = await one(
    `insert into public.finance_transactions (owner_id, category_id, amount, date, note, import_batch_id)
     select $1, c.id, $3, $4, $5, $6
     from public.finance_categories c
     where c.owner_id = $1 and c.id = $2
     returning id`,
    [ownerId, req.body.category_id, req.body.amount, req.body.date, req.body.note || '', req.body.import_batch_id || null],
  );
  if (!inserted) return res.status(400).json({ error: 'Category not found' });
  res.status(201).json(await selectTransaction(ownerId, inserted.id));
}));

router.patch('/finance/transactions/:id', validate(updateTransactionSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const fields = [];
  const params = [ownerId, req.params.id];
  for (const key of ['category_id', 'amount', 'date', 'note']) {
    if (req.body[key] !== undefined) {
      params.push(req.body[key]);
      fields.push(`${key} = $${params.length}`);
    }
  }
  const updated = await one(
    `update public.finance_transactions
     set ${fields.join(', ')}, updated_at = now()
     where owner_id = $1 and id = $2 and deleted_at is null
     returning id`,
    params,
  );
  if (!updated) return notFound(res, 'Transaction');
  return res.json(await selectTransaction(ownerId, req.params.id));
}));

router.delete('/finance/transactions/:id', validate(deleteTransactionSchema), asyncRoute(async (req, res) => {
  const result = await query(
    `update public.finance_transactions
     set deleted_at = now(), updated_at = now()
     where owner_id = $1 and id = $2 and deleted_at is null`,
    [requireOwner(req), req.params.id],
  );
  if (result.rowCount === 0) return notFound(res, 'Transaction');
  return res.status(204).send();
}));

router.get('/finance/budgets', validate(budgetsQuerySchema), asyncRoute(async (req, res) => {
  res.json(await many(
    `select id::int, category_id::int, month, amount::float, created_at, updated_at
     from public.finance_budgets
     where owner_id = $1 and month = $2`,
    [requireOwner(req), req.query.month],
  ));
}));

router.put('/finance/budgets/:categoryId/:month', validate(upsertBudgetSchema), asyncRoute(async (req, res) => {
  const row = await one(
    `insert into public.finance_budgets (owner_id, category_id, month, amount, updated_at)
     values ($1, $2, $3, $4, now())
     on conflict (owner_id, category_id, month) do update set
       amount = excluded.amount,
       updated_at = excluded.updated_at
     returning id::int, category_id::int, month, amount::float, created_at, updated_at`,
    [requireOwner(req), req.params.categoryId, req.params.month, req.body.amount],
  );
  res.json(row);
}));

router.get('/finance/summary', validate(summaryQuerySchema), asyncRoute(async (req, res) => {
  const rows = await many(
    `select c.kind, coalesce(sum(t.amount), 0)::float as amount
     from public.finance_transactions t
     join public.finance_categories c on c.owner_id = t.owner_id and c.id = t.category_id
     where t.owner_id = $1 and t.deleted_at is null and to_char(t.date, 'YYYY-MM') = $2
     group by c.kind`,
    [requireOwner(req), req.query.month],
  );
  const income = rows.find((row) => row.kind === 'income')?.amount || 0;
  const expense = rows.find((row) => row.kind === 'expense')?.amount || 0;
  res.json({ income, expense, net: income - expense });
}));

router.post('/finance/quick-add', validate(quickAddSchema), asyncRoute(async (req, res) => {
  const match = /(\d+(?:\.\d{1,2})?)/.exec(req.body.text);
  if (!match) return res.status(422).json({ error: 'Could not find an amount.' });
  const ownerId = requireOwner(req);
  const category = await ensureCategory(ownerId, { name: 'General', kind: 'expense' });
  const inserted = await one(
    `insert into public.finance_transactions (owner_id, category_id, amount, date, note)
     values ($1, $2, $3, $4, $5)
     returning id`,
    [ownerId, category.id, Number(match[1]), today(), req.body.text],
  );
  res.status(201).json(await selectTransaction(ownerId, inserted.id));
}));

router.get('/finance/recurring', asyncRoute(async (req, res) => {
  res.json(await many(
    `select id::int, category_id::int, amount::float, recurrence_rule, next_due_date,
            note, active, skip_next_count, last_generated_at, created_at, updated_at
     from public.finance_recurring
     where owner_id = $1
     order by active desc, next_due_date asc`,
    [requireOwner(req)],
  ));
}));

router.post('/finance/recurring', validate(createRecurringSchema), asyncRoute(async (req, res) => {
  const row = await one(
    `insert into public.finance_recurring (
       owner_id, category_id, amount, recurrence_rule, next_due_date, note, active
     )
     values ($1, $2, $3, $4, $5, $6, $7)
     returning id::int, category_id::int, amount::float, recurrence_rule, next_due_date, note, active, skip_next_count, created_at, updated_at`,
    [requireOwner(req), req.body.category_id, req.body.amount, req.body.recurrence_rule, req.body.next_due_date, req.body.note || '', Boolean(req.body.active)],
  );
  res.status(201).json(toIntBool(row, ['active']));
}));

router.patch('/finance/recurring/:id', validate(updateRecurringSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const fields = [];
  const params = [ownerId, req.params.id];
  if (req.body.action === 'pause') req.body.active = 0;
  if (req.body.action === 'activate') req.body.active = 1;
  if (req.body.action === 'skip_next') req.body.skip_next_count = 1;
  for (const key of ['category_id', 'amount', 'recurrence_rule', 'next_due_date', 'note', 'skip_next_count']) {
    if (req.body[key] !== undefined) {
      params.push(req.body[key]);
      fields.push(`${key} = $${params.length}`);
    }
  }
  if (req.body.active !== undefined) {
    params.push(Boolean(req.body.active));
    fields.push(`active = $${params.length}`);
  }
  const row = await one(
    `update public.finance_recurring
     set ${fields.join(', ')}, updated_at = now()
     where owner_id = $1 and id = $2
     returning id::int, category_id::int, amount::float, recurrence_rule, next_due_date, note, active, skip_next_count, created_at, updated_at`,
    params,
  );
  if (!row) return notFound(res, 'Recurring transaction');
  return res.json(toIntBool(row, ['active']));
}));

router.delete('/finance/recurring/:id', validate(recurringIdSchema), asyncRoute(async (req, res) => {
  const result = await query('delete from public.finance_recurring where owner_id = $1 and id = $2', [requireOwner(req), req.params.id]);
  if (result.rowCount === 0) return notFound(res, 'Recurring transaction');
  return res.status(204).send();
}));

router.post('/finance/import/preview', (_req, res) => res.status(410).json({ error: 'Finance CSV import is not part of the public v1 launch.' }));
router.post('/finance/import/commit', (_req, res) => res.status(410).json({ error: 'Finance CSV import is not part of the public v1 launch.' }));
router.get('/finance/export', (_req, res) => res.status(410).json({ error: 'Finance export is not part of the public v1 launch.' }));
router.post('/finance/imports/:id/undo', (_req, res) => res.status(410).json({ error: 'Finance CSV import is not part of the public v1 launch.' }));

// Fitness
router.get('/fitness/today', asyncRoute(async (req, res) => {
  const row = await one(
    `select coalesce(sum(steps), 0)::int as total_steps,
            coalesce(sum(duration_minutes), 0)::int as total_duration,
            coalesce(sum(calories_burned), 0)::int as total_calories
     from public.fitness_workouts
     where owner_id = $1 and date = $2`,
    [requireOwner(req), today()],
  );
  res.json({ date: today(), steps: row.total_steps, duration: row.total_duration, calories: row.total_calories });
}));

router.get('/fitness/workouts', validate(listWorkoutsSchema), asyncRoute(async (req, res) => {
  const params = [requireOwner(req)];
  const clauses = ['owner_id = $1'];
  if (req.query.from) {
    params.push(req.query.from);
    clauses.push(`date >= $${params.length}`);
  }
  if (req.query.to) {
    params.push(req.query.to);
    clauses.push(`date <= $${params.length}`);
  }
  const limit = req.query.limit ? `limit $${params.push(req.query.limit)}` : '';
  res.json(await many(`select * from public.fitness_workouts where ${clauses.join(' and ')} order by date desc, created_at desc ${limit}`, params));
}));

router.post('/fitness/workouts', validate(createWorkoutSchema), asyncRoute(async (req, res) => {
  const row = await one(
    `insert into public.fitness_workouts (owner_id, date, type, duration_minutes, calories_burned, steps, note)
     values ($1, $2, $3, $4, $5, $6, $7)
     returning *`,
    [requireOwner(req), req.body.date, req.body.type, req.body.duration_minutes, req.body.calories_burned, req.body.steps, req.body.note],
  );
  res.status(201).json(row);
}));

router.patch('/fitness/workouts/:id', validate(updateWorkoutSchema), asyncRoute(async (req, res) => {
  const fields = [];
  const params = [requireOwner(req), req.params.id];
  for (const key of ['date', 'note', 'type', 'duration_minutes', 'calories_burned', 'steps']) {
    if (req.body[key] !== undefined) {
      params.push(req.body[key]);
      fields.push(`${key} = $${params.length}`);
    }
  }
  const row = await one(`update public.fitness_workouts set ${fields.join(', ')} where owner_id = $1 and id = $2 returning *`, params);
  if (!row) return notFound(res, 'Workout');
  return res.json(row);
}));

router.delete('/fitness/workouts/:id', validate(deleteWorkoutSchema), asyncRoute(async (req, res) => {
  const result = await query('delete from public.fitness_workouts where owner_id = $1 and id = $2', [requireOwner(req), req.params.id]);
  if (result.rowCount === 0) return notFound(res, 'Workout');
  return res.status(204).send();
}));

// Meals
router.get('/meal/recipes', asyncRoute(async (req, res) => {
  res.json(await many('select * from public.meal_recipes where owner_id = $1 and deleted_at is null order by created_at desc', [requireOwner(req)]));
}));

router.post('/meal/recipes', validate(createRecipeSchema), asyncRoute(async (req, res) => {
  const row = await one(
    `insert into public.meal_recipes (owner_id, title, ingredients, steps, prep_minutes, servings, calories)
     values ($1, $2, $3, $4, $5, $6, $7)
     returning *`,
    [requireOwner(req), req.body.title, req.body.ingredients || '', req.body.steps || '', req.body.prep_minutes ?? null, req.body.servings ?? null, req.body.calories ?? null],
  );
  res.status(201).json(row);
}));

router.patch('/meal/recipes/:id', validate(updateRecipeSchema), asyncRoute(async (req, res) => {
  const fields = [];
  const params = [requireOwner(req), req.params.id];
  for (const key of ['title', 'ingredients', 'steps', 'prep_minutes', 'servings', 'calories']) {
    if (req.body[key] !== undefined) {
      params.push(req.body[key]);
      fields.push(`${key} = $${params.length}`);
    }
  }
  const row = await one(`update public.meal_recipes set ${fields.join(', ')} where owner_id = $1 and id = $2 and deleted_at is null returning *`, params);
  if (!row) return notFound(res, 'Recipe');
  return res.json(row);
}));

router.delete('/meal/recipes/:id', validate(deleteRecipeSchema), asyncRoute(async (req, res) => {
  const result = await query('update public.meal_recipes set deleted_at = now() where owner_id = $1 and id = $2 and deleted_at is null', [requireOwner(req), req.params.id]);
  if (result.rowCount === 0) return notFound(res, 'Recipe');
  return res.status(204).send();
}));

router.get('/meal/plans', validate(listPlansSchema), asyncRoute(async (req, res) => {
  const params = [requireOwner(req)];
  const clauses = ['owner_id = $1', 'deleted_at is null'];
  if (req.query.from) {
    params.push(req.query.from);
    clauses.push(`date >= $${params.length}`);
  }
  if (req.query.to) {
    params.push(req.query.to);
    clauses.push(`date <= $${params.length}`);
  }
  const limit = req.query.limit ? `limit $${params.push(req.query.limit)}` : '';
  res.json(await many(`select * from public.meal_plans where ${clauses.join(' and ')} order by date desc, created_at desc ${limit}`, params));
}));

router.post('/meal/plans', validate(createPlanSchema), asyncRoute(async (req, res) => {
  const row = await one(
    `insert into public.meal_plans (owner_id, date, type, recipe_id, note)
     values ($1, $2, $3, $4, $5)
     returning *`,
    [requireOwner(req), req.body.date, req.body.type || 'dinner', req.body.recipe_id || null, req.body.note || ''],
  );
  res.status(201).json(row);
}));

router.patch('/meal/plans/:id', validate(updatePlanSchema), asyncRoute(async (req, res) => {
  const fields = [];
  const params = [requireOwner(req), req.params.id];
  for (const key of ['date', 'type', 'recipe_id', 'note']) {
    if (req.body[key] !== undefined) {
      params.push(req.body[key]);
      fields.push(`${key} = $${params.length}`);
    }
  }
  const row = await one(`update public.meal_plans set ${fields.join(', ')} where owner_id = $1 and id = $2 and deleted_at is null returning *`, params);
  if (!row) return notFound(res, 'Meal plan');
  return res.json(row);
}));

router.delete('/meal/plans/:id', validate(deletePlanSchema), asyncRoute(async (req, res) => {
  const result = await query('delete from public.meal_plans where owner_id = $1 and id = $2', [requireOwner(req), req.params.id]);
  if (result.rowCount === 0) return notFound(res, 'Meal plan');
  return res.status(204).send();
}));

// Dashboard
router.get('/dashboard/weather-location', asyncRoute(async (_req, res) => {
  res.json({ location: null });
}));

router.put('/dashboard/weather-location', asyncRoute(async (_req, res) => {
  res.json({ location: null });
}));

router.get('/dashboard/weather-search', asyncRoute(async (_req, res) => {
  res.json({ results: [] });
}));

router.get('/dashboard/summary', asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const focusTasks = await listTasks(ownerId, { view: 'today', limit: 6 });
  const recentNotes = await listNotes(ownerId, {});
  const pending = await listIngestions(ownerId, { statuses: ['pending'], limit: 6 });
  const weekStart = today();
  const financeRows = await many(
    `select c.kind, coalesce(sum(t.amount), 0)::float as amount, count(*)::int as count
     from public.finance_transactions t
     join public.finance_categories c on c.owner_id = t.owner_id and c.id = t.category_id
     where t.owner_id = $1 and t.deleted_at is null and t.date >= current_date - interval '7 days'
     group by c.kind`,
    [ownerId],
  );
  const workoutStats = await one(
    `select count(*)::int as count, coalesce(sum(duration_minutes), 0)::int as minutes
     from public.fitness_workouts
     where owner_id = $1 and date >= current_date - interval '7 days'`,
    [ownerId],
  );
  const mealsLogged = await one(
    `select count(*)::int as count
     from public.meal_plans
     where owner_id = $1 and deleted_at is null and date >= current_date - interval '7 days'`,
    [ownerId],
  );
  const spend = financeRows.find((row) => row.kind === 'expense') || { amount: 0, count: 0 };
  const income = financeRows.find((row) => row.kind === 'income') || { amount: 0, count: 0 };
  res.json({
    today: today(),
    weekStart,
    weather: { location: '', temp: '—', condition: 'Unavailable' },
    focusTasks,
    recentNotes: recentNotes.slice(0, 8),
    openInbox: pending,
    weekly: {
      spend: { expense: spend.amount, income: income.amount, transactionCount: spend.count + income.count },
      workouts: { count: workoutStats.count, minutes: workoutStats.minutes },
      mealsLogged: mealsLogged.count,
    },
    dailySpend: [],
    dailyMealCount: [],
    insights: {
      inbox: { count: pending.length, sourceBreakdown: {} },
      tasks: { count: focusTasks.length },
      finance: { spend7d: spend.amount },
      fitness: { sessions7d: workoutStats.count, minutes7d: workoutStats.minutes },
      meals: { planned7d: mealsLogged.count },
    },
    recentActivity: [],
  });
}));

router.get('/dashboard/open-loops', asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const rows = await one(
    `select
       (select count(*)::int from public.tasks where owner_id = $1 and deleted_at is null and is_completed = false and due_date is null) as undated_tasks,
       (select count(*)::int from public.message_ingestions where owner_id = $1 and status = 'pending') as unprocessed_inbox`,
    [ownerId],
  );
  res.json({ undatedTasks: rows.undated_tasks, unprocessedInbox: rows.unprocessed_inbox });
}));

router.get('/dashboard/context', asyncRoute(async (req, res) => {
  res.json({ settings: await getSettings(requireOwner(req)) });
}));

router.post('/dashboard/ask', askLimiter, asyncRoute(async (_req, res) => res.redirect(308, '/api/ai/ask')));

// Inbox
function ensurePending(ingestion, res) {
  if (!ingestion) {
    res.status(404).json({ error: 'Capture not found' });
    return false;
  }
  if (isExpiredIngestion(ingestion) && ingestion.status === 'pending') {
    res.status(409).json({ error: 'Capture expired', ingestion });
    return false;
  }
  if (ingestion.status !== 'pending') {
    res.status(409).json({ error: `Capture is already ${ingestion.status}`, ingestion });
    return false;
  }
  return true;
}

router.get('/inbox', asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  res.set('Cache-Control', 'no-store');
  res.json({
    pending: await listIngestions(ownerId, { statuses: ['pending'], limit: 20 }),
    recent: await listIngestions(ownerId, { statuses: ['applied', 'cancelled', 'failed', 'expired'], limit: 12 }),
  });
}));

router.patch('/inbox/:id', validate(updateIngestionSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const ingestion = await getIngestion(ownerId, req.params.id);
  if (!ensurePending(ingestion, res)) return;
  res.json(await replaceDraftActions(ownerId, req.params.id, req.body.draft_actions));
}));

router.post('/inbox/:id/confirm', validate(ingestionIdParamsSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const ingestion = await getIngestion(ownerId, req.params.id);
  if (!ensurePending(ingestion, res)) return;
  res.json((await applyIngestion(ownerId, req.params.id)).ingestion);
}));

router.post('/inbox/:id/cancel', validate(ingestionIdParamsSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const ingestion = await getIngestion(ownerId, req.params.id);
  if (!ensurePending(ingestion, res)) return;
  res.json(await markIngestionStatus(ownerId, req.params.id, 'cancelled'));
}));

// AI
function hasTool(result, name) {
  return (result.calls || []).some((call) => (call.tool_calls || []).includes(name));
}

function aiPayload(result) {
  return {
    mode: result.ingestionId ? 'action' : hasTool(result, 'query_data') ? 'query' : 'assistant',
    reply: result.reply || 'I could not complete that request.',
    ingestionId: result.ingestionId,
    draftActions: result.draftActions,
  };
}

function isOwnedWebConversation(conversation, baseKey) {
  return Boolean(conversation?.surface === 'web' && conversation.external_key && (
    conversation.external_key === baseKey || conversation.external_key.startsWith(`${baseKey}-`)
  ));
}

async function getAskConversation(req) {
  const ownerId = requireOwner(req);
  const baseKey = getBaseExternalKey(req);
  const headerId = req.get('X-YeneDesk-Conversation-Id');
  if (headerId && headerId.trim()) {
    const conversation = await getConversation(ownerId, Number(headerId.trim()));
    return isOwnedWebConversation(conversation, baseKey) ? conversation : null;
  }
  return getOrCreateConversation(ownerId, { surface: 'web', externalKey: baseKey });
}

async function runCloudAsk(req, conversation) {
  const ownerId = requireOwner(req);
  const config = await getAIConfig(ownerId);
  if (!config) throw createHttpError(400, 'Add an OpenAI, Anthropic, or Gemini API key in Settings before using AI.');
  const activeConversation = conversation || await getAskConversation(req);
  if (!activeConversation) throw createHttpError(404, 'Conversation not found');
  const result = await runAgent({
    surface: 'web',
    conversationId: activeConversation.id,
    input: { text: req.body.question },
    options: {
      requestId: `web:${activeConversation.id}:${Date.now()}`,
      config,
      observer: makeAIObserver(ownerId),
      workspace: makeAgentWorkspace(ownerId),
      scope: req.body.scope,
      contextRef: req.body.contextRef,
      ephemeralMessages: req.body.contextRef ? [{ role: 'user', content: `Context for this turn only: ${JSON.stringify(req.body.contextRef)}` }] : [],
    },
  });
  const payload = aiPayload(result);
  await appendMessage(ownerId, activeConversation.id, { role: 'user', content: req.body.question });
  await appendMessage(ownerId, activeConversation.id, { role: 'assistant', content: payload.reply, ingestion_id: payload.ingestionId });
  return payload;
}

router.get('/ai/calls', validate(aiCallsQuerySchema), asyncRoute(async (req, res) => {
  const params = [requireOwner(req)];
  const clauses = ['owner_id = $1'];
  if (req.query.since) {
    params.push(req.query.since);
    clauses.push(`created_at >= $${params.length}`);
  }
  if (req.query.until) {
    params.push(req.query.until);
    clauses.push(`created_at <= $${params.length}`);
  }
  if (req.query.purpose) {
    params.push(req.query.purpose);
    clauses.push(`call_purpose = $${params.length}`);
  }
  if (req.query.provider) {
    params.push(req.query.provider);
    clauses.push(`provider = $${params.length}`);
  }
  params.push(req.query.limit);
  const calls = await many(
    `select *
     from public.ai_calls
     where ${clauses.join(' and ')}
     order by created_at desc, id desc
     limit $${params.length}`,
    params,
  );
  res.json({ calls });
}));

router.post('/ai/ask', askLimiter, validate(askQuestionSchema), asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await runCloudAsk(req));
}));

router.get('/ai/conversations', validate(listConversationsQuerySchema), asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    conversations: await listConversations(requireOwner(req), {
      surface: 'web',
      externalKeyPrefix: getBaseExternalKey(req),
      limit: req.query.limit,
      offset: req.query.offset,
    }),
  });
}));

router.get('/ai/conversations/:id/messages', validate(messagePaginationSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const conversation = await getConversation(ownerId, req.params.id);
  if (!isOwnedWebConversation(conversation, getBaseExternalKey(req))) return notFound(res, 'Conversation');
  res.json({ messages: await listMessages(ownerId, req.params.id, req.query) });
}));

router.post('/ai/conversations', validate(createConversationBodySchema), asyncRoute(async (req, res) => {
  const conversation = await createConversation(requireOwner(req), {
    surface: 'web',
    externalKey: `${getBaseExternalKey(req)}-${crypto.randomUUID()}`,
    title: req.body.title || null,
  });
  res.json({ conversation });
}));

router.patch('/ai/conversations/:id', validate(renameConversationSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const conversation = await getConversation(ownerId, req.params.id);
  if (!isOwnedWebConversation(conversation, getBaseExternalKey(req))) return notFound(res, 'Conversation');
  res.json({ conversation: await renameConversation(ownerId, req.params.id, req.body.title) });
}));

router.delete('/ai/conversations/:id', validate(conversationIdParamSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const conversation = await getConversation(ownerId, req.params.id);
  if (!isOwnedWebConversation(conversation, getBaseExternalKey(req))) return notFound(res, 'Conversation');
  await deleteConversation(ownerId, req.params.id);
  res.status(204).send();
}));

// Integrations
router.get('/integrations/status', asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const [ai, telegram] = await Promise.all([getAIStatus(ownerId), getTelegramStatus(ownerId)]);
  res.json({ ...getIntegrationStatus(), user: { ai, telegram } });
}));

router.put('/integrations/ai/key', asyncRoute(async (req, res) => {
  const parsed = aiKeySchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid AI key settings.' });
  res.json({ ai: await saveAISecret(requireOwner(req), parsed.data) });
}));

router.delete('/integrations/ai/key', asyncRoute(async (req, res) => {
  await deleteSecret(requireOwner(req), 'ai');
  res.status(204).send();
}));

router.put('/integrations/telegram/key', asyncRoute(async (req, res) => {
  const parsed = telegramKeySchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid Telegram key settings.' });
  const ownerId = requireOwner(req);
  const telegram = await saveTelegramSecret(ownerId, parsed.data);
  if (webhookSecret && getTelegramWebhookUrl()) {
    setTelegramWebhook({ token: parsed.data.botToken, secretToken: webhookSecret }).catch(() => {});
  }
  res.json({ telegram });
}));

router.delete('/integrations/telegram/key', asyncRoute(async (req, res) => {
  await deleteSecret(requireOwner(req), 'telegram');
  res.status(204).send();
}));

router.post('/integrations/telegram/bind/start', asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const code = crypto.randomBytes(9).toString('base64url');
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  await query(
    `insert into public.telegram_bind_codes (owner_id, code_hash, expires_at)
     values ($1, $2, now() + interval '30 minutes')`,
    [ownerId, codeHash],
  );
  const secret = await getTelegramSecret(ownerId);
  const botUsername = secret?.botUsername || null;
  res.json({
    code,
    expiresInMinutes: 30,
    deepLink: botUsername ? `https://t.me/${botUsername}?start=${encodeURIComponent(code)}` : null,
  });
}));

router.get('/integrations/telegram/bindings', asyncRoute(async (req, res) => {
  res.json({
    bindings: await many(
      `select id, telegram_user_id, chat_id, username, first_name, last_name, created_at
       from public.telegram_bindings
       where owner_id = $1
       order by created_at desc`,
      [requireOwner(req)],
    ),
  });
}));

router.delete('/integrations/telegram/bindings/:id', asyncRoute(async (req, res) => {
  const result = await query('delete from public.telegram_bindings where owner_id = $1 and id = $2', [requireOwner(req), req.params.id]);
  if (result.rowCount === 0) return notFound(res, 'Telegram binding');
  return res.status(204).send();
}));

router.get('/integrations/telegram/webhook', asyncRoute(async (req, res) => {
  const secret = await getTelegramSecret(requireOwner(req));
  const webhookInfo = secret?.botToken
    ? await getTelegramWebhookInfo({ token: secret.botToken }).catch(() => null)
    : null;
  res.json({ webhookUrl: getTelegramWebhookUrl() || null, webhookInfo });
}));

function parseCallbackData(value) {
  const [prefix, action, id] = String(value || '').split(':');
  if (prefix !== 'ingestion' || !['confirm', 'cancel'].includes(action) || !/^\d+$/.test(id)) return null;
  return { action, ingestionId: Number(id) };
}

async function bindTelegramStart(message) {
  const match = /^\/start\s+([A-Za-z0-9_-]+)/.exec(String(message.text || '').trim());
  if (!match) return null;
  const codeHash = crypto.createHash('sha256').update(match[1]).digest('hex');
  const code = await one(
    `select private.consume_telegram_bind_code($1, $2, $3, $4, $5, $6) as owner_id`,
    [
      codeHash,
      String(message.from?.id || ''),
      String(message.chat?.id || ''),
      message.from?.username || null,
      message.from?.first_name || null,
      message.from?.last_name || null,
    ],
  );
  return code?.owner_id || null;
}

async function handleTelegramMessage(message) {
  const boundOwner = await bindTelegramStart(message);
  const binding = boundOwner
    ? {
      ownerId: boundOwner,
      ...(await runWithRlsContext(boundOwner, () => getTelegramSecret(boundOwner))),
    }
    : await getTelegramSecretByChatId(message.chat?.id);
  if (!binding?.ownerId || !binding?.botToken) return { ignored: true, reason: 'unbound' };

  return runWithRlsContext(binding.ownerId, async () => {
    if (boundOwner) {
      await sendTelegramMessage({ chatId: message.chat.id, text: 'Telegram is connected to your YeneDesk account.', options: { token: binding.botToken } });
      return { bound: true };
    }
    const aiConfig = await getAIConfig(binding.ownerId);
    if (!aiConfig) {
      await sendTelegramMessage({ chatId: message.chat.id, text: 'Add an AI key in YeneDesk Settings before using Telegram AI.', options: { token: binding.botToken } });
      return { ignored: true, reason: 'ai_not_configured' };
    }
    const input = await normalizeTelegramInput(message, { token: binding.botToken });
    const conversation = await getOrCreateConversation(binding.ownerId, { surface: 'telegram', externalKey: String(message.chat.id) });
    const result = await runAgent({
      surface: 'telegram',
      conversationId: conversation.id,
      input,
      options: {
        providerUserId: message.from?.id,
        providerChatId: message.chat?.id,
        providerMessageId: message.message_id,
        requestId: `telegram:${message.chat.id}:${message.message_id}`,
        config: aiConfig,
        observer: makeAIObserver(binding.ownerId),
        workspace: makeAgentWorkspace(binding.ownerId),
      },
    });
    await appendMessage(binding.ownerId, conversation.id, { role: 'user', content: input.text || message.text || message.caption || '' });
    if (!result.ingestionId) {
      const reply = result.reply || 'I could not complete that request.';
      await sendTelegramMessage({ chatId: message.chat.id, text: reply, options: { token: binding.botToken } });
      await appendMessage(binding.ownerId, conversation.id, { role: 'assistant', content: reply });
      return { query: hasTool(result, 'query_data') };
    }
    const ingestion = await getIngestion(binding.ownerId, result.ingestionId);
    const actions = result.draftActions || ingestion?.draft_actions || [];
    const previewText = actions.length ? formatPreviewMessage(actions) : result.reply;
    const preview = await sendTelegramMessage({
      chatId: message.chat.id,
      text: previewText,
      replyMarkup: buildPreviewKeyboard(result.ingestionId),
      options: { token: binding.botToken },
    });
    await setPreviewMessageId(binding.ownerId, result.ingestionId, preview.message_id);
    await appendMessage(binding.ownerId, conversation.id, { role: 'assistant', content: previewText });
    return { ingestionId: result.ingestionId, status: 'pending' };
  });
}

async function handleTelegramCallback(callbackQuery) {
  const parsed = parseCallbackData(callbackQuery.data);
  if (!parsed) return { ignored: true, reason: 'invalid_callback' };
  const callbackChatId = String(callbackQuery.message?.chat?.id || '');
  if (!callbackChatId) {
    return { ignored: true, reason: 'chat_mismatch' };
  }
  const ingestion = await getTelegramCallbackIngestion(parsed.ingestionId, callbackChatId);
  if (!ingestion) return { ignored: true, reason: 'missing_ingestion' };

  return runWithRlsContext(ingestion.owner_id, async () => {
    const secret = await getTelegramSecret(ingestion.owner_id);
    if (!secret?.botToken) return { ignored: true, reason: 'missing_bot_token' };
    const options = { token: secret.botToken };
    await answerTelegramCallbackQuery({ callbackQueryId: callbackQuery.id, text: parsed.action === 'confirm' ? 'Saving…' : 'Cancelling…', options });
    if (parsed.action === 'cancel') {
      const cancelled = await markIngestionStatus(ingestion.owner_id, ingestion.id, 'cancelled');
      await editTelegramMessageText({
        chatId: callbackQuery.message.chat.id,
        messageId: callbackQuery.message.message_id,
        text: formatPreviewMessage(cancelled.draft_actions, 'Cancelled. Nothing was created.'),
        replyMarkup: { inline_keyboard: [] },
        options,
      });
      return { status: 'cancelled' };
    }
    const applied = await applyIngestion(ingestion.owner_id, ingestion.id);
    await editTelegramMessageText({
      chatId: callbackQuery.message.chat.id,
      messageId: callbackQuery.message.message_id,
      text: formatPreviewMessage(applied.ingestion.draft_actions, 'Saved to the workspace.'),
      replyMarkup: { inline_keyboard: [] },
      options,
    });
    return { status: 'applied' };
  });
}

router.post('/integrations/telegram/webhook', asyncRoute(async (req, res) => {
  const incomingSecret = req.get('X-Telegram-Bot-Api-Secret-Token');
  if (webhookSecret && (!incomingSecret || !safeCompare(incomingSecret, webhookSecret))) {
    return res.status(401).json({ error: 'Invalid webhook secret' });
  }
  if (req.body?.message) await handleTelegramMessage(req.body.message);
  if (req.body?.callback_query) await handleTelegramCallback(req.body.callback_query);
  return res.json({ ok: true });
}));

// Commands
router.post('/commands/preview', validate(previewCommandSchema), (req, res, next) => {
  const parsed = parseCommand(req.body.text);
  if (!parsed) return next(createHttpError(422, 'Command could not be parsed'));
  return res.json(parsed);
});

router.post('/commands/execute', validate(executeCommandSchema), asyncRoute(async (req, res) => {
  const ownerId = requireOwner(req);
  const parsed = parseCommand(req.body.text);
  if (!parsed) throw createHttpError(422, 'Command could not be parsed');
  if (parsed.needsConfirmation && !req.body.confirmed) throw createHttpError(422, 'Command needs confirmation before execution');
  if (parsed.intent === 'navigation') return res.status(201).json({ ...parsed, result: { intent: 'navigation', route: parsed.route } });
  if (parsed.draft?.task) return res.status(201).json({ ...parsed, result: { intent: 'task', route: '/tasks', id: (await createTask(ownerId, parsed.draft.task)).id } });
  if (parsed.draft?.note) return res.status(201).json({ ...parsed, result: { intent: parsed.draft.note.kind === 'journal' ? 'journal' : 'note', route: '/notes', id: (await createNote(ownerId, parsed.draft.note)).id } });
  throw createHttpError(422, 'Command cannot be executed');
}));

// Public-v1 exclusions
router.use('/backup', (_req, res) => res.status(410).json({ error: 'Backup and export are not part of the public v1 launch.' }));
router.use('/export', (_req, res) => res.status(410).json({ error: 'Backup and export are not part of the public v1 launch.' }));

module.exports = router;
