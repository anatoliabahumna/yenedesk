const { z } = require('zod');
const { logger } = require('./logger');
const { getDbErrorResponse } = require('./sqlite-errors');

const VALIDATION_ERROR_MESSAGE = 'Validation failed';
const INTERNAL_ERROR_MESSAGE = 'Internal server error';

function formatIssuePath(path = []) {
  const value = path
    .filter((segment) => segment !== undefined && segment !== null && segment !== '')
    .join('.');

  return value || 'body';
}

function formatValidationIssues(issues = []) {
  return issues.map((issue) => ({
    field: formatIssuePath(issue.path),
    message: issue.message,
  }));
}

function createHttpError(status, message, options = {}) {
  const error = new Error(message);
  error.status = status;
  error.expose = options.expose ?? status < 500;

  if (options.code) error.code = options.code;
  if (options.details) error.details = options.details;
  if (options.cause) error.cause = options.cause;

  return error;
}

function createValidationError(issues) {
  return createHttpError(400, VALIDATION_ERROR_MESSAGE, {
    code: 'VALIDATION_ERROR',
    details: formatValidationIssues(issues),
    expose: true,
  });
}

function asyncRoute(handler) {
  return function wrappedRoute(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function isJsonSyntaxError(error) {
  return error instanceof SyntaxError && error.status === 400 && Object.prototype.hasOwnProperty.call(error, 'body');
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof z.ZodError) {
    const validationError = createValidationError(error.issues);
    return res.status(validationError.status).json({
      error: validationError.message,
      details: validationError.details,
    });
  }

  if (isJsonSyntaxError(error)) {
    const validationError = createValidationError([
      {
        path: ['body'],
        message: 'Request body must be valid JSON.',
      },
    ]);

    return res.status(validationError.status).json({
      error: validationError.message,
      details: validationError.details,
    });
  }

  if (error?.status === 400 && Array.isArray(error?.details)) {
    return res.status(400).json({
      error: VALIDATION_ERROR_MESSAGE,
      details: error.details,
    });
  }

  const dbError = getDbErrorResponse(error);
  if (dbError) {
    return res.status(dbError.status).json({ error: dbError.message });
  }

  if (error?.status && error.expose) {
    return res.status(error.status).json({ error: error.message });
  }

  const requestLogger = req.logger || logger;
  requestLogger.error(
    {
      err: error,
      method: req.method,
      path: req.originalUrl,
    },
    'unhandled request error',
  );
  return res.status(500).json({ error: INTERNAL_ERROR_MESSAGE });
}

module.exports = {
  INTERNAL_ERROR_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
  asyncRoute,
  createHttpError,
  createValidationError,
  errorHandler,
  formatValidationIssues,
};
