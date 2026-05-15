const { z } = require('zod');

const zodSchema = z.object({
  date: z.string().trim().min(1),
  type: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).default('dinner'),
  note: z.string().trim().optional().default(''),
});

const schema = {
  type: 'function',
  function: {
    name: 'log_meal',
    description: 'Log a meal plan entry for a specific date and meal type.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['date', 'type'],
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
        type: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
        note: { type: 'string', description: 'What was eaten or planned', default: '' },
      },
    },
  },
};

module.exports = {
  schema,
  zodSchema,
};
