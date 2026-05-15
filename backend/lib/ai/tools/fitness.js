const { z } = require('zod');

const zodSchema = z.object({
  date: z.string().trim().min(1),
  type: z.enum(['Gym', 'Running', 'Cycling', 'Walking', 'Yoga', 'Sports']).default('Gym'),
  duration_minutes: z.number().int().nonnegative().default(0),
  calories_burned: z.number().int().nonnegative().default(0),
  steps: z.number().int().nonnegative().default(0),
  note: z.string().trim().optional().default(''),
});

const schema = {
  type: 'function',
  function: {
    name: 'log_workout',
    description: 'Log a fitness workout or exercise session with duration, calories, and steps.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['date', 'type'],
      properties: {
        date: { type: 'string', description: 'Date of workout in YYYY-MM-DD format' },
        type: { type: 'string', enum: ['Gym', 'Running', 'Cycling', 'Walking', 'Yoga', 'Sports'] },
        duration_minutes: { type: 'integer', description: 'Duration in minutes', default: 0 },
        calories_burned: { type: 'integer', description: 'Calories burned', default: 0 },
        steps: { type: 'integer', description: 'Step count', default: 0 },
        note: { type: 'string', description: 'Optional note about the session', default: '' },
      },
    },
  },
};

module.exports = {
  schema,
  zodSchema,
};
