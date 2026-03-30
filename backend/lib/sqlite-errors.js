function handleDbError(res, error) {
  const message = error.message || '';

  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || message.includes('UNIQUE constraint failed')) {
    return res.status(409).json({ error: 'A record with that value already exists' });
  }

  if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY' || message.includes('FOREIGN KEY constraint failed')) {
    return res.status(422).json({ error: 'Referenced record does not exist' });
  }

  if (error.code === 'SQLITE_CONSTRAINT_CHECK' || message.includes('CHECK constraint failed')) {
    return res.status(422).json({ error: 'Value violates a check constraint' });
  }

  return res.status(500).json({ error: message });
}

module.exports = { handleDbError };
