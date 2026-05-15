const { z } = require('zod');

const zodSchema = z.object({
  kind: z.enum(['note', 'journal']).default('note'),
  title: z.string().trim().optional(),
  content: z.string().trim().min(1),
  tags: z.array(z.string().trim()).default([]),
});

const schema = {
  type: 'function',
  function: {
    name: 'create_note',
    description: 'Create a tagged note or journal entry.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'content'],
      properties: {
        kind: { type: 'string', enum: ['note', 'journal'], default: 'note' },
        title: { type: 'string' },
        content: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' }, default: [] },
      },
    },
  },
};

module.exports = {
  schema,
  zodSchema,
};
