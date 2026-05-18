const MODULE_SETTING_KEYS = {
  finance: 'modules.finance.enabled',
  fitness: 'modules.fitness.enabled',
  meal: 'modules.meal.enabled',
};

function enableModuleSetting(db, module) {
  const key = MODULE_SETTING_KEYS[module];
  if (!key) return;
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, 'true', datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value = 'true',
      updated_at = datetime('now')
  `).run(key);
}

module.exports = {
  MODULE_SETTING_KEYS,
  enableModuleSetting,
};
