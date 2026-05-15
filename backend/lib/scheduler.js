'use strict';

const { nextOccurrence, parseRule } = require('./recurrence');
const { createRequestId, requestContext } = require('./logger');
const { createBackup } = require('./backup');

const DEFAULT_LIMIT = 50;

function noop() {}

function tableExists(db, name) {
  return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
}

function columnNames(db, table) {
  return new Set(db.prepare(`PRAGMA table_info('${table}')`).all().map((column) => column.name));
}

function hasColumns(columns, names) {
  return names.every((name) => columns.has(name));
}

function iso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function readSetting(db, key) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? String(row.value || '').trim() : '';
}

function writeSetting(db, key, value) {
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = datetime('now')
  `).run(key, value);
}

function localDateParts(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type) => Number(parts.find((part) => part.type === type).value);
  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
  };
}

function localDayNumber(date, timezone) {
  const parts = localDateParts(date, timezone);
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / 86400000);
}

function isBackupDue(schedule, lastBackupAt, reference, timezone) {
  if (!lastBackupAt) return true;

  const last = new Date(lastBackupAt);
  if (Number.isNaN(last.getTime())) return true;

  if (schedule === 'daily') {
    return localDayNumber(reference, timezone) - localDayNumber(last, timezone) >= 1;
  }

  if (schedule === 'weekly') {
    return localDayNumber(reference, timezone) - localDayNumber(last, timezone) >= 7;
  }

  if (schedule === 'monthly') {
    const current = localDateParts(reference, timezone);
    const previous = localDateParts(last, timezone);
    return (current.year - previous.year) * 12 + current.month - previous.month >= 1;
  }

  return false;
}

function createScheduler(options) {
  const db = options && options.db;
  if (!db) throw new TypeError('createScheduler requires a db');

  const logger = (options && options.logger) || { debug: noop, info: noop, warn: noop, error: noop };
  const timezone = (options && options.timezone) || 'UTC';
  const now = (options && options.now) || (() => new Date());
  const setIntervalFn = (options && options.setIntervalFn) || setInterval;
  const clearIntervalFn = (options && options.clearIntervalFn) || clearInterval;
  const perSourceLimit = (options && options.perSourceLimit) || DEFAULT_LIMIT;
  let intervalId = null;
  let isTicking = false;

  function recordRun(startedAt, finishedAt, counts, errors) {
    if (!tableExists(db, 'scheduler_runs')) return;
    db.prepare(
      `
        INSERT INTO scheduler_runs (
          started_at,
          finished_at,
          tasks_generated,
          transactions_generated,
          errors_json
        ) VALUES (?, ?, ?, ?, ?)
      `,
    ).run(
      startedAt.toISOString(),
      finishedAt.toISOString(),
      counts.tasks,
      counts.transactions,
      errors.length ? JSON.stringify(errors) : null,
    );
  }

  function pruneRuns(reference) {
    if (!tableExists(db, 'scheduler_runs')) return;
    const cutoff = new Date(reference.getTime() - 90 * 86400000).toISOString();
    db.prepare('DELETE FROM scheduler_runs WHERE started_at < ?').run(cutoff);
  }

  function materializeTasks(reference, errors) {
    if (!tableExists(db, 'tasks')) return 0;
    const columns = columnNames(db, 'tasks');
    if (
      !hasColumns(columns, [
        'content',
        'deleted_at',
        'due_date',
        'is_completed',
        'recurrence_group_id',
        'recurrence_rule',
      ])
    ) {
      return 0;
    }

    const rows = db
      .prepare(
        `
          SELECT *
          FROM tasks source
          WHERE source.recurrence_rule IS NOT NULL
            AND source.recurrence_rule != ''
            AND source.is_completed = 1
            AND source.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1
              FROM tasks future
              WHERE future.recurrence_group_id = source.recurrence_group_id
                AND future.is_completed = 0
                AND future.deleted_at IS NULL
                AND future.due_date > ?
            )
          ORDER BY source.due_date ASC
        `,
      )
      .all(reference.toISOString());

    let generated = 0;
    for (const row of rows) {
      try {
        const parsed = parseRule(row.recurrence_rule);
        if (!parsed || !row.due_date) continue;

        let cursor = new Date(row.due_date);
        for (let count = 0; count < perSourceLimit; count += 1) {
          const due = nextOccurrence(parsed, cursor, timezone);

          db.prepare(
            `
              INSERT INTO tasks (
                content,
                is_completed,
                due_date,
                type,
                sort_order,
                recurrence_rule,
                recurrence_group_id,
                created_at,
                updated_at
              ) VALUES (?, 0, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
            `,
          ).run(
            row.content,
            iso(due),
            row.type || 'general',
            row.sort_order || 0,
            row.recurrence_rule,
            row.recurrence_group_id,
          );
          generated += 1;
          cursor = due;

          if (due.getTime() > reference.getTime()) break;
        }
      } catch (error) {
        errors.push({ source: 'tasks', id: row.id, message: error.message });
        logger.error({ err: error, task_id: row.id }, 'scheduler task source failed');
      }
    }

    return generated;
  }

  function materializeTransactions(reference, errors) {
    if (!tableExists(db, 'finance_recurring') || !tableExists(db, 'finance_transactions')) return 0;
    const recurringColumns = columnNames(db, 'finance_recurring');
    if (!hasColumns(recurringColumns, ['id', 'recurrence_rule', 'next_due_date', 'category_id', 'amount'])) return 0;
    const activeFilter = recurringColumns.has('active') ? 'AND active = 1' : '';

    const rows = db
      .prepare(
        `
          SELECT *
          FROM finance_recurring
          WHERE recurrence_rule IS NOT NULL
            AND recurrence_rule != ''
            AND next_due_date IS NOT NULL
            ${activeFilter}
          ORDER BY next_due_date ASC
        `,
      )
      .all();

    let totalGenerated = 0;
    for (const row of rows) {
      try {
        const parsed = parseRule(row.recurrence_rule);
        if (!parsed) continue;

        let generated = 0;
        let cursor = new Date(`${String(row.next_due_date).slice(0, 10)}T00:00:00.000Z`);
        let skipCount = Number(row.skip_next_count || 0);
        for (let count = 0; count < perSourceLimit && cursor.getTime() <= reference.getTime(); count += 1) {
          if (skipCount > 0) {
            skipCount -= 1;
          } else {
            db.prepare(
              `INSERT INTO finance_transactions (category_id, amount, date, note, created_at, updated_at)
               VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))`,
            ).run(row.category_id, row.amount, iso(cursor).slice(0, 10), row.note || '');
            generated += 1;
            totalGenerated += 1;
          }
          cursor = nextOccurrence(parsed, cursor, timezone);
        }
        db.prepare(`
          UPDATE finance_recurring
          SET next_due_date = ?,
              skip_next_count = ?,
              last_generated_at = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(iso(cursor).slice(0, 10), skipCount, generated ? reference.toISOString() : row.last_generated_at, row.id);
      } catch (error) {
        errors.push({ source: 'finance_recurring', id: row.id, message: error.message });
        logger.error({ err: error, recurring_id: row.id }, 'scheduler transaction source failed');
      }
    }

    return totalGenerated;
  }

  function materializeBackups(reference, errors) {
    if (!tableExists(db, 'app_settings') || !tableExists(db, 'backup_snapshots')) return 0;

    const schedule = readSetting(db, 'backup.schedule') || 'off';
    if (schedule === 'off') return 0;

    const lastBackupAt = readSetting(db, 'last_backup_at');
    if (!isBackupDue(schedule, lastBackupAt, reference, timezone)) return 0;

    try {
      createBackup({ label: 'scheduled', database: db });
      writeSetting(db, 'last_backup_at', reference.toISOString());
      writeSetting(db, 'last_backup_status', 'ok');
      return 1;
    } catch (error) {
      writeSetting(db, 'last_backup_status', 'error');
      errors.push({ source: 'backup', message: error.message });
      logger.error({ err: error }, 'scheduler backup failed');
      return 0;
    }
  }

  function tick() {
    if (isTicking) {
      logger.warn('scheduler tick skipped because another tick is running');
      return { skipped: true };
    }

    isTicking = true;
    const tickId = createRequestId();
    const startedAt = now();
    const errors = [];
    const counts = { tasks: 0, transactions: 0, backups: 0 };

    try {
      return requestContext.run({ request_id: tickId }, () => {
        const run = db.transaction(() => {
          pruneRuns(startedAt);
          counts.tasks = materializeTasks(startedAt, errors);
          counts.transactions = materializeTransactions(startedAt, errors);
          counts.backups = materializeBackups(startedAt, errors);
          recordRun(startedAt, now(), counts, errors);
        });
        run();
        logger.info({ tasks: counts.tasks, transactions: counts.transactions, backups: counts.backups }, 'scheduler tick completed');
        return {
          skipped: false,
          tasksGenerated: counts.tasks,
          transactionsGenerated: counts.transactions,
          backupsGenerated: counts.backups,
          errors,
        };
      });
    } finally {
      isTicking = false;
    }
  }

  function start() {
    if (intervalId) return;
    intervalId = setIntervalFn(tick, 60 * 1000);
    if (intervalId && typeof intervalId.unref === 'function') intervalId.unref();
  }

  function stop() {
    if (!intervalId) return;
    clearIntervalFn(intervalId);
    intervalId = null;
  }

  return {
    start,
    stop,
    tick,
  };
}

module.exports = { createScheduler };
