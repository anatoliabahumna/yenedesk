function getDbErrorResponse(error) {
  const message = error.message || '';

  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || message.includes('UNIQUE constraint failed')) {
    return {
      status: 409,
      message: 'A record with that value already exists',
    };
  }

  if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY' || message.includes('FOREIGN KEY constraint failed')) {
    return {
      status: 422,
      message: 'Referenced record does not exist',
    };
  }

  if (error.code === 'SQLITE_CONSTRAINT_CHECK' || message.includes('CHECK constraint failed')) {
    return {
      status: 422,
      message: 'Value violates a check constraint',
    };
  }

  return null;
}

function handleDbError(res, error) {
  const safeError = getDbErrorResponse(error);

  if (safeError) {
    return res.status(safeError.status).json({ error: safeError.message });
  }

  return res.status(500).json({ error: 'Internal server error' });
}

module.exports = {
  getDbErrorResponse,
  handleDbError,
};
