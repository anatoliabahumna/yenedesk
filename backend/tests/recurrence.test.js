const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { humanize, nextOccurrence, parseRule } = require('../lib/recurrence');

function clearBackendModules() {
  for (const key of Object.keys(require.cache)) {
    if (key.includes(`${path.sep}backend${path.sep}`) && !key.endsWith(`${path.sep}lib${path.sep}recurrence.js`)) {
      delete require.cache[key];
    }
  }
}

function cleanupDatabaseFiles(dbPath) {
  for (const suffix of ['', '-shm', '-wal']) {
    try {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    } catch {
      // Ignore missing SQLite sidecar files.
    }
  }
}

function cleanupDirectory(dirPath) {
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {
    // Ignore missing temporary backup directories.
  }
}

function loadSchedulerContext() {
  const dbPath = path.join(
    os.tmpdir(),
    `yenedesk-scheduler-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
  );

  process.env.DATABASE_PATH = dbPath;
  clearBackendModules();

  const db = require('../database');
  const { createScheduler } = require('../lib/scheduler');

  return {
    db,
    createScheduler,
    teardown() {
      db.close();
      cleanupDatabaseFiles(dbPath);
      delete process.env.DATABASE_PATH;
      clearBackendModules();
    },
  };
}

describe('parseRule', () => {
  it('parses supported recurrence DSL forms', () => {
    assert.deepEqual(parseRule('daily@09:00'), {
      version: 1,
      rule: { kind: 'daily', interval: 1, time: { hour: 9, minute: 0 } },
    });
    assert.deepEqual(parseRule('daily:3'), {
      version: 1,
      rule: { kind: 'daily', interval: 3 },
    });
    assert.deepEqual(parseRule('weekdays@08:30').rule, {
      kind: 'weekdays',
      time: { hour: 8, minute: 30 },
    });
    assert.deepEqual(parseRule('weekly:mon,wed,fri@18:00').rule, {
      kind: 'weekly',
      days: ['mon', 'wed', 'fri'],
      time: { hour: 18, minute: 0 },
    });
    assert.deepEqual(parseRule('monthly:last@23:59').rule, {
      kind: 'monthly',
      day: 'last',
      time: { hour: 23, minute: 59 },
    });
    assert.deepEqual(parseRule('yearly:12-25@10:00').rule, {
      kind: 'yearly',
      month: 12,
      day: 25,
      time: { hour: 10, minute: 0 },
    });
  });

  it('returns null for malformed rules', () => {
    for (const value of [
      '',
      null,
      'daily:0',
      'daily:3661',
      'daily:999999999999999999999',
      'daily@24:00',
      'weekly:monday',
      'weekly:mon,mon',
      'monthly:32',
      'yearly:2-31',
      'yearly:13-1',
      'daily@09:00@10:00',
    ]) {
      assert.equal(parseRule(value), null, String(value));
    }
  });
});

describe('nextOccurrence', () => {
  it('keeps same-day scheduled times when they are still in the future', () => {
    const parsed = parseRule('daily@09:00');
    const after = new Date('2025-01-10T13:00:00.000Z'); // 8 AM in New York.
    assert.equal(nextOccurrence(parsed, after, 'America/New_York').toISOString(), '2025-01-10T14:00:00.000Z');
  });

  it('preserves the source time when a rule omits @time', () => {
    const parsed = parseRule('daily:2');
    const after = new Date('2025-01-10T14:45:00.000Z');
    assert.equal(nextOccurrence(parsed, after, 'UTC').toISOString(), '2025-01-12T14:45:00.000Z');
  });

  it('handles weekly day sets and weekdays', () => {
    assert.equal(
      nextOccurrence(parseRule('weekly:mon,wed@18:00'), new Date('2025-01-06T18:00:00.000Z'), 'UTC').toISOString(),
      '2025-01-08T18:00:00.000Z',
    );
    assert.equal(
      nextOccurrence(parseRule('weekdays@08:30'), new Date('2025-01-10T08:30:00.000Z'), 'UTC').toISOString(),
      '2025-01-13T08:30:00.000Z',
    );
  });

  it('clamps month-end dates to the last valid day', () => {
    assert.equal(
      nextOccurrence(parseRule('monthly:31@09:00'), new Date('2025-01-31T14:00:00.000Z'), 'America/New_York').toISOString(),
      '2025-02-28T14:00:00.000Z',
    );
    assert.equal(
      nextOccurrence(parseRule('monthly:last@00:00'), new Date('2024-01-31T00:00:00.000Z'), 'UTC').toISOString(),
      '2024-02-29T00:00:00.000Z',
    );
  });

  it('handles yearly leap-day rules', () => {
    assert.equal(
      nextOccurrence(parseRule('yearly:2-29@12:00'), new Date('2024-02-29T12:00:00.000Z'), 'UTC').toISOString(),
      '2025-02-28T12:00:00.000Z',
    );
  });

  it('moves DST spring-forward gaps to the next valid local time', () => {
    assert.equal(
      nextOccurrence(parseRule('daily@02:30'), new Date('2025-03-08T07:30:00.000Z'), 'America/New_York').toISOString(),
      '2025-03-09T07:00:00.000Z',
    );
  });

  it('uses the first valid repeated local time during DST fall-back', () => {
    assert.equal(
      nextOccurrence(parseRule('daily@01:30'), new Date('2025-11-01T05:30:00.000Z'), 'America/New_York').toISOString(),
      '2025-11-02T05:30:00.000Z',
    );
  });

  it('respects timezone boundaries around local midnight', () => {
    assert.equal(
      nextOccurrence(parseRule('daily@00:15'), new Date('2025-01-01T14:00:00.000Z'), 'Asia/Tokyo').toISOString(),
      '2025-01-01T15:15:00.000Z',
    );
  });
});

describe('humanize', () => {
  it('returns readable descriptions for parsed rules', () => {
    assert.equal(humanize(parseRule('daily@00:00')), 'Every day at midnight');
    assert.equal(humanize(parseRule('daily:3@09:15')), 'Every 3 days at 9:15 AM');
    assert.equal(humanize(parseRule('weekdays@12:00')), 'Every weekday at noon');
    assert.equal(humanize(parseRule('monthly:1')), 'On the 1st of each month');
    assert.equal(humanize(parseRule('yearly:12-25@10:00')), 'Every year on December 25th at 10:00 AM');
  });
});

describe('scheduler backups', () => {
  it('generates daily backups once per local-day tick', () => {
    const backupDir = path.join(os.tmpdir(), `yenedesk-backups-${process.pid}-${Date.now()}`);
    process.env.BACKUP_DIR = backupDir;
    process.env.ALLOW_UNENCRYPTED_BACKUPS = 'true';

    const ctx = loadSchedulerContext();
    try {
      ctx.db.prepare(`
        INSERT INTO app_settings (key, value, updated_at)
        VALUES (?, ?, datetime('now'))
      `).run('backup.schedule', 'daily');

      let now = new Date('2026-03-01T12:00:00.000Z');
      const scheduler = ctx.createScheduler({
        db: ctx.db,
        now: () => now,
        timezone: 'UTC',
      });

      const first = scheduler.tick();
      const sameDay = scheduler.tick();
      now = new Date('2026-03-02T12:00:00.000Z');
      const nextDay = scheduler.tick();
      const snapshotCount = ctx.db.prepare('SELECT COUNT(*) AS count FROM backup_snapshots').get().count;
      const lastBackupAt = ctx.db.prepare("SELECT value FROM app_settings WHERE key = 'last_backup_at'").get();
      const lastStatus = ctx.db.prepare("SELECT value FROM app_settings WHERE key = 'last_backup_status'").get();

      assert.equal(first.backupsGenerated, 1);
      assert.equal(sameDay.backupsGenerated, 0);
      assert.equal(nextDay.backupsGenerated, 1);
      assert.equal(snapshotCount, 2);
      assert.equal(lastBackupAt.value, '2026-03-02T12:00:00.000Z');
      assert.equal(lastStatus.value, 'ok');
    } finally {
      ctx.teardown();
      cleanupDirectory(backupDir);
      delete process.env.BACKUP_DIR;
      delete process.env.ALLOW_UNENCRYPTED_BACKUPS;
    }
  });

  it('does not generate backups when schedule is off', () => {
    const backupDir = path.join(os.tmpdir(), `yenedesk-backups-off-${process.pid}-${Date.now()}`);
    process.env.BACKUP_DIR = backupDir;
    process.env.ALLOW_UNENCRYPTED_BACKUPS = 'true';

    const ctx = loadSchedulerContext();
    try {
      const scheduler = ctx.createScheduler({
        db: ctx.db,
        now: () => new Date('2026-03-01T12:00:00.000Z'),
        timezone: 'UTC',
      });

      const result = scheduler.tick();
      const snapshotCount = ctx.db.prepare('SELECT COUNT(*) AS count FROM backup_snapshots').get().count;

      assert.equal(result.backupsGenerated, 0);
      assert.equal(snapshotCount, 0);
    } finally {
      ctx.teardown();
      cleanupDirectory(backupDir);
      delete process.env.BACKUP_DIR;
      delete process.env.ALLOW_UNENCRYPTED_BACKUPS;
    }
  });

  it('records error status when scheduled backup creation fails', () => {
    const backupDir = path.join(os.tmpdir(), `yenedesk-backups-error-${process.pid}-${Date.now()}`);
    process.env.BACKUP_DIR = backupDir;
    delete process.env.ALLOW_UNENCRYPTED_BACKUPS;

    const ctx = loadSchedulerContext();
    try {
      ctx.db.prepare(`
        INSERT INTO app_settings (key, value, updated_at)
        VALUES (?, ?, datetime('now'))
      `).run('backup.schedule', 'daily');

      const scheduler = ctx.createScheduler({
        db: ctx.db,
        now: () => new Date('2026-03-01T12:00:00.000Z'),
        timezone: 'UTC',
      });

      const result = scheduler.tick();
      const lastStatus = ctx.db.prepare("SELECT value FROM app_settings WHERE key = 'last_backup_status'").get();

      assert.equal(result.backupsGenerated, 0);
      assert.equal(result.errors.some((error) => error.source === 'backup'), true);
      assert.equal(lastStatus.value, 'error');
    } finally {
      ctx.teardown();
      cleanupDirectory(backupDir);
      delete process.env.BACKUP_DIR;
    }
  });
});

describe('scheduler recurring finance', () => {
  it('updates last_generated_at only for rows that generate transactions', () => {
    const ctx = loadSchedulerContext();
    try {
      const category = ctx.db
        .prepare("INSERT INTO finance_categories (name, kind) VALUES (?, ?)")
        .run('Rent', 'expense');
      const originalGeneratedAt = '2026-01-01T00:00:00.000Z';

      ctx.db.prepare(`
        INSERT INTO finance_recurring (
          category_id, amount, recurrence_rule, next_due_date, note, skip_next_count, last_generated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(category.lastInsertRowid, 100, 'monthly:1', '2026-03-01', 'Generated', 0, null);

      const skipped = ctx.db.prepare(`
        INSERT INTO finance_recurring (
          category_id, amount, recurrence_rule, next_due_date, note, skip_next_count, last_generated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(category.lastInsertRowid, 200, 'monthly:1', '2026-03-01', 'Skipped', 1, originalGeneratedAt);

      const scheduler = ctx.createScheduler({
        db: ctx.db,
        now: () => new Date('2026-03-02T00:00:00.000Z'),
        timezone: 'UTC',
      });

      const result = scheduler.tick();
      const skippedRow = ctx.db
        .prepare('SELECT last_generated_at FROM finance_recurring WHERE id = ?')
        .get(skipped.lastInsertRowid);

      assert.equal(result.transactionsGenerated, 1);
      assert.equal(skippedRow.last_generated_at, originalGeneratedAt);
    } finally {
      ctx.teardown();
    }
  });
});
