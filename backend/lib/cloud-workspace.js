const crypto = require('node:crypto');
const { many, one, query, withTransaction } = require('./postgres');
const { deleteSecret } = require('./cloud-secrets');
const { sanitizeNoteHtml } = require('./sanitize');
const { htmlToText } = require('./html-to-text');
const { parseUserDate } = require('./datetime');
const { nextOccurrence, parseRule } = require('./recurrence');
const { addDays, nowInTimezone } = require('./dates');
const { logger } = require('./logger');
const { priceCall } = require('./ai/pricing');

const DEFAULT_SETTINGS = {
  'user.locale': 'en',
  'modules.finance.enabled': false,
  'modules.fitness.enabled': false,
  'modules.meal.enabled': false,
  'finance.currency': 'USD',
  'finance.default_quick_add_category_id': null,
  'journal.prompt': 'What happened today? What did you learn?',
  'dashboard.weather_location_id': null,
  log_retention_days: Number(process.env.LOG_RETENTION_DAYS || 30),
  max_upload_bytes: Number(process.env.MAX_UPLOAD_BYTES || 5_242_880),
};

const OWNER_EXPORTS = [
  {
    key: 'profile',
    sql: `select id, email, display_name, created_at, updated_at
          from public.profiles
          where id = $1`,
  },
  {
    key: 'user_settings',
    sql: `select key, value, updated_at
          from public.user_settings
          where owner_id = $1
          order by key`,
  },
  {
    key: 'user_secrets',
    sql: `select namespace, true as configured, created_at, updated_at
          from public.user_secrets
          where owner_id = $1
          order by namespace`,
  },
  { key: 'notes', sql: 'select * from public.notes where owner_id = $1 order by updated_at desc, id desc' },
  { key: 'note_tags', sql: 'select * from public.note_tags where owner_id = $1 order by note_id, tag' },
  { key: 'note_revisions', sql: 'select * from public.note_revisions where owner_id = $1 order by note_id, saved_at desc, id desc' },
  { key: 'notes_vec_meta', sql: 'select * from public.notes_vec_meta where owner_id = $1 order by note_id' },
  { key: 'tasks', sql: 'select * from public.tasks where owner_id = $1 order by created_at desc, id desc' },
  { key: 'ai_calls', sql: 'select * from public.ai_calls where owner_id = $1 order by created_at desc, id desc' },
  { key: 'ai_conversations', sql: 'select * from public.ai_conversations where owner_id = $1 order by updated_at desc, id desc' },
  { key: 'ai_messages', sql: 'select * from public.ai_messages where owner_id = $1 order by conversation_id, id' },
  { key: 'message_ingestions', sql: 'select * from public.message_ingestions where owner_id = $1 order by created_at desc, id desc' },
  { key: 'finance_categories', sql: 'select * from public.finance_categories where owner_id = $1 order by lower(name), id' },
  { key: 'finance_import_batches', sql: 'select * from public.finance_import_batches where owner_id = $1 order by imported_at desc, id desc' },
  { key: 'finance_transactions', sql: 'select * from public.finance_transactions where owner_id = $1 order by date desc, id desc' },
  { key: 'finance_budgets', sql: 'select * from public.finance_budgets where owner_id = $1 order by month desc, category_id' },
  { key: 'finance_recurring', sql: 'select * from public.finance_recurring where owner_id = $1 order by next_due_date asc, id' },
  { key: 'fitness_workouts', sql: 'select * from public.fitness_workouts where owner_id = $1 order by date desc, id desc' },
  { key: 'meal_recipes', sql: 'select * from public.meal_recipes where owner_id = $1 order by created_at desc, id desc' },
  { key: 'meal_plans', sql: 'select * from public.meal_plans where owner_id = $1 order by date desc, id desc' },
  { key: 'telegram_bindings', sql: 'select * from public.telegram_bindings where owner_id = $1 order by created_at desc' },
  {
    key: 'telegram_bind_codes',
    sql: `select id, owner_id, expires_at, consumed_at, created_at
          from public.telegram_bind_codes
          where owner_id = $1
          order by created_at desc`,
  },
];

const OWNER_DELETE_TABLES = [
  'telegram_bind_codes',
  'telegram_bindings',
  'ai_messages',
  'ai_conversations',
  'ai_calls',
  'message_ingestions',
  'note_tags',
  'note_revisions',
  'notes_vec_meta',
  'notes',
  'tasks',
  'finance_transactions',
  'finance_budgets',
  'finance_recurring',
  'finance_import_batches',
  'finance_categories',
  'fitness_workouts',
  'meal_plans',
  'meal_recipes',
  'user_settings',
];

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function ownerIdFromRequest(req) {
  const ownerId = req.userId || req.user?.id;
  if (!ownerId) {
    const error = new Error('Authentication required.');
    error.status = 401;
    error.expose = true;
    throw error;
  }
  return ownerId;
}

function rowToIntBool(row, fields) {
  if (!row) return null;
  const next = { ...row };
  for (const field of fields) next[field] = row[field] ? 1 : 0;
  return next;
}

function normalizeTag(tag) {
  return String(tag || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 50);
}

function normalizeTags(tags = []) {
  const normalized = [];
  for (const rawTag of tags || []) {
    const tag = normalizeTag(rawTag);
    if (!tag) {
      const error = new Error('Use tag names with letters, numbers, hyphens, or underscores');
      error.status = 400;
      error.expose = true;
      throw error;
    }
    normalized.push(tag);
  }
  return [...new Set(normalized)];
}

function noteProjection(alias = 'n') {
  return `
    ${alias}.id::int,
    ${alias}.title,
    ${alias}.content,
    ${alias}.content_text,
    ${alias}.kind,
    ${alias}.is_pinned,
    ${alias}.is_dashboard_pinned,
    to_char(${alias}.journal_date, 'YYYY-MM-DD') as journal_date,
    ${alias}.created_at,
    ${alias}.updated_at,
    ${alias}.deleted_at
  `;
}

function rowToNote(row) {
  const note = rowToIntBool(row, ['is_pinned', 'is_dashboard_pinned']);
  if (!note) return null;
  return {
    ...note,
    tags: Array.isArray(row.tags) ? row.tags.filter(Boolean) : [],
  };
}

async function selectNote(ownerId, id, client = { query }) {
  const result = await client.query(
    `select ${noteProjection('n')},
            coalesce(array_agg(nt.tag order by nt.tag) filter (where nt.tag is not null), '{}') as tags
     from public.notes n
     left join public.note_tags nt
       on nt.note_id = n.id
      and nt.owner_id = n.owner_id
     where n.owner_id = $1 and n.id = $2 and n.deleted_at is null
     group by n.id`,
    [ownerId, id],
  );
  return rowToNote(result.rows[0]);
}

async function replaceNoteTags(ownerId, noteId, tags, client = { query }) {
  const normalized = normalizeTags(tags);
  await client.query(
    'delete from public.note_tags where owner_id = $1 and note_id = $2',
    [ownerId, noteId],
  );
  for (const tag of normalized) {
    await client.query(
      `insert into public.note_tags (owner_id, note_id, tag)
       values ($1, $2, $3)
       on conflict do nothing`,
      [ownerId, noteId, tag],
    );
  }
  return normalized;
}

async function shouldSnapshotNote(ownerId, noteId, nextContent, client = { query }) {
  const result = await client.query(
    `select content_html, saved_at
     from public.note_revisions
     where owner_id = $1 and note_id = $2
     order by saved_at desc, id desc
     limit 1`,
    [ownerId, noteId],
  );
  const last = result.rows[0];
  if (!last) return true;
  const savedAt = new Date(last.saved_at).getTime();
  if (!Number.isNaN(savedAt) && Date.now() - savedAt > 5 * 60 * 1000) return true;
  return Math.abs(String(nextContent || '').length - String(last.content_html || '').length) > 1000;
}

async function snapshotNote(ownerId, note, client = { query }) {
  await client.query(
    `insert into public.note_revisions (owner_id, note_id, title, content_html, saved_at)
     values ($1, $2, $3, $4, now())`,
    [ownerId, note.id, note.title, note.content || ''],
  );
  await client.query(
    `delete from public.note_revisions
     where owner_id = $1
       and note_id = $2
       and id not in (
         select id
         from public.note_revisions
         where owner_id = $1 and note_id = $2
         order by saved_at desc, id desc
         limit 20
       )`,
    [ownerId, note.id],
  );
}

async function listNotes(ownerId, filters = {}) {
  const clauses = ['n.owner_id = $1', 'n.deleted_at is null'];
  const params = [ownerId];

  if (filters.kind) {
    params.push(filters.kind);
    clauses.push(`n.kind = $${params.length}`);
  }
  if (filters.tag) {
    params.push(normalizeTag(filters.tag));
    clauses.push(`exists (
      select 1 from public.note_tags f
      where f.owner_id = n.owner_id and f.note_id = n.id and f.tag = $${params.length}
    )`);
  }
  if (filters.pinned === 'list') clauses.push('n.is_pinned = true');
  if (filters.pinned === 'dashboard') clauses.push('n.is_dashboard_pinned = true');

  const rows = await many(
    `select ${noteProjection('n')},
            coalesce(array_agg(nt.tag order by nt.tag) filter (where nt.tag is not null), '{}') as tags
     from public.notes n
     left join public.note_tags nt on nt.owner_id = n.owner_id and nt.note_id = n.id
     where ${clauses.join(' and ')}
     group by n.id
     order by n.is_pinned desc, n.updated_at desc`,
    params,
  );
  return rows.map(rowToNote);
}

async function searchNotes(ownerId, { q, limit = 20, offset = 0 }) {
  const term = String(q || '').trim();
  if (!term) return [];
  const rows = await many(
    `select ${noteProjection('n')},
            coalesce(array_agg(nt.tag order by nt.tag) filter (where nt.tag is not null), '{}') as tags,
            ts_rank(n.search_vector, plainto_tsquery('simple', $2)) as rank
     from public.notes n
     left join public.note_tags nt on nt.owner_id = n.owner_id and nt.note_id = n.id
     where n.owner_id = $1
       and n.deleted_at is null
       and (
         n.search_vector @@ plainto_tsquery('simple', $2)
         or lower(n.title) like lower($3)
         or lower(n.content_text) like lower($3)
       )
     group by n.id
     order by rank desc nulls last, n.updated_at desc
     limit $4 offset $5`,
    [ownerId, term, `%${term}%`, limit, offset],
  );
  return rows.map(rowToNote);
}

async function createNote(ownerId, payload, clientArg) {
  const safeContent = sanitizeNoteHtml(payload.content || '');
  const run = async (client) => {
    if (payload.is_dashboard_pinned) {
      await client.query(
        `update public.notes
         set is_dashboard_pinned = false, updated_at = now()
         where owner_id = $1 and is_dashboard_pinned = true and deleted_at is null`,
        [ownerId],
      );
    }

    const result = await client.query(
      `insert into public.notes (
         owner_id, title, content, content_text, kind, is_pinned,
         is_dashboard_pinned, journal_date, created_at, updated_at
       )
       values ($1, $2, $3, $4, $5, $6, $7, $8, now(), now())
       returning id`,
      [
        ownerId,
        payload.title,
        safeContent,
        htmlToText(safeContent),
        payload.kind || 'note',
        Boolean(payload.is_pinned),
        Boolean(payload.is_dashboard_pinned),
        payload.journal_date || null,
      ],
    );
    const id = result.rows[0].id;
    await replaceNoteTags(ownerId, id, payload.tags || [], client);
    return selectNote(ownerId, id, client);
  };
  return clientArg ? run(clientArg) : withTransaction(run);
}

async function updateNote(ownerId, id, payload) {
  return withTransaction(async (client) => {
    const current = await selectNote(ownerId, id, client);
    if (!current) return null;

    const fields = [];
    const params = [ownerId, id];
    function setField(sql, value) {
      params.push(value);
      fields.push(`${sql} = $${params.length}`);
    }

    if (payload.title !== undefined) setField('title', payload.title);
    if (payload.content !== undefined) {
      const safeContent = payload.content === null ? null : sanitizeNoteHtml(payload.content);
      if (safeContent !== current.content && await shouldSnapshotNote(ownerId, id, safeContent, client)) {
        await snapshotNote(ownerId, current, client);
      }
      setField('content', safeContent);
      setField('content_text', safeContent === null ? '' : htmlToText(safeContent));
    }
    if (payload.kind !== undefined) setField('kind', payload.kind);
    if (payload.is_pinned !== undefined) setField('is_pinned', Boolean(payload.is_pinned));
    if (payload.is_dashboard_pinned !== undefined) {
      if (payload.is_dashboard_pinned) {
        await client.query(
          `update public.notes
           set is_dashboard_pinned = false, updated_at = now()
           where owner_id = $1 and id <> $2 and is_dashboard_pinned = true and deleted_at is null`,
          [ownerId, id],
        );
      }
      setField('is_dashboard_pinned', Boolean(payload.is_dashboard_pinned));
    }
    if (payload.journal_date !== undefined) setField('journal_date', payload.journal_date || null);

    if (fields.length) {
      await client.query(
        `update public.notes
         set ${fields.join(', ')}, updated_at = now()
         where owner_id = $1 and id = $2 and deleted_at is null`,
        params,
      );
    }
    if (payload.tags !== undefined) {
      await replaceNoteTags(ownerId, id, payload.tags, client);
    }

    return selectNote(ownerId, id, client);
  });
}

async function deleteNote(ownerId, id) {
  const result = await query(
    `update public.notes
     set deleted_at = now(), updated_at = now()
     where owner_id = $1 and id = $2 and deleted_at is null`,
    [ownerId, id],
  );
  return result.rowCount > 0;
}

async function getOrCreateTodayJournal(ownerId) {
  const date = todayString();
  const settings = await getSettings(ownerId);
  const prompt = settings.values['journal.prompt'] || DEFAULT_SETTINGS['journal.prompt'];
  const content = sanitizeNoteHtml(`<p>${prompt}</p>`);
  return withTransaction(async (client) => {
    const result = await client.query(
      `insert into public.notes (
         owner_id, title, content, content_text, kind, journal_date, created_at, updated_at
       )
       values ($1, $2, $3, $4, 'journal', $5, now(), now())
       on conflict (owner_id, journal_date) where journal_date is not null
       do update set
         deleted_at = null,
         updated_at = now()
       returning id`,
      [ownerId, `Journal · ${date}`, content, htmlToText(content), date],
    );
    return selectNote(ownerId, result.rows[0].id, client);
  });
}

async function listNoteTags(ownerId) {
  const rows = await many(
    `select nt.tag, count(*)::int as count
     from public.note_tags nt
     join public.notes n on n.owner_id = nt.owner_id and n.id = nt.note_id
     where nt.owner_id = $1 and n.deleted_at is null
     group by nt.tag
     order by count desc, nt.tag asc`,
    [ownerId],
  );
  return rows;
}

async function renameNoteTag(ownerId, fromTag, toTag) {
  const from = normalizeTag(fromTag);
  const to = normalizeTag(toTag);
  if (!from || !to) {
    const error = new Error('Use a valid tag name');
    error.status = 400;
    error.expose = true;
    throw error;
  }
  await withTransaction(async (client) => {
    const rows = await client.query(
      'select note_id from public.note_tags where owner_id = $1 and tag = $2',
      [ownerId, from],
    );
    for (const row of rows.rows) {
      await client.query(
        `insert into public.note_tags (owner_id, note_id, tag)
         values ($1, $2, $3)
         on conflict do nothing`,
        [ownerId, row.note_id, to],
      );
    }
    await client.query(
      'delete from public.note_tags where owner_id = $1 and tag = $2',
      [ownerId, from],
    );
  });
  return { from, to };
}

async function deleteNoteTag(ownerId, tag) {
  await query(
    'delete from public.note_tags where owner_id = $1 and tag = $2',
    [ownerId, normalizeTag(tag)],
  );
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
  if (monthlyDay) return `monthly:${Math.max(1, Math.min(31, Number(monthlyDay[1])))}@09:00`;
  if (/\b(every\s+month|monthly)\b/.test(lower)) return 'monthly:1@09:00';
  const yearly = /\bevery\s+year\s+(?:on\s+)?(\d{1,2})[/-](\d{1,2})\b/.exec(lower);
  if (yearly) return `yearly:${Number(yearly[1])}-${Number(yearly[2])}@09:00`;
  return null;
}

const CLOUD_RECURRENCE_UNAVAILABLE_MESSAGE = 'Recurrence is unavailable in cloud beta.';

function hasExplicitRecurrence(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function assertCloudRecurrenceAvailable(value) {
  if (!hasExplicitRecurrence(value)) return;
  throw exposedError(410, CLOUD_RECURRENCE_UNAVAILABLE_MESSAGE);
}

function nextDueFromRule(ruleText) {
  const parsed = parseRule(ruleText);
  if (!parsed) return null;
  return nextOccurrence(parsed, new Date(Date.now() - 60 * 1000), process.env.TZ || 'UTC').toISOString();
}

function taskProjection(alias = 't') {
  return `
    ${alias}.id::int,
    ${alias}.content,
    ${alias}.is_completed,
    ${alias}.completed_at,
    ${alias}.due_date,
    ${alias}.original_due_date,
    ${alias}.type,
    ${alias}.sort_order,
    ${alias}.recurrence_rule,
    ${alias}.recurrence_group_id,
    ${alias}.parent_task_id::int,
    ${alias}.created_at,
    ${alias}.updated_at,
    ${alias}.deleted_at
  `;
}

function rowToTask(row) {
  const task = rowToIntBool(row, ['is_completed']);
  if (!task) return null;
  return {
    ...task,
    subtask_count: Number(row.subtask_count || 0),
    completed_subtask_count: Number(row.completed_subtask_count || 0),
  };
}

async function selectTask(ownerId, id, client = { query }) {
  const result = await client.query(
    `select ${taskProjection('t')},
            count(c.id)::int as subtask_count,
            coalesce(sum(case when c.is_completed then 1 else 0 end), 0)::int as completed_subtask_count
     from public.tasks t
     left join public.tasks c
       on c.owner_id = t.owner_id and c.parent_task_id = t.id and c.deleted_at is null
     where t.owner_id = $1 and t.id = $2 and t.deleted_at is null
     group by t.id`,
    [ownerId, id],
  );
  return rowToTask(result.rows[0]);
}

async function listTasks(ownerId, filters = {}) {
  const clauses = ['t.owner_id = $1', 't.deleted_at is null'];
  const params = [ownerId];
  const today = todayString();

  if (filters.type) {
    params.push(filters.type);
    clauses.push(`t.type = $${params.length}`);
  }
  if (filters.completed !== undefined) {
    params.push(Boolean(filters.completed));
    clauses.push(`t.is_completed = $${params.length}`);
  }
  if (filters.parent_id !== undefined) {
    params.push(filters.parent_id);
    clauses.push(`t.parent_task_id = $${params.length}`);
  } else if (['today', 'upcoming', 'done'].includes(filters.view)) {
    clauses.push('t.parent_task_id is null');
  }
  if (filters.recurrence_group_id) {
    params.push(filters.recurrence_group_id);
    clauses.push(`t.recurrence_group_id = $${params.length}`);
  }
  if (filters.q) {
    params.push(`%${String(filters.q).toLowerCase()}%`);
    clauses.push(`lower(t.content) like $${params.length}`);
  }

  if (filters.view === 'today') {
    params.push(today);
    clauses.push(`t.is_completed = false and (
      (t.due_date is not null and t.due_date::date <= $${params.length}::date)
      or (t.due_date is null and t.created_at >= now() - interval '1 day')
    )`);
  } else if (filters.view === 'upcoming') {
    params.push(today);
    clauses.push(`t.is_completed = false and t.due_date is not null and t.due_date::date > $${params.length}::date`);
  } else if (filters.view === 'done') {
    clauses.push("t.is_completed = true and coalesce(t.completed_at, t.updated_at, t.created_at) >= now() - interval '14 days'");
  }

  let orderBy = `
    order by
      t.is_completed asc,
      case when t.due_date is null then 1 else 0 end asc,
      t.due_date asc nulls last,
      t.sort_order asc,
      t.created_at desc
  `;
  if (filters.view === 'done') orderBy = 'order by coalesce(t.completed_at, t.updated_at, t.created_at) desc';
  if (filters.view === 'all') orderBy = 'order by t.is_completed asc, t.updated_at desc, t.created_at desc';

  const limitSql = filters.limit !== undefined ? `limit $${params.push(filters.limit)}` : '';
  const rows = await many(
    `select ${taskProjection('t')},
            count(c.id)::int as subtask_count,
            coalesce(sum(case when c.is_completed then 1 else 0 end), 0)::int as completed_subtask_count
     from public.tasks t
     left join public.tasks c
       on c.owner_id = t.owner_id and c.parent_task_id = t.id and c.deleted_at is null
     where ${clauses.join(' and ')}
     group by t.id
     ${orderBy}
     ${limitSql}`,
    params,
  );
  return rows.map(rowToTask);
}

async function createTask(ownerId, payload, clientArg) {
  const run = async (client) => {
    const createdAt = new Date().toISOString();
    const parentTaskId = payload.parent_task_id
      ? await assertOwnedTaskParent(ownerId, payload.parent_task_id, client)
      : null;
    const recurrenceRule = payload.recurrence_rule || inferRecurrenceRule(payload.content);
    assertCloudRecurrenceAvailable(recurrenceRule);
    const dueDate = isoOrParsedDate(payload.due_date) || (recurrenceRule ? nextDueFromRule(recurrenceRule) : null);
    const recurrenceGroupId = recurrenceRule
      ? payload.recurrence_group_id || crypto.randomUUID()
      : payload.recurrence_group_id || null;
    const completed = Boolean(payload.is_completed);
    const inserted = await client.query(
      `insert into public.tasks (
         owner_id, content, type, due_date, recurrence_rule,
         recurrence_group_id, parent_task_id, is_completed,
         completed_at, created_at, updated_at
       )
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
       returning id`,
      [
        ownerId,
        payload.content,
        payload.type || 'general',
        dueDate,
        recurrenceRule || null,
        recurrenceGroupId,
        parentTaskId,
        completed,
        completed ? createdAt : null,
        createdAt,
      ],
    );
    const taskId = inserted.rows[0].id;
    for (const subtask of payload.subtasks || []) {
      await client.query(
        `insert into public.tasks (
           owner_id, content, type, parent_task_id, created_at, updated_at
         )
         values ($1, $2, 'general', $3, $4, $4)`,
        [ownerId, subtask, taskId, createdAt],
      );
    }
    return selectTask(ownerId, taskId, client);
  };

  return clientArg ? run(clientArg) : withTransaction(run);
}

async function updateTask(ownerId, id, payload) {
  return withTransaction(async (client) => {
    const current = await selectTask(ownerId, id, client);
    if (!current) return null;
    assertCloudRecurrenceAvailable(payload.recurrence_rule);
    if (payload.parent_task_id) {
      await assertOwnedTaskParent(ownerId, payload.parent_task_id, client, id);
    }
    const fields = [];
    const params = [ownerId, id];
    function setField(field, value) {
      params.push(value);
      fields.push(`${field} = $${params.length}`);
    }
    for (const field of ['content', 'type', 'recurrence_rule', 'parent_task_id', 'sort_order']) {
      if (payload[field] !== undefined) setField(field, payload[field]);
    }
    if (payload.due_date !== undefined) setField('due_date', isoOrParsedDate(payload.due_date));
    if (payload.is_completed !== undefined) {
      const completed = Boolean(payload.is_completed);
      setField('is_completed', completed);
      setField('completed_at', completed ? new Date().toISOString() : null);
    }
    await client.query(
      `update public.tasks
       set ${fields.join(', ')}, updated_at = now()
       where owner_id = $1 and id = $2 and deleted_at is null`,
      params,
    );
    return selectTask(ownerId, id, client);
  });
}

async function setTaskComplete(ownerId, id, completed) {
  const result = await query(
    `update public.tasks
     set is_completed = $3,
         completed_at = case when $3 then now() else null end,
         updated_at = now()
     where owner_id = $1 and id = $2 and deleted_at is null`,
    [ownerId, id, Boolean(completed)],
  );
  if (result.rowCount === 0) return null;
  return selectTask(ownerId, id);
}

async function toggleTask(ownerId, id) {
  const current = await selectTask(ownerId, id);
  if (!current) return null;
  return setTaskComplete(ownerId, id, !current.is_completed);
}

async function deleteTask(ownerId, id) {
  const result = await query(
    `update public.tasks
     set deleted_at = now(), updated_at = now()
     where owner_id = $1 and id = $2 and deleted_at is null`,
    [ownerId, id],
  );
  return result.rowCount > 0;
}

async function reorderTasks(ownerId, ids) {
  await withTransaction(async (client) => {
    for (const [index, id] of ids.entries()) {
      await client.query(
        `update public.tasks
         set sort_order = $3, updated_at = now()
         where owner_id = $1 and id = $2 and deleted_at is null`,
        [ownerId, id, index],
      );
    }
  });
}

function settingsDefaults() {
  return {
    ...DEFAULT_SETTINGS,
    'user.timezone': process.env.TZ || 'UTC',
  };
}

async function getSettings(ownerId) {
  const rows = await many(
    'select key, value from public.user_settings where owner_id = $1',
    [ownerId],
  );
  const values = settingsDefaults();
  for (const row of rows) values[row.key] = row.value;
  return { values };
}

async function saveSettings(ownerId, values) {
  await withTransaction(async (client) => {
    for (const [key, value] of Object.entries(values)) {
      await client.query(
        `insert into public.user_settings (owner_id, key, value, updated_at)
         values ($1, $2, $3::jsonb, now())
         on conflict (owner_id, key) do update set
           value = excluded.value,
           updated_at = excluded.updated_at`,
        [ownerId, key, JSON.stringify(value)],
      );
    }
  });
  return getSettings(ownerId);
}

async function enableModule(ownerId, moduleName, client = { query }) {
  if (!['finance', 'fitness', 'meal'].includes(moduleName)) return;
  await client.query(
    `insert into public.user_settings (owner_id, key, value, updated_at)
     values ($1, $2, 'true'::jsonb, now())
     on conflict (owner_id, key) do update set
       value = excluded.value,
       updated_at = excluded.updated_at`,
    [ownerId, `modules.${moduleName}.enabled`],
  );
}

async function createProfileIfMissing(user) {
  if (!user?.id) return;
  await query(
    `insert into public.profiles (id, email, updated_at)
     values ($1, $2, now())
     on conflict (id) do update set
       email = excluded.email,
       updated_at = excluded.updated_at`,
    [user.id, user.email || ''],
  );
}

function resolveToday({ tz, today } = {}) {
  if (typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today)) return today;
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
      const dayOfWeek = new Date(`${today}T00:00:00.000Z`).getUTCDay();
      const monday = addDays(today, -(dayOfWeek === 0 ? 6 : dayOfWeek - 1));
      return { start: monday, end: addDays(monday, 6) };
    }
    case 'this_month': {
      const firstDay = `${year}-${String(month).padStart(2, '0')}-01`;
      const lastDay = `${year}-${String(month).padStart(2, '0')}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`;
      return { start: firstDay, end: lastDay };
    }
    case 'all':
    default:
      return { start: null, end: null };
  }
}

function resolveQueryDateRange(payload, defaultPeriod) {
  if (payload.start_date && payload.end_date) return { start: payload.start_date, end: payload.end_date };
  return resolveDateRange(payload.period || defaultPeriod, {
    tz: payload.tz,
    today: payload.today,
  });
}

function appendDateFilter({ clauses, params, column, start, end }) {
  if (!start) return;
  params.push(start, end);
  clauses.push(`${column}::date between $${params.length - 1}::date and $${params.length}::date`);
}

async function cloudQueryTasks(ownerId, payload = {}) {
  const { start, end } = resolveQueryDateRange(payload, 'all');
  const filters = {};
  if (payload.filter) filters.q = payload.filter;
  const clauses = ['owner_id = $1', 'deleted_at is null'];
  const params = [ownerId];
  if (payload.filter && ['reminder', 'focus', 'general'].includes(String(payload.filter).toLowerCase())) {
    params.push(String(payload.filter).toLowerCase());
    clauses.push(`type = $${params.length}`);
  } else if (payload.filter) {
    params.push(`%${String(payload.filter).toLowerCase()}%`);
    clauses.push(`lower(content) like $${params.length}`);
  }
  appendDateFilter({ clauses, params, column: 'coalesce(due_date, created_at)', start, end });
  const items = await many(
    `select id::int, content, type, due_date, is_completed, completed_at, recurrence_rule
     from public.tasks
     where ${clauses.join(' and ')}
     order by is_completed asc, due_date asc nulls last, created_at desc
     limit 20`,
    params,
  );
  const completed = items.filter((item) => item.is_completed).length;
  return { total: items.length, completed, pending: items.length - completed, items: items.map((row) => rowToIntBool(row, ['is_completed'])) };
}

async function cloudQueryNotes(ownerId, payload = {}) {
  const { start, end } = resolveQueryDateRange(payload, 'all');
  const clauses = ['owner_id = $1', 'deleted_at is null'];
  const params = [ownerId];
  const filter = String(payload.filter || '').trim();
  if (filter && ['note', 'journal'].includes(filter.toLowerCase())) {
    params.push(filter.toLowerCase());
    clauses.push(`kind = $${params.length}`);
  } else if (filter) {
    params.push(`%${filter.toLowerCase()}%`);
    clauses.push(`(lower(title) like $${params.length} or lower(content_text) like $${params.length})`);
  }
  appendDateFilter({ clauses, params, column: 'created_at', start, end });
  const projection = payload.include_content_full
    ? 'content_text as content, left(content_text, 240) as content_preview'
    : 'left(content_text, 240) as content_preview';
  const items = await many(
    `select id::int, title, kind, ${projection}, created_at
     from public.notes
     where ${clauses.join(' and ')}
     order by created_at desc
     limit 20`,
    params,
  );
  return { total: items.length, items };
}

async function cloudQueryFitness(ownerId, payload = {}) {
  const { start, end } = resolveQueryDateRange(payload, 'this_week');
  const clauses = ['owner_id = $1'];
  const params = [ownerId];
  appendDateFilter({ clauses, params, column: 'date', start, end });
  const stats = await one(
    `select count(*)::int as "totalWorkouts",
            coalesce(sum(duration_minutes), 0)::int as "totalDuration",
            coalesce(sum(calories_burned), 0)::int as "totalCalories",
            coalesce(sum(steps), 0)::int as "totalSteps"
     from public.fitness_workouts
     where ${clauses.join(' and ')}`,
    params,
  );
  const workouts = await many(
    `select *
     from public.fitness_workouts
     where ${clauses.join(' and ')}
     order by date desc
     limit 10`,
    params,
  );
  return { ...stats, workouts };
}

async function cloudQueryFinance(ownerId, payload = {}) {
  const { start, end } = resolveQueryDateRange(payload, 'this_week');
  const clauses = ['t.owner_id = $1', 't.deleted_at is null'];
  const params = [ownerId];
  appendDateFilter({ clauses, params, column: 't.date', start, end });
  if (payload.filter) {
    params.push(`%${String(payload.filter).toLowerCase()}%`);
    clauses.push(`lower(c.name) like $${params.length}`);
  }
  const byCategory = await many(
    `select c.name, c.kind, coalesce(sum(t.amount), 0)::float as total, count(*)::int as count
     from public.finance_transactions t
     join public.finance_categories c
       on c.owner_id = t.owner_id and c.id = t.category_id
     where ${clauses.join(' and ')}
     group by c.id, c.name, c.kind
     order by sum(t.amount) desc
     limit 10`,
    params,
  );
  let totalIncome = 0;
  let totalExpense = 0;
  for (const row of byCategory) {
    if (row.kind === 'income') totalIncome += Number(row.total || 0);
    else totalExpense += Number(row.total || 0);
  }
  return { totalIncome, totalExpense, net: totalIncome - totalExpense, byCategory };
}

async function cloudQueryMeals(ownerId, payload = {}) {
  const { start, end } = resolveQueryDateRange(payload, 'this_week');
  const clauses = ['mp.owner_id = $1', 'mp.deleted_at is null', '(mr.id is null or mr.deleted_at is null)'];
  const params = [ownerId];
  appendDateFilter({ clauses, params, column: 'mp.date', start, end });
  const plans = await many(
    `select mp.*, mr.title as recipe_title
     from public.meal_plans mp
     left join public.meal_recipes mr on mr.owner_id = mp.owner_id and mr.id = mp.recipe_id
     where ${clauses.join(' and ')}
     order by mp.date desc, mp.type asc
     limit 20`,
    params,
  );
  return { total: plans.length, plans };
}

async function executeQuery(ownerId, payload = {}) {
  switch (payload.module) {
    case 'tasks':
      return cloudQueryTasks(ownerId, payload);
    case 'notes':
      return cloudQueryNotes(ownerId, payload);
    case 'fitness':
      return cloudQueryFitness(ownerId, payload);
    case 'finance':
      return cloudQueryFinance(ownerId, payload);
    case 'meals':
      return cloudQueryMeals(ownerId, payload);
    default:
      return { error: `Unknown module: ${payload.module}` };
  }
}

async function executeNotesSemantic(ownerId, payload = {}) {
  const queryText = String(payload.query || '').trim();
  if (!queryText) return { error: 'empty_query' };
  const rows = await searchNotes(ownerId, { q: queryText, limit: payload.top_k || 5, offset: 0 });
  return {
    total: rows.length,
    items: rows.map((note) => ({
      id: note.id,
      title: note.title,
      kind: note.kind,
      content_preview: note.content_text?.slice(0, 240) || '',
      created_at: note.created_at,
    })),
  };
}

function recentCutoffDate({ withinDays, today, tz }) {
  const numeric = Number(withinDays);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return addDays(today || nowInTimezone(tz || 'UTC'), -Math.trunc(numeric));
}

function recentMatchParams(ownerId, { contains, withinDays, date, today, tz }, columns, dateColumn) {
  const clauses = ['owner_id = $1'];
  const params = [ownerId];
  const normalizedContains = String(contains || '').trim().toLowerCase();
  if (normalizedContains) {
    params.push(`%${normalizedContains}%`);
    clauses.push(`(${columns.map((column) => `lower(coalesce(${column}, '')) like $${params.length}`).join(' or ')})`);
  }
  const normalizedDate = String(date || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
    params.push(normalizedDate);
    clauses.push(`${dateColumn}::date = $${params.length}::date`);
  } else {
    const cutoff = recentCutoffDate({ withinDays, today, tz });
    if (cutoff) {
      params.push(cutoff);
      clauses.push(`${dateColumn}::date >= $${params.length}::date`);
    }
  }
  return { clauses, params };
}

async function findRecentTask(ownerId, options = {}) {
  const { clauses, params } = recentMatchParams(ownerId, options, ['content'], 'coalesce(due_date, created_at)');
  clauses.push('deleted_at is null');
  const row = await one(
    `select id::int, content, type, due_date
     from public.tasks
     where ${clauses.join(' and ')}
     order by coalesce(due_date, created_at) desc, id desc
     limit 1`,
    params,
  );
  return row ? { id: row.id, summary: [row.content, row.type, row.due_date].filter(Boolean).join(' - ') } : null;
}

async function findRecentTransaction(ownerId, options = {}) {
  const { clauses, params } = recentMatchParams(ownerId, options, ['t.note', 'c.name'], 't.date');
  clauses[0] = 't.owner_id = $1';
  clauses.push('t.deleted_at is null');
  const row = await one(
    `select t.id::int, t.amount, t.date, t.note, c.name as category_name
     from public.finance_transactions t
     join public.finance_categories c on c.owner_id = t.owner_id and c.id = t.category_id
     where ${clauses.join(' and ')}
     order by t.date desc, t.id desc
     limit 1`,
    params,
  );
  return row ? { id: row.id, summary: [row.date, row.category_name, row.amount, row.note].filter(Boolean).join(' - ') } : null;
}

async function findRecentWorkout(ownerId, options = {}) {
  const { clauses, params } = recentMatchParams(ownerId, options, ['type', 'note'], 'date');
  const row = await one(
    `select id::int, date, type, duration_minutes, note
     from public.fitness_workouts
     where ${clauses.join(' and ')}
     order by date desc, id desc
     limit 1`,
    params,
  );
  return row ? { id: row.id, summary: [row.date, row.type, row.duration_minutes ? `${row.duration_minutes} min` : '', row.note].filter(Boolean).join(' - ') } : null;
}

async function findRecentMeal(ownerId, options = {}) {
  const { clauses, params } = recentMatchParams(ownerId, options, ['mp.type', 'mp.note', 'mr.title'], 'mp.date');
  clauses[0] = 'mp.owner_id = $1';
  clauses.push('mp.deleted_at is null');
  const row = await one(
    `select mp.id::int, mp.date, mp.type, mp.note, mr.title as recipe_title
     from public.meal_plans mp
     left join public.meal_recipes mr on mr.owner_id = mp.owner_id and mr.id = mp.recipe_id
     where ${clauses.join(' and ')}
     order by mp.date desc, mp.id desc
     limit 1`,
    params,
  );
  return row ? { id: row.id, summary: [row.date, row.type, row.recipe_title, row.note].filter(Boolean).join(' - ') } : null;
}

async function loadThread(ownerId, conversationId) {
  return many(
    `select role, content, tool_name, tool_result_json
     from public.ai_messages
     where owner_id = $1 and conversation_id = $2
     order by id desc
     limit 20`,
    [ownerId, conversationId],
  ).then((rows) => rows.reverse());
}

async function createIngestion(ownerId, payload) {
  const expiresAt = payload.expiresAt || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const params = [
    ownerId,
    payload.provider,
    String(payload.providerUserId),
    String(payload.providerChatId),
    String(payload.providerMessageId),
    payload.rawText || '',
    JSON.stringify(payload.draftActions || []),
    payload.status || 'pending',
    payload.errorMessage || null,
    expiresAt,
  ];
  const inserted = await one(
    `insert into public.message_ingestions (
       owner_id, provider, provider_user_id, provider_chat_id,
       provider_message_id, raw_text, draft_actions_json, status,
       error_message, expires_at
     )
     values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)
     on conflict (owner_id, provider, provider_chat_id, provider_message_id)
     do update set
       raw_text = excluded.raw_text,
       draft_actions_json = excluded.draft_actions_json,
       status = excluded.status,
       error_message = excluded.error_message,
       expires_at = excluded.expires_at
     where public.message_ingestions.status = 'pending'
       and (public.message_ingestions.expires_at is null or public.message_ingestions.expires_at > now())
     returning *`,
    params,
  );
  if (inserted) return rowToIngestion(inserted);
  return rowToIngestion(await one(
    `select *
       from public.message_ingestions
      where owner_id = $1
        and provider = $2
        and provider_chat_id = $3
        and provider_message_id = $4`,
    [ownerId, payload.provider, String(payload.providerChatId), String(payload.providerMessageId)],
  ));
}

function rowToIngestion(row) {
  if (!row) return null;
  return {
    ...row,
    id: Number(row.id),
    owner_id: row.owner_id,
    draft_actions: Array.isArray(row.draft_actions_json) ? row.draft_actions_json : [],
  };
}

async function getIngestion(ownerId, id) {
  return rowToIngestion(await one(
    `select * from public.message_ingestions
     where owner_id = $1 and id = $2`,
    [ownerId, id],
  ));
}

async function getIngestionByIdAnyOwner(id) {
  return rowToIngestion(await one(
    'select * from public.message_ingestions where id = $1',
    [id],
  ));
}

async function getTelegramCallbackIngestion(id, chatId) {
  return rowToIngestion(await one(
    'select * from private.get_telegram_callback_ingestion($1, $2)',
    [id, String(chatId)],
  ));
}

function isExpiredIngestion(ingestion) {
  if (!ingestion?.expires_at) return false;
  return new Date(ingestion.expires_at).getTime() <= Date.now();
}

async function markIngestionStatus(ownerId, id, status, errorMessage = null) {
  const pendingOnly = ['cancelled', 'expired'].includes(status)
    ? "and status = 'pending' and (expires_at is null or expires_at > now())"
    : '';
  return rowToIngestion(await one(
    `update public.message_ingestions
     set status = $3,
         error_message = $4,
         applied_at = case when $3 = 'applied' then now() else applied_at end
     where owner_id = $1 and id = $2 ${pendingOnly}
     returning *`,
    [ownerId, id, status, errorMessage],
  ));
}

async function replaceDraftActions(ownerId, id, draftActions) {
  return rowToIngestion(await one(
    `update public.message_ingestions
     set draft_actions_json = $3::jsonb
     where owner_id = $1
       and id = $2
       and status = 'pending'
       and (expires_at is null or expires_at > now())
     returning *`,
    [ownerId, id, JSON.stringify(draftActions || [])],
  ));
}

async function setPreviewMessageId(ownerId, id, previewMessageId) {
  return rowToIngestion(await one(
    `update public.message_ingestions
     set preview_message_id = $3
     where owner_id = $1 and id = $2
     returning *`,
    [ownerId, id, String(previewMessageId)],
  ));
}

async function listIngestions(ownerId, { statuses, limit = 20 } = {}) {
  return many(
    `select *
     from public.message_ingestions
     where owner_id = $1 and status = any($2::text[])
     order by created_at desc, id desc
     limit $3`,
    [ownerId, statuses, limit],
  ).then((rows) => rows.map(rowToIngestion));
}

async function ensureFinanceCategory(ownerId, name, kind = 'expense', client = { query }) {
  const normalized = String(name || '').trim() || 'General';
  const existing = await client.query(
    `select id
     from public.finance_categories
     where owner_id = $1 and lower(name) = lower($2) and kind = $3
     limit 1`,
    [ownerId, normalized, kind],
  );
  if (existing.rows[0]) return existing.rows[0].id;
  const inserted = await client.query(
    `insert into public.finance_categories (owner_id, name, kind)
     values ($1, $2, $3)
     returning id`,
    [ownerId, normalized, kind],
  );
  return inserted.rows[0].id;
}

function hasActionField(action, field) {
  return Object.prototype.hasOwnProperty.call(action, field);
}

function pushActionField(action, fields, values, field, value = action[field]) {
  if (!hasActionField(action, field)) return;
  values.push(value);
  fields.push(`${field} = $${values.length + 2}`);
}

function requireChangedRow(result, entity) {
  if (result.rowCount > 0) return;
  const error = new Error(`${entity} target not found`);
  error.status = 404;
  error.expose = true;
  throw error;
}

function exposedError(status, message) {
  const error = new Error(message);
  error.status = status;
  error.expose = true;
  return error;
}

function conflictError(message) {
  return exposedError(409, message);
}

async function exportOwnerData(ownerId) {
  return withTransaction(async (client) => {
    const exportedAt = new Date().toISOString();
    const data = {};

    for (const entry of OWNER_EXPORTS) {
      const result = await client.query(entry.sql, [ownerId]);
      data[entry.key] = entry.key === 'profile' ? result.rows[0] || null : result.rows;
    }

    return {
      format: 'yenedesk-public-cloud-user-export-v1',
      exported_at: exportedAt,
      owner_id: ownerId,
      notes: {
        user_secrets: 'Includes namespace/timestamp metadata only. Plaintext and encrypted secret ciphertext are not exported.',
      },
      data,
    };
  });
}

async function deleteOwnerData(ownerId) {
  return withTransaction(async (client) => {
    const deleted = {};

    await client.query(
      `insert into public.deleted_accounts (owner_id, deleted_at)
       values ($1, now())
       on conflict (owner_id) do update set deleted_at = excluded.deleted_at`,
      [ownerId],
    );

    await deleteSecret(ownerId, 'ai', client);
    await deleteSecret(ownerId, 'telegram', client);
    deleted.user_secrets = 'deleted via secret store';

    for (const table of OWNER_DELETE_TABLES) {
      const result = await client.query(`delete from public.${table} where owner_id = $1`, [ownerId]);
      deleted[table] = result.rowCount || 0;
    }

    const profile = await client.query('delete from public.profiles where id = $1', [ownerId]);
    deleted.profiles = profile.rowCount || 0;

    return {
      deleted_at: new Date().toISOString(),
      owner_id: ownerId,
      deleted,
      auth_user_deleted: false,
      auth_user_note: 'The app blocks this Supabase user ID after deletion. The runtime does not use Supabase service-role credentials; delete or suspend the Supabase Auth user through the operator runbook after app data deletion.',
    };
  });
}

async function isAccountDeleted(ownerId) {
  const row = await one(
    'select owner_id from public.deleted_accounts where owner_id = $1',
    [ownerId],
  );
  return Boolean(row);
}

async function assertOwnedFinanceCategory(ownerId, categoryId, client = { query }) {
  if (!categoryId) throw exposedError(400, 'Category not found');
  const result = await client.query(
    'select id from public.finance_categories where owner_id = $1 and id = $2',
    [ownerId, categoryId],
  );
  if (!result.rows[0]) throw exposedError(400, 'Category not found');
  return Number(result.rows[0].id);
}

async function assertOwnedFinanceImportBatch(ownerId, importBatchId, client = { query }) {
  if (!importBatchId) return null;
  const result = await client.query(
    'select id from public.finance_import_batches where owner_id = $1 and id = $2',
    [ownerId, importBatchId],
  );
  if (!result.rows[0]) throw exposedError(400, 'Import batch not found');
  return Number(result.rows[0].id);
}

async function assertOwnedMealRecipe(ownerId, recipeId, client = { query }) {
  if (!recipeId) return null;
  const result = await client.query(
    'select id from public.meal_recipes where owner_id = $1 and id = $2 and deleted_at is null',
    [ownerId, recipeId],
  );
  if (!result.rows[0]) throw exposedError(400, 'Recipe not found');
  return Number(result.rows[0].id);
}

async function assertOwnedTaskParent(ownerId, parentTaskId, client = { query }, selfTaskId = null) {
  if (!parentTaskId) return null;
  if (selfTaskId && Number(parentTaskId) === Number(selfTaskId)) {
    throw exposedError(400, 'A task cannot be its own parent');
  }
  const parent = await client.query(
    'select id from public.tasks where owner_id = $1 and id = $2 and deleted_at is null',
    [ownerId, parentTaskId],
  );
  if (!parent.rows[0]) throw exposedError(400, 'Parent task not found');
  if (selfTaskId) {
    const cycle = await client.query(
      `with recursive descendants as (
         select id
           from public.tasks
          where owner_id = $1 and parent_task_id = $2 and deleted_at is null
         union all
         select t.id
           from public.tasks t
           join descendants d on t.parent_task_id = d.id
          where t.owner_id = $1 and t.deleted_at is null
       )
       select id from descendants where id = $3 limit 1`,
      [ownerId, selfTaskId, parentTaskId],
    );
    if (cycle.rows[0]) throw exposedError(400, 'A task cannot be moved under one of its subtasks');
  }
  return Number(parent.rows[0].id);
}

async function applyDraftAction(ownerId, action, client) {
  switch (action.kind) {
    case 'task':
    case 'reminder':
    case 'create_task':
      return createTask(ownerId, {
        content: action.content || action.title || 'Untitled task',
        type: action.type || 'general',
        due_date: action.due_date || null,
        recurrence_rule: action.recurrence_rule || null,
        parent_task_id: action.parent_task_id || null,
        subtasks: action.subtasks || [],
      }, client);
    case 'note':
    case 'journal':
    case 'create_note':
      return createNote(ownerId, {
        title: action.title || (action.kind === 'journal' ? 'Journal entry' : 'Note'),
        content: action.content || action.body || '',
        kind: action.kind === 'journal' ? 'journal' : 'note',
      }, client);
    case 'expense': {
      assertCloudRecurrenceAvailable(action.recurrence_rule);
      const categoryKind = action.category_kind || 'expense';
      const categoryId = action.category_id
        ? await assertOwnedFinanceCategory(ownerId, action.category_id, client)
        : await ensureFinanceCategory(ownerId, action.category_name || action.category || 'General', categoryKind, client);
      await client.query(
        `insert into public.finance_transactions (owner_id, category_id, amount, date, note)
         values ($1, $2, $3, $4, $5)`,
        [ownerId, categoryId, Number(action.amount || 0), action.date || todayString(), action.note || ''],
      );
      await enableModule(ownerId, 'finance', client);
      return { kind: 'expense' };
    }
    case 'budget': {
      const categoryId = await ensureFinanceCategory(ownerId, action.category_name || action.category || 'General', 'expense', client);
      await client.query(
        `insert into public.finance_budgets (owner_id, category_id, month, amount, updated_at)
         values ($1, $2, $3, $4, now())
         on conflict (owner_id, category_id, month) do update set
           amount = excluded.amount,
           updated_at = excluded.updated_at`,
        [ownerId, categoryId, action.month || todayString().slice(0, 7), Number(action.amount || 0)],
      );
      await enableModule(ownerId, 'finance', client);
      return { kind: 'budget' };
    }
    case 'edit_task': {
      assertCloudRecurrenceAvailable(action.recurrence_rule);
      const fields = [];
      const values = [];
      pushActionField(action, fields, values, 'content');
      pushActionField(action, fields, values, 'type');
      pushActionField(action, fields, values, 'due_date', action.due_date ? isoOrParsedDate(action.due_date) : null);
      pushActionField(action, fields, values, 'recurrence_rule', action.recurrence_rule || null);
      if (!fields.length) throw new Error('edit_task requires at least one field');
      const result = await client.query(
        `update public.tasks
         set ${fields.join(', ')}, updated_at = now()
         where owner_id = $1 and id = $2 and deleted_at is null`,
        [ownerId, action.target_id, ...values],
      );
      requireChangedRow(result, 'Task');
      return { kind: 'edit_task', id: action.target_id };
    }
    case 'delete_task': {
      const result = await client.query(
        `update public.tasks
         set deleted_at = now(), updated_at = now()
         where owner_id = $1 and id = $2 and deleted_at is null`,
        [ownerId, action.target_id],
      );
      requireChangedRow(result, 'Task');
      return { kind: 'delete_task', id: action.target_id };
    }
    case 'edit_finance_transaction': {
      const fields = [];
      const values = [];
      pushActionField(action, fields, values, 'amount');
      pushActionField(action, fields, values, 'date');
      pushActionField(action, fields, values, 'note', action.note || '');
      if (hasActionField(action, 'category_name') || hasActionField(action, 'category_kind')) {
        const current = await client.query(
          `select c.name, c.kind
           from public.finance_transactions t
           join public.finance_categories c on c.owner_id = t.owner_id and c.id = t.category_id
           where t.owner_id = $1 and t.id = $2 and t.deleted_at is null`,
          [ownerId, action.target_id],
        );
        if (!current.rows[0]) throw new Error('Transaction target not found');
        const categoryId = await ensureFinanceCategory(
          ownerId,
          action.category_name || current.rows[0].name,
          action.category_kind || current.rows[0].kind,
          client,
        );
        values.push(categoryId);
        fields.push(`category_id = $${values.length + 2}`);
      }
      if (!fields.length) throw new Error('edit_finance_transaction requires at least one field');
      const result = await client.query(
        `update public.finance_transactions
         set ${fields.join(', ')}, updated_at = now()
         where owner_id = $1 and id = $2 and deleted_at is null`,
        [ownerId, action.target_id, ...values],
      );
      requireChangedRow(result, 'Transaction');
      await enableModule(ownerId, 'finance', client);
      return { kind: 'edit_finance_transaction', id: action.target_id };
    }
    case 'delete_finance_transaction': {
      const result = await client.query(
        `update public.finance_transactions
         set deleted_at = now(), updated_at = now()
         where owner_id = $1 and id = $2 and deleted_at is null`,
        [ownerId, action.target_id],
      );
      requireChangedRow(result, 'Transaction');
      await enableModule(ownerId, 'finance', client);
      return { kind: 'delete_finance_transaction', id: action.target_id };
    }
    case 'workout':
    case 'log_workout':
      await client.query(
        `insert into public.fitness_workouts (owner_id, date, type, duration_minutes, calories_burned, steps, note)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          ownerId,
          action.date || todayString(),
          action.type || 'General',
          Number(action.duration_minutes || 0),
          Number(action.calories_burned || 0),
          Number(action.steps || 0),
          action.note || '',
        ],
      );
      await enableModule(ownerId, 'fitness', client);
      return { kind: 'workout' };
    case 'edit_workout': {
      const fields = [];
      const values = [];
      for (const field of ['date', 'type', 'duration_minutes', 'calories_burned', 'steps', 'note']) {
        pushActionField(action, fields, values, field);
      }
      if (!fields.length) throw new Error('edit_workout requires at least one field');
      const result = await client.query(
        `update public.fitness_workouts
         set ${fields.join(', ')}
         where owner_id = $1 and id = $2`,
        [ownerId, action.target_id, ...values],
      );
      requireChangedRow(result, 'Workout');
      await enableModule(ownerId, 'fitness', client);
      return { kind: 'edit_workout', id: action.target_id };
    }
    case 'meal':
    case 'log_meal':
      if (action.recipe_id) await assertOwnedMealRecipe(ownerId, action.recipe_id, client);
      await client.query(
        `insert into public.meal_plans (owner_id, date, type, recipe_id, note)
         values ($1, $2, $3, $4, $5)`,
        [ownerId, action.date || todayString(), action.type || 'dinner', action.recipe_id || null, action.note || action.description || ''],
      );
      await enableModule(ownerId, 'meal', client);
      return { kind: 'meal' };
    case 'delete_meal': {
      const result = await client.query(
        `update public.meal_plans
         set deleted_at = now()
         where owner_id = $1 and id = $2 and deleted_at is null`,
        [ownerId, action.target_id],
      );
      requireChangedRow(result, 'Meal');
      await enableModule(ownerId, 'meal', client);
      return { kind: 'delete_meal', id: action.target_id };
    }
    default:
      return { skipped: true, kind: action.kind };
  }
}

async function applyIngestion(ownerId, id) {
  return withTransaction(async (client) => {
    const claimed = await client.query(
      `update public.message_ingestions
          set status = 'applying',
              error_message = null
        where owner_id = $1
          and id = $2
          and status = 'pending'
          and (expires_at is null or expires_at > now())
        returning *`,
      [ownerId, id],
    );
    const ingestion = rowToIngestion(claimed.rows[0]);
    if (!ingestion) {
      const existing = await client.query(
        `select status, expires_at
           from public.message_ingestions
          where owner_id = $1 and id = $2
          for update`,
        [ownerId, id],
      );
      if (existing.rows[0]) {
        const status = existing.rows[0].expires_at && new Date(existing.rows[0].expires_at).getTime() <= Date.now()
          ? 'expired'
          : existing.rows[0].status;
        throw conflictError(`Capture is already ${status}`);
      }
      const error = new Error('Capture not found');
      error.status = 404;
      error.expose = true;
      throw error;
    }
    const applied = [];
    for (const action of ingestion.draft_actions || []) {
      applied.push(await applyDraftAction(ownerId, action, client));
    }
    const updated = await client.query(
      `update public.message_ingestions
       set status = 'applied', applied_at = now()
       where owner_id = $1 and id = $2 and status = 'applying'
       returning *`,
      [ownerId, id],
    );
    return { ingestion: rowToIngestion(updated.rows[0]), applied };
  });
}

async function appendMessage(ownerId, conversationId, message) {
  if (message.ingestion_id) {
    const ingestion = await one(
      'select id from public.message_ingestions where owner_id = $1 and id = $2',
      [ownerId, message.ingestion_id],
    );
    if (!ingestion) throw exposedError(400, 'Capture not found');
  }
  await query(
    `insert into public.ai_messages (
       owner_id, conversation_id, role, content, tool_calls_json,
       tool_name, tool_result_json, prompt_tokens, completion_tokens,
       ingestion_id
     )
     values ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8, $9, $10)`,
    [
      ownerId,
      conversationId,
      message.role,
      message.content || null,
      message.tool_calls_json ? JSON.stringify(message.tool_calls_json) : null,
      message.tool_name || null,
      message.tool_result_json ? JSON.stringify(message.tool_result_json) : null,
      message.prompt_tokens || null,
      message.completion_tokens || null,
      message.ingestion_id || null,
    ],
  );
}

async function getConversation(ownerId, id) {
  return one(
    `select *
     from public.ai_conversations
     where owner_id = $1 and id = $2`,
    [ownerId, id],
  );
}

async function getOrCreateConversation(ownerId, { surface, externalKey, title = null }) {
  return one(
    `insert into public.ai_conversations (owner_id, surface, external_key, title, updated_at)
     values ($1, $2, $3, $4, now())
     on conflict (owner_id, surface, external_key)
     do update set updated_at = now()
     returning *`,
    [ownerId, surface, externalKey || null, title],
  );
}

async function createConversation(ownerId, { surface, externalKey, title = null }) {
  return one(
    `insert into public.ai_conversations (owner_id, surface, external_key, title)
     values ($1, $2, $3, $4)
     returning *`,
    [ownerId, surface, externalKey || null, title],
  );
}

async function listConversations(ownerId, { surface, externalKeyPrefix, limit = 20, offset = 0 }) {
  const params = [ownerId];
  const clauses = ['owner_id = $1'];
  if (surface) {
    params.push(surface);
    clauses.push(`surface = $${params.length}`);
  }
  if (externalKeyPrefix) {
    params.push(`${externalKeyPrefix}%`);
    clauses.push(`external_key like $${params.length}`);
  }
  params.push(limit, offset);
  return many(
    `select id::int, surface, external_key, title, created_at, updated_at
     from public.ai_conversations
     where ${clauses.join(' and ')}
     order by updated_at desc, id desc
     limit $${params.length - 1} offset $${params.length}`,
    params,
  );
}

async function listMessages(ownerId, conversationId, { before, limit = 50 } = {}) {
  const params = [ownerId, conversationId];
  const clauses = ['owner_id = $1', 'conversation_id = $2'];
  if (before) {
    params.push(before);
    clauses.push(`id < $${params.length}`);
  }
  params.push(limit);
  const rows = await many(
    `select id::int, conversation_id::int, role, content, tool_name, tool_result_json, ingestion_id::int, created_at
     from public.ai_messages
     where ${clauses.join(' and ')}
     order by id desc
     limit $${params.length}`,
    params,
  );
  return rows.reverse();
}

async function renameConversation(ownerId, id, title) {
  return one(
    `update public.ai_conversations
     set title = $3, updated_at = now()
     where owner_id = $1 and id = $2
     returning *`,
    [ownerId, id, title],
  );
}

async function deleteConversation(ownerId, id) {
  const result = await query(
    'delete from public.ai_conversations where owner_id = $1 and id = $2',
    [ownerId, id],
  );
  return result.rowCount > 0;
}

async function recordAiCall(ownerId, input = {}) {
  const response = input.response || null;
  const error = input.error || null;
  const usage = response?.usage || response || {};
  const startedAt = Number(input.started_at || input.startedAt || 0);
  const finishedAt = Number(input.finished_at || input.finishedAt || 0);
  const durationMs = Number.isFinite(startedAt) && Number.isFinite(finishedAt) && finishedAt >= startedAt
    ? finishedAt - startedAt
    : null;
  const costUsd = error ? null : priceCall(usage, input.model, input.provider);
  await query(
    `insert into public.ai_calls (
       owner_id, request_id, surface, call_purpose, provider, adapter, model,
       prompt_tokens, completion_tokens, cache_read_tokens, cache_write_tokens,
       cost_usd, duration_ms, status_code, retry_count, finish_reason,
       tool_calls_count, error_message
     )
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
    [
      ownerId,
      input.request_id || input.requestId || 'unknown',
      input.surface || 'system',
      input.call_purpose || input.callPurpose || 'unspecified',
      input.provider || 'unknown',
      input.adapter || 'unknown',
      input.model || 'unknown',
      Number.isFinite(Number(usage.prompt_tokens)) ? Number(usage.prompt_tokens) : null,
      Number.isFinite(Number(usage.completion_tokens)) ? Number(usage.completion_tokens) : null,
      Number.isFinite(Number(usage.cache_read_tokens)) ? Number(usage.cache_read_tokens) : null,
      Number.isFinite(Number(usage.cache_write_tokens)) ? Number(usage.cache_write_tokens) : null,
      Number.isFinite(costUsd) ? costUsd : null,
      durationMs,
      Number.isInteger(error?.upstreamStatus) ? error.upstreamStatus : response?.status_code || (error ? null : 200),
      input.retry_count || input.retryCount || 0,
      response?.finish_reason || response?.finishReason || null,
      Array.isArray(response?.toolCalls) ? response.toolCalls.length : 0,
      error ? 'AI request failed' : null,
    ],
  );
}

function makeAIObserver(ownerId) {
  return {
    record(input = {}) {
      recordAiCall(ownerId, input).catch((error) => {
        logger.warn({ err: error, ownerId }, 'failed to record cloud ai call');
      });
    },
  };
}

function makeAgentWorkspace(ownerId) {
  return {
    loadThread: (conversationId) => loadThread(ownerId, conversationId),
    executeQuery: (payload) => executeQuery(ownerId, payload),
    executeNotesSemantic: (payload) => executeNotesSemantic(ownerId, payload),
    createIngestion: (payload) => createIngestion(ownerId, payload),
    findRecentTask: (payload) => findRecentTask(ownerId, payload),
    findRecentTransaction: (payload) => findRecentTransaction(ownerId, payload),
    findRecentWorkout: (payload) => findRecentWorkout(ownerId, payload),
    findRecentMeal: (payload) => findRecentMeal(ownerId, payload),
  };
}

module.exports = {
  appendMessage,
  applyIngestion,
  assertOwnedFinanceCategory,
  assertOwnedFinanceImportBatch,
  assertOwnedMealRecipe,
  createConversation,
  createIngestion,
  createNote,
  createProfileIfMissing,
  createTask,
  deleteConversation,
  deleteNote,
  deleteNoteTag,
  deleteOwnerData,
  deleteTask,
  enableModule,
  executeNotesSemantic,
  executeQuery,
  exportOwnerData,
  findRecentMeal,
  findRecentTask,
  findRecentTransaction,
  findRecentWorkout,
  getConversation,
  getIngestion,
  getIngestionByIdAnyOwner,
  getOrCreateConversation,
  getOrCreateTodayJournal,
  getSettings,
  getTelegramCallbackIngestion,
  isExpiredIngestion,
  isAccountDeleted,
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
  replaceNoteTags,
  saveSettings,
  searchNotes,
  selectNote,
  selectTask,
  setPreviewMessageId,
  setTaskComplete,
  toggleTask,
  updateNote,
  updateTask,
  withTransaction,
};
