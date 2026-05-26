const { z } = require('zod');
const { recurrenceRuleSchema } = require('./recurrence');

const numericIdSchema = z.string().regex(/^\d+$/, 'ID must be a valid number');
const monthSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM');
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');
const categoryKindSchema = z.enum(['income', 'expense']);
const categoryNameSchema = z.string({
  error: (issue) => (issue.input === null ? 'Category name cannot be null' : undefined),
}).trim().min(1, 'Category name is required and cannot be empty');
const updateCategoryKindSchema = z.enum(['income', 'expense'], {
  error: (issue) => (issue.input === null ? 'Category kind cannot be null' : undefined),
});
const activeSchema = z
  .union([z.boolean(), z.number().int().min(0).max(1)])
  .transform((value) => (value === true || value === 1 ? 1 : 0));

const createCategorySchema = z.object({
  body: z.object({
    name: categoryNameSchema,
    kind: categoryKindSchema,
  }),
});

const updateCategorySchema = z.object({
  params: z.object({ id: numericIdSchema }),
  body: z.object({
    name: categoryNameSchema.optional(),
    kind: updateCategoryKindSchema.optional(),
  }).refine((data) => data.name !== undefined || data.kind !== undefined, {
    message: 'At least one field (name or kind) must be provided',
  }),
});

const deleteCategorySchema = z.object({
  params: z.object({ id: numericIdSchema }),
});

const createTransactionSchema = z.object({
  body: z.object({
    category_id: z.number().int().positive(),
    amount: z.number().positive('Amount must be greater than 0'),
    date: dateSchema,
    note: z.string().optional().default(''),
    import_batch_id: z.number().int().positive().nullable().optional(),
  }),
});

const updateTransactionSchema = z.object({
  params: z.object({ id: numericIdSchema }),
  body: z.object({
    category_id: z.number().int().positive().optional(),
    amount: z.number().positive('Amount must be greater than 0').optional(),
    date: dateSchema.optional(),
    note: z.string().nullable().optional(),
  }).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  }),
});

const deleteTransactionSchema = z.object({
  params: z.object({ id: numericIdSchema }),
});

const budgetsQuerySchema = z.object({
  query: z.object({
    month: monthSchema,
  }),
});

const upsertBudgetSchema = z.object({
  params: z.object({
    categoryId: numericIdSchema,
    month: monthSchema,
  }),
  body: z.object({
    amount: z.number().nonnegative(),
  }),
});

const recurringIdSchema = z.object({
  params: z.object({ id: numericIdSchema }),
});

const createRecurringSchema = z.object({
  body: z.object({
    category_id: z.number().int().positive(),
    amount: z.number().positive(),
    recurrence_rule: recurrenceRuleSchema,
    next_due_date: dateSchema,
    note: z.string().optional().default(''),
    active: activeSchema.optional().default(1),
  }),
});

const updateRecurringSchema = z.object({
  params: z.object({ id: numericIdSchema }),
  body: z.object({
    category_id: z.number().int().positive().optional(),
    amount: z.number().positive().optional(),
    recurrence_rule: recurrenceRuleSchema.optional(),
    next_due_date: dateSchema.optional(),
    note: z.string().optional(),
    active: activeSchema.optional(),
    skip_next_count: z.number().int().nonnegative().max(100).optional(),
    action: z.enum(['skip_next', 'pause', 'activate']).optional(),
  }).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  }),
});

const summaryQuerySchema = z.object({
  query: z.object({
    month: monthSchema,
  }),
});

const quickAddSchema = z.object({
  body: z.object({
    text: z.string().trim().min(1),
    confirm: z.boolean().optional().default(true),
  }),
});

const importPreviewSchema = z.object({
  body: z.object({
    file_name: z.string().trim().min(1).max(255).optional().default('import.csv'),
    content: z.string().min(1),
    source: z.string().trim().max(80).optional(),
  }),
});

const importCommitSchema = z.object({
  body: z.object({
    file_id: z.string().uuid('file_id must be the UUID returned by /import/preview'),
    mapping: z.object({
      date: z.string().trim().min(1),
      amount: z.string().trim().min(1),
      note: z.string().trim().optional(),
      category: z.string().trim().optional(),
      kind: z.string().trim().optional(),
    }),
    default_category_id: z.number().int().positive().nullable().optional(),
  }),
});

const exportQuerySchema = z.object({
  query: z.object({
    from: dateSchema.optional(),
    to: dateSchema.optional(),
    format: z.enum(['csv']).optional().default('csv'),
  }),
});

const importBatchIdSchema = z.object({
  params: z.object({ id: numericIdSchema }),
});

module.exports = {
  budgetsQuerySchema,
  createCategorySchema,
  createRecurringSchema,
  createTransactionSchema,
  deleteCategorySchema,
  deleteTransactionSchema,
  exportQuerySchema,
  importBatchIdSchema,
  importCommitSchema,
  importPreviewSchema,
  quickAddSchema,
  recurringIdSchema,
  summaryQuerySchema,
  updateCategorySchema,
  updateRecurringSchema,
  updateTransactionSchema,
  upsertBudgetSchema,
};
