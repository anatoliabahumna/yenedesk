const { z } = require('zod');

const noteKindSchema = z.enum(['note', 'journal']);
const pinnedFlagSchema = z
  .union([z.boolean(), z.number().int().min(0).max(1)])
  .transform((value) => (value === true || value === 1 ? 1 : 0));

const getNotesSchema = z.object({
  query: z.object({
    kind: noteKindSchema.optional(),
  }),
});

const createNoteSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1, 'Title is required and cannot be empty'),
    content: z.string().optional().default(''),
    kind: noteKindSchema.optional().default('note'),
    is_pinned: pinnedFlagSchema.optional(),
  }),
});

const updateNoteSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
  body: z.object({
    title: z.string().trim().min(1).optional(),
    content: z.string().optional(),
    kind: noteKindSchema.optional(),
    is_pinned: pinnedFlagSchema.optional(),
  }).refine(
    (data) =>
      data.title !== undefined ||
      data.content !== undefined ||
      data.kind !== undefined ||
      data.is_pinned !== undefined,
    {
      message: 'At least one field (title, content, kind, or is_pinned) must be provided',
    },
  ),
});

const deleteNoteSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
});

module.exports = {
  createNoteSchema,
  updateNoteSchema,
  deleteNoteSchema,
  getNotesSchema,
  noteKindSchema,
};
