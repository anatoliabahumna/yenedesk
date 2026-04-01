const { createValidationError } = require('../lib/http-errors');

// Validation middleware factory
function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse({
      body: req.body,
      query: req.query,
      params: req.params,
    });

    if (!result.success) {
      return next(createValidationError(result.error.issues));
    }

    if (result.data.body !== undefined) {
      req.body = result.data.body;
    }

    if (result.data.query !== undefined) {
      req.query = result.data.query;
    }

    if (result.data.params !== undefined) {
      req.params = result.data.params;
    }

    return next();
  }
}

module.exports = { validate };
