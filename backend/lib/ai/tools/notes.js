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

const semanticZodSchema = z.object({
  query: z.string().trim().min(1),
  top_k: z.number().int().min(1).max(20).default(5),
});

const semanticSchema = {
  type: 'function',
  function: {
    name: 'search_notes_semantic',
    description: 'Search notes and journals by semantic similarity.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['query'],
      properties: {
        query: { type: 'string' },
        top_k: { type: 'integer', minimum: 1, maximum: 20, default: 5 },
      },
    },
  },
};

const createNote = {
  schema,
  zodSchema,
};

const searchSemantic = {
  schema: semanticSchema,
  zodSchema: semanticZodSchema,
};

module.exports = {
  schema,
  zodSchema,
  createNote,
  searchSemantic,
};
