const db = require('../database');

const NON_PERSISTABLE_SETTINGS = new Set([
  'FIREWORKS_API_KEY',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_WEBHOOK_SECRET',
]);
const USER_TIMEZONE_KEY = 'user.timezone';
const USER_TIMEZONE_CACHE_MS = 60 * 1000;

let userTimezoneCache = {
  value: '',
  expiresAt: 0,
};

function getSavedSetting(key) {
  if (db.isPostgresDataBackend) return '';
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? String(row.value || '').trim() : '';
}

function getSetting(key, fallback = '') {
  const savedValue = getSavedSetting(key);
  if (savedValue) {
    return {
      value: savedValue,
      source: 'saved',
    };
  }

  const envValue = String(fallback || '').trim();
  if (envValue) {
    return {
      value: envValue,
      source: 'env',
    };
  }

  return {
    value: '',
    source: 'missing',
  };
}

function getUserTimezone() {
  const now = Date.now();
  if (userTimezoneCache.value && userTimezoneCache.expiresAt > now) {
    return userTimezoneCache.value;
  }

  const value = getSavedSetting(USER_TIMEZONE_KEY) || String(process.env.TZ || '').trim() || 'UTC';
  userTimezoneCache = {
    value,
    expiresAt: now + USER_TIMEZONE_CACHE_MS,
  };
  return value;
}

function clearUserTimezoneCache() {
  userTimezoneCache = {
    value: '',
    expiresAt: 0,
  };
}

function saveSettings(values) {
  const upsertSetting = db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = datetime('now')
  `);
  const deleteSetting = db.prepare('DELETE FROM app_settings WHERE key = ?');

  const transaction = db.transaction((entries) => {
    for (const [key, value] of Object.entries(entries)) {
      if (NON_PERSISTABLE_SETTINGS.has(key)) {
        throw new Error(`${key} must be provided via environment variables and cannot be persisted.`);
      }

      if (value === null) {
        deleteSetting.run(key);
        continue;
      }

      const normalizedValue = String(value || '').trim();

      if (normalizedValue) {
        upsertSetting.run(key, normalizedValue);
      } else {
        deleteSetting.run(key);
      }
    }
  });

  transaction(values);

  if (Object.hasOwn(values, USER_TIMEZONE_KEY)) {
    clearUserTimezoneCache();
  }
}

module.exports = {
  getSavedSetting,
  getSetting,
  getUserTimezone,
  saveSettings,
};
