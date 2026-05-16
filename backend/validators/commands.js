const { z } = require('zod');

const commandTextSchema = z.string().trim().min(1, 'Command text is required').max(500);

const previewCommandSchema = z.object({
  body: z.object({
    text: commandTextSchema,
  }),
});

const executeCommandSchema = z.object({
  body: z.object({
    text: commandTextSchema,
    confirmed: z.boolean().optional(),
  }),
});

module.exports = {
  executeCommandSchema,
  previewCommandSchema,
};
