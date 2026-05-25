const { z } = require('zod');

const parsedItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('note'),
    title: z.string().trim().optional(),
    content: z.string().trim().min(1),
    tags: z.array(z.string().trim()).default([]),
  }),
  z.object({
    kind: z.literal('journal'),
    title: z.string().trim().optional(),
    content: z.string().trim().min(1),
    tags: z.array(z.string().trim()).default([]),
  }),
  z.object({
    kind: z.literal('reminder'),
    content: z.string().trim().min(1),
    due_date: z.string().trim().nullable().optional(),
    recurrence_rule: z.string().trim().nullable().optional(),
    subtasks: z.array(z.string().trim()).default([]),
  }),
  z.object({
    kind: z.literal('finance'),
    amount: z.number().positive(),
    transactionType: z.enum(['expense', 'income']).default('expense'),
    currency: z.string().trim().optional(),
    category: z.string().trim().optional(),
    note: z.string().trim().optional(),
    occurredAt: z.string().trim().optional(),
  }),
  z.object({
    kind: z.literal('fitness'),
    activity: z.string().trim().min(1),
    durationMin: z.number().int().nonnegative().optional(),
    distanceKm: z.number().nonnegative().optional(),
    occurredAt: z.string().trim().optional(),
  }),
  z.object({
    kind: z.literal('meal'),
    title: z.string().trim().min(1),
    slot: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional(),
    plannedFor: z.string().trim().optional(),
  }),
]);

const zodSchema = z.object({
  items: z.array(parsedItemSchema).default([]),
});

const schema = {
  type: 'function',
  function: {
    name: 'capture_items',
    description:
      'Extract zero or more notes, journals, reminders, finance entries, fitness sessions, and meal plans from a personal productivity message. Use finance for money in/out, fitness for exercise, and meal for planned or eaten meals.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['items'],
      properties: {
        items: {
          type: 'array',
          items: {
            oneOf: [
              {
                type: 'object',
                additionalProperties: false,
                required: ['kind', 'title', 'content'],
                properties: {
                  kind: { type: 'string', enum: ['note'] },
                  title: { type: 'string' },
                  content: { type: 'string' },
                  tags: { type: 'array', items: { type: 'string' }, default: [] },
                },
              },
              {
                type: 'object',
                additionalProperties: false,
                required: ['kind', 'title', 'content'],
                properties: {
                  kind: { type: 'string', enum: ['journal'] },
                  title: { type: 'string' },
                  content: { type: 'string' },
                  tags: { type: 'array', items: { type: 'string' }, default: [] },
                },
              },
              {
                type: 'object',
                additionalProperties: false,
                required: ['kind', 'content', 'due_date'],
                properties: {
                  kind: { type: 'string', enum: ['reminder'] },
                  content: { type: 'string' },
                  due_date: {
                    anyOf: [
                      { type: 'string', description: 'ISO 8601 date or datetime string' },
                      { type: 'null' },
                    ],
                  },
                  recurrence_rule: {
                    anyOf: [
                      { type: 'string', description: 'Optional recurrence DSL such as weekdays@08:30' },
                      { type: 'null' },
                    ],
                  },
                  subtasks: { type: 'array', items: { type: 'string' }, default: [] },
                },
              },
              {
                type: 'object',
                additionalProperties: false,
                required: ['kind', 'amount'],
                properties: {
                  kind: { type: 'string', enum: ['finance'] },
                  amount: { type: 'number', description: 'Positive transaction amount' },
                  transactionType: { type: 'string', enum: ['expense', 'income'], description: 'Use income for money received and expense for money spent' },
                  currency: { type: 'string', description: 'Optional currency code from the message' },
                  category: { type: 'string', description: 'Optional category such as Food, Transport, Salary' },
                  note: { type: 'string', description: 'Optional note for the transaction' },
                  occurredAt: { type: 'string', description: 'Optional ISO date or datetime' },
                },
              },
              {
                type: 'object',
                additionalProperties: false,
                required: ['kind', 'activity'],
                properties: {
                  kind: { type: 'string', enum: ['fitness'] },
                  activity: { type: 'string', description: 'Activity name such as Running, Walking, Gym' },
                  durationMin: { type: 'integer', description: 'Optional duration in minutes' },
                  distanceKm: { type: 'number', description: 'Optional distance in kilometers' },
                  occurredAt: { type: 'string', description: 'Optional ISO date or datetime' },
                },
              },
              {
                type: 'object',
                additionalProperties: false,
                required: ['kind', 'title'],
                properties: {
                  kind: { type: 'string', enum: ['meal'] },
                  title: { type: 'string', description: 'Meal or dish text' },
                  slot: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
                  plannedFor: { type: 'string', description: 'Optional ISO date or datetime' },
                },
              },
            ],
          },
        },
      },
    },
  },
};

module.exports = {
  schema,
  zodSchema,
  parsedItemSchema,
};
