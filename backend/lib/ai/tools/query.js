const { z } = require('zod');

const zodSchema = z.object({
  module: z.enum(['tasks', 'notes', 'fitness', 'finance', 'meals']),
  period: z.enum(['today', 'tomorrow', 'yesterday', 'this_week', 'this_month', 'all']).default('this_week'),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  filter: z.string().trim().optional().default(''),
});

const schema = {
  type: 'function',
  function: {
    name: 'query_data',
    description: 'Query and summarize workspace data. Use when the user asks a question about their data. Reminder questions belong to the tasks module because reminders are stored as tasks with type "reminder".',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['module'],
      properties: {
        module: { type: 'string', enum: ['tasks', 'notes', 'fitness', 'finance', 'meals'] },
        period: { type: 'string', enum: ['today', 'tomorrow', 'yesterday', 'this_week', 'this_month', 'all'], default: 'this_week' },
        start_date: { type: 'string', description: 'Optional custom range start in YYYY-MM-DD format' },
        end_date: { type: 'string', description: 'Optional custom range end in YYYY-MM-DD format' },
        filter: {
          type: 'string',
          description: 'Optional filter keyword or subtype. For tasks and notes, use a distinctive search term like "doctor" when the user asks about a specific item.',
          default: '',
        },
      },
    },
  },
};

module.exports = {
  schema,
  zodSchema,
};
