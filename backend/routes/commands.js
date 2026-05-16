const express = require('express');
const { asyncRoute, createHttpError } = require('../lib/http-errors');
const { validate } = require('../validators/middleware');
const { executeCommandSchema, previewCommandSchema } = require('../validators/commands');
const { parseCommand } = require('../lib/commands/parser');
const { executeParsedCommand } = require('../lib/commands/executor');

const router = express.Router();

router.post('/preview', validate(previewCommandSchema), (req, res, next) => {
  const parsed = parseCommand(req.body.text);
  if (!parsed) return next(createHttpError(422, 'Command could not be parsed'));
  return res.json(parsed);
});

router.post('/execute', validate(executeCommandSchema), asyncRoute(async (req, res) => {
  const parsed = parseCommand(req.body.text);
  if (!parsed) throw createHttpError(422, 'Command could not be parsed');
  if (parsed.needsConfirmation && !req.body.confirmed) throw createHttpError(422, 'Command needs confirmation before execution');

  const result = executeParsedCommand(parsed);
  if (!result) throw createHttpError(422, 'Command cannot be executed');

  res.status(201).json({
    ...parsed,
    result,
  });
}));

module.exports = router;
