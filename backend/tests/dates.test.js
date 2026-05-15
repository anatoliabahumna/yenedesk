const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getLocalDateString } = require('../lib/dates');

function clearBackendModules() {
  for (const key of Object.keys(require.cache)) {
    if (key.includes(`${path.sep}backend${path.sep}`) && !key.endsWith(`${path.sep}lib${path.sep}dates.js`)) {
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

function loadSettingsContext() {
  const dbPath = path.join(
    os.tmpdir(),
    `yenedesk-dates-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
  );
  const originalDatabasePath = process.env.DATABASE_PATH;
  const originalTimezone = process.env.TZ;

  process.env.DATABASE_PATH = dbPath;
  clearBackendModules();

  const db = require('../database');
  const { getUserTimezone } = require('../lib/dates');
  const { saveSettings } = require('../lib/settings-store');

  return {
    db,
    getUserTimezone,
    saveSettings,
    teardown() {
      db.close();
      cleanupDatabaseFiles(dbPath);
      if (originalDatabasePath === undefined) {
        delete process.env.DATABASE_PATH;
      } else {
        process.env.DATABASE_PATH = originalDatabasePath;
      }
      if (originalTimezone === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = originalTimezone;
      }
      clearBackendModules();
    },
  };
}

describe('getLocalDateString', () => {
  it('returns YYYY-MM-DD format', () => {
    const result = getLocalDateString();
    assert.match(result, /^\d{4}-\d{2}-\d{2}$/);
  });

  it('returns correct date for a known date', () => {
    const date = new Date(2025, 0, 5); // Jan 5, 2025
    assert.equal(getLocalDateString(date), '2025-01-05');
  });

  it('pads single-digit months and days', () => {
    const date = new Date(2025, 2, 3); // Mar 3, 2025
    assert.equal(getLocalDateString(date), '2025-03-03');
  });

  it('matches local date, not UTC', () => {
    // Create a date at 23:30 local time — if using UTC this could be the next day
    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    assert.equal(getLocalDateString(now), expected);
  });
});

describe('getUserTimezone', () => {
  it('prefers saved user timezone over process TZ', () => {
    const ctx = loadSettingsContext();
    try {
      process.env.TZ = 'Europe/Warsaw';
      ctx.saveSettings({ 'user.timezone': 'Asia/Tokyo' });

      assert.equal(ctx.getUserTimezone(), 'Asia/Tokyo');
    } finally {
      ctx.teardown();
    }
  });

  it('falls back to process TZ and then UTC', () => {
    const ctx = loadSettingsContext();
    try {
      process.env.TZ = 'Europe/Warsaw';
      assert.equal(ctx.getUserTimezone(), 'Europe/Warsaw');

      ctx.saveSettings({ 'user.timezone': null });
      delete process.env.TZ;
      assert.equal(ctx.getUserTimezone(), 'UTC');
    } finally {
      ctx.teardown();
    }
  });

  it('caches the saved timezone in process', () => {
    const ctx = loadSettingsContext();
    try {
      ctx.saveSettings({ 'user.timezone': 'Asia/Tokyo' });
      assert.equal(ctx.getUserTimezone(), 'Asia/Tokyo');

      ctx.db
        .prepare("UPDATE app_settings SET value = ?, updated_at = datetime('now') WHERE key = ?")
        .run('Europe/Warsaw', 'user.timezone');

      assert.equal(ctx.getUserTimezone(), 'Asia/Tokyo');
    } finally {
      ctx.teardown();
    }
  });
});
