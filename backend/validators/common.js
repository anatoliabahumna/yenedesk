const { z } = require('zod');

const dateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;

const dateRangeQuerySchema = z
  .object({
    from: z.string().trim().regex(dateOnlyRegex, 'from must be in YYYY-MM-DD format').optional(),
    to: z.string().trim().regex(dateOnlyRegex, 'to must be in YYYY-MM-DD format').optional(),
    limit: z
      .string()
      .trim()
      .regex(/^\d+$/, 'limit must be an integer')
      .transform(Number)
      .pipe(z.number().int().min(1).max(500))
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'to must be on or after from',
      });
    }
  });

module.exports = {
  dateRangeQuerySchema,
};
