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
};
