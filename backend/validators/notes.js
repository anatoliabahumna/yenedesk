const { z } = require('zod');

const noteKindSchema = z.enum(['note', 'journal']);
const numericIdSchema = z.string().regex(/^\d+$/, 'ID must be a valid number');
const pinnedFlagSchema = z
  .union([z.boolean(), z.number().int().min(0).max(1)])
  .transform((value) => (value === true || value === 1 ? 1 : 0));
const tagSchema = z.string().trim().min(1).max(50);
const tagListSchema = z.array(tagSchema).max(50).optional();

const getNotesSchema = z.object({
  query: z.object({
    kind: noteKindSchema.optional(),
    tag: z.string().trim().min(1).optional(),
    pinned: z.enum(['list', 'dashboard']).optional(),
  }),
});

const searchNotesSchema = z.object({
  query: z.object({
    q: z.string().trim().min(1, 'Search query is required'),
    limit: z.string().trim().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(100)).optional(),
    offset: z.string().trim().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(10000)).optional(),
  }),
});

const createNoteSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1, 'Title is required and cannot be empty'),
    content: z.string().optional().default(''),
    kind: noteKindSchema.optional().default('note'),
    is_pinned: pinnedFlagSchema.optional(),
    is_dashboard_pinned: pinnedFlagSchema.optional(),
    journal_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    tags: tagListSchema,
  }),
});

const updateNoteSchema = z.object({
  params: z.object({
    id: numericIdSchema,
  }),
  body: z.object({
    title: z.string().trim().min(1).optional(),
    content: z.string().optional(),
    kind: noteKindSchema.optional(),
    is_pinned: pinnedFlagSchema.optional(),
    is_dashboard_pinned: pinnedFlagSchema.optional(),
    journal_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    tags: tagListSchema,
  }).refine(
    (data) =>
      data.title !== undefined ||
      data.content !== undefined ||
      data.kind !== undefined ||
      data.is_pinned !== undefined ||
      data.is_dashboard_pinned !== undefined ||
      data.journal_date !== undefined ||
      data.tags !== undefined,
    {
      message: 'At least one note field must be provided',
    },
  ),
});

const deleteNoteSchema = z.object({
  params: z.object({
    id: numericIdSchema,
  }),
});

const noteIdParamsSchema = z.object({
  params: z.object({
    id: numericIdSchema,
  }),
});

const restoreRevisionSchema = z.object({
  params: z.object({
    id: numericIdSchema,
    revisionId: numericIdSchema,
  }),
});

const renameTagSchema = z.object({
  params: z.object({
    tag: z.string().trim().min(1),
  }),
  body: z.object({
    to: z.string().trim().min(1).max(50),
  }),
});

const tagParamsSchema = z.object({
  params: z.object({
    tag: z.string().trim().min(1),
  }),
});

module.exports = {
  createNoteSchema,
  deleteNoteSchema,
  getNotesSchema,
  noteIdParamsSchema,
  noteKindSchema,
  renameTagSchema,
  restoreRevisionSchema,
  searchNotesSchema,
  tagParamsSchema,
  updateNoteSchema,
};
