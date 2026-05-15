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
]);

const zodSchema = z.object({
  items: z.array(parsedItemSchema).default([]),
});

const schema = {
  type: 'function',
  function: {
    name: 'capture_items',
    description:
      'Extract zero or more notes, journals, and reminders from a personal productivity message.',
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
