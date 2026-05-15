const db = require('../database');

const NON_PERSISTABLE_SETTINGS = new Set([
  'FIREWORKS_API_KEY',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_WEBHOOK_SECRET',
]);

function getSavedSetting(key) {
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
}

module.exports = {
  getSavedSetting,
  getSetting,
  saveSettings,
};
