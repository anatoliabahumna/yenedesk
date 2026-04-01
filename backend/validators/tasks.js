const { z } = require('zod');

const taskTypeSchema = z.enum(['reminder', 'focus', 'general']);
const numericIdSchema = z.string().regex(/^\d+$/, 'ID must be a valid number');
const booleanLikeSchema = z
  .string()
  .trim()
  .refine((value) => ['true', 'false', '1', '0'].includes(value), {
    message: 'Completed must be true, false, 1, or 0',
  })
  .transform((value) => value === 'true' || value === '1');
const limitSchema = z
  .string()
  .trim()
  .regex(/^\d+$/, 'Limit must be an integer')
  .transform(Number)
  .pipe(z.number().int().min(1, 'Limit must be at least 1').max(100, 'Limit must be at most 100'));

const getTasksSchema = z.object({
  query: z.object({
    type: taskTypeSchema.optional(),
    completed: booleanLikeSchema.optional(),
    limit: limitSchema.optional(),
  }),
});

const createTaskSchema = z.object({
  body: z.object({
    content: z.string().trim().min(1, 'Content is required and cannot be empty'),
    type: taskTypeSchema.optional().default('general'),
    due_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must be in YYYY-MM-DD format')
      .nullable()
      .optional(),
    is_completed: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
  }),
});

const toggleTaskSchema = z.object({
  params: z.object({
    id: numericIdSchema,
  }),
});

const deleteTaskSchema = z.object({
  params: z.object({
    id: numericIdSchema,
  }),
});

module.exports = {
  createTaskSchema,
  deleteTaskSchema,
  getTasksSchema,
  taskTypeSchema,
  toggleTaskSchema,
};
