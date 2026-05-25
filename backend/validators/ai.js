const { z } = require('zod');

function parseDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

const dateTimeQueryParam = z
  .string()
  .trim()
  .min(1)
  .transform((value, ctx) => {
    const parsed = parseDateTime(value);
    if (!parsed) {
      ctx.addIssue({
        code: 'custom',
        message: 'must be a valid date-time',
      });
      return z.NEVER;
    }
    return parsed;
  });

const aiCallsQuerySchema = z.object({
  query: z
    .object({
      since: dateTimeQueryParam.optional(),
      until: dateTimeQueryParam.optional(),
      purpose: z.string().trim().min(1).max(80).optional(),
      provider: z.string().trim().min(1).max(80).optional(),
      limit: z
        .string()
        .trim()
        .regex(/^\d+$/, 'limit must be an integer')
        .transform(Number)
        .pipe(z.number().int().min(1).max(500))
        .default('100'),
    })
    .superRefine((value, ctx) => {
      if (value.since && value.until && value.since > value.until) {
        ctx.addIssue({
          code: 'custom',
          path: ['until'],
          message: 'until must be on or after since',
        });
      }
    }),
});

module.exports = {
  aiCallsQuerySchema,
  listConversationsQuerySchema: z.object({
    query: z.object({
      limit: z
        .string()
        .trim()
        .regex(/^\d+$/, 'limit must be an integer')
        .transform(Number)
        .pipe(z.number().int().min(1).max(100))
        .default('25'),
      offset: z
        .string()
        .trim()
        .regex(/^\d+$/, 'offset must be an integer')
        .transform(Number)
        .pipe(z.number().int().min(0))
        .default('0'),
    }),
  }),
  messagePaginationSchema: z.object({
    params: z.object({
      id: z.string().trim().regex(/^\d+$/, 'id must be an integer').transform(Number),
    }),
    query: z.object({
      before: z
        .string()
        .trim()
        .regex(/^\d+$/, 'before must be an integer')
        .transform(Number)
        .optional(),
      limit: z
        .string()
        .trim()
        .regex(/^\d+$/, 'limit must be an integer')
        .transform(Number)
        .pipe(z.number().int().min(1).max(100))
        .default('50'),
    }),
  }),
  createConversationBodySchema: z.object({
    body: z.object({
      title: z.string().trim().min(1).max(200).optional().nullable(),
    }),
  }),
  renameConversationSchema: z.object({
    params: z.object({
      id: z.string().trim().regex(/^\d+$/, 'id must be an integer').transform(Number),
    }),
    body: z.object({
      title: z.string().trim().min(1).max(200),
    }),
  }),
  conversationIdParamSchema: z.object({
    params: z.object({
      id: z.string().trim().regex(/^\d+$/, 'id must be an integer').transform(Number),
    }),
  }),
};
