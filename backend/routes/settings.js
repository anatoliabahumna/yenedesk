const express = require('express');
const { z } = require('zod');
const db = require('../database');
const { validate } = require('../validators/middleware');
const { saveSettings } = require('../lib/settings-store');

const router = express.Router();

const currencyCodes = ['USD', 'EUR', 'GBP', 'ETB', 'PLN', 'CAD', 'AUD', 'JPY', 'CHF'];
const booleanSetting = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (value === 1) return true;
    if (value === 0) return false;
    return value;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
    if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  }
  return value;
}, z.boolean());
const settingsSchema = z.object({
  body: z.object({
    values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  }),
});

const settingValidators = {
  'user.timezone': z.string().trim().min(1),
  'user.locale': z.string().trim().min(2).max(20),
  'modules.finance.enabled': booleanSetting,
  'modules.fitness.enabled': booleanSetting,
  'modules.meal.enabled': booleanSetting,
  'finance.currency': z.enum(currencyCodes),
  'finance.default_quick_add_category_id': z.union([z.number().int().positive(), z.null()]),
  'journal.prompt': z.string().trim().max(200),
  'dashboard.weather_location_id': z.union([z.number().int().positive(), z.null()]),
  'backup.passphrase_hash': z.string().trim().nullable(),
  'backup.schedule': z.enum(['off', 'daily', 'weekly', 'monthly']),
  'backup.cloud_provider': z.string().trim().nullable(),
  'backup.cloud_config_json': z.string().trim().nullable(),
  log_retention_days: z.number().int().min(1).max(365),
  max_upload_bytes: z.number().int().positive(),
};

function defaultSettings() {
  return {
    'user.timezone': process.env.TZ || 'UTC',
    'user.locale': 'en',
    'modules.finance.enabled': false,
    'modules.fitness.enabled': false,
    'modules.meal.enabled': false,
    'finance.currency': 'USD',
    'finance.default_quick_add_category_id': null,
    'journal.prompt': 'What happened today? What did you learn?',
    'dashboard.weather_location_id': null,
    'backup.passphrase_hash': null,
    'backup.schedule': 'off',
    'backup.cloud_provider': null,
    'backup.cloud_config_json': null,
    last_backup_at: null,
    last_backup_status: null,
    log_retention_days: Number(process.env.LOG_RETENTION_DAYS || 30),
    max_upload_bytes: Number(process.env.MAX_UPLOAD_BYTES || 5242880),
  };
}

router.get('/', (_req, res) => {
  const saved = db.prepare('SELECT key, value FROM app_settings').all();
  const values = defaultSettings();
  for (const row of saved) {
    values[row.key] = row.value;
  }
  res.json({ values });
});

router.put('/', validate(settingsSchema), (req, res) => {
  const next = {};
  for (const [key, value] of Object.entries(req.body.values)) {
    const schema = settingValidators[key];
    if (!schema) return res.status(400).json({ error: `Unknown setting: ${key}` });
    const parsed = schema.safeParse(value);
    if (!parsed.success) return res.status(400).json({ error: `Invalid setting: ${key}` });
    next[key] = parsed.data === null ? null : String(parsed.data);
  }

  saveSettings(next);
  const saved = db.prepare('SELECT key, value FROM app_settings').all();
  const values = defaultSettings();
  for (const row of saved) {
    values[row.key] = row.value;
  }
  res.json({ values });
});

module.exports = router;
