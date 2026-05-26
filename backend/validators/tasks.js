const { z } = require('zod');
const { nullableRecurrenceRuleSchema } = require('./recurrence');

const taskTypeSchema = z.enum(['reminder', 'focus', 'general']);
const taskViewSchema = z.enum(['today', 'upcoming', 'done', 'all']);
const numericIdSchema = z.string().regex(/^\d+$/, 'ID must be a valid number');
const nullableTextSchema = z.string().trim().nullable().optional();
const booleanBodySchema = z
  .union([z.boolean(), z.number().int().min(0).max(1)])
  .transform((value) => (value === true || value === 1 ? 1 : 0));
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

const dueDateSchema = z.string().trim().min(1, 'Due date cannot be empty');
const parentIdBodySchema = z.union([z.number().int().positive(), z.null()]).optional();
const parentIdQuerySchema = z
  .string()
  .trim()
  .regex(/^\d+$/, 'Parent id must be a valid number')
  .transform(Number)
  .optional();

const getTasksSchema = z.object({
  query: z.object({
    type: taskTypeSchema.optional(),
    completed: booleanLikeSchema.optional(),
    limit: limitSchema.optional(),
    view: taskViewSchema.optional(),
    q: z.string().trim().max(200).optional(),
    parent_id: parentIdQuerySchema,
    recurrence_group_id: z.string().trim().max(120).optional(),
  }),
});

const createTaskSchema = z.object({
  body: z.object({
    content: z.string().trim().min(1, 'Content is required and cannot be empty'),
    type: taskTypeSchema.optional().default('general'),
    due_date: nullableTextSchema,
    recurrence_rule: nullableRecurrenceRuleSchema,
    recurrence_group_id: z.string().trim().max(120).optional(),
    parent_task_id: parentIdBodySchema,
    subtasks: z.array(z.string().trim().min(1)).max(100).optional().default([]),
    is_completed: booleanBodySchema.optional(),
  }),
});

const updateTaskSchema = z.object({
  params: z.object({ id: numericIdSchema }),
  body: z.object({
    content: z.string().trim().min(1).optional(),
    type: taskTypeSchema.optional(),
    due_date: nullableTextSchema,
    recurrence_rule: nullableRecurrenceRuleSchema,
    parent_task_id: parentIdBodySchema,
    sort_order: z.number().int().nonnegative().optional(),
    is_completed: booleanBodySchema.optional(),
  }).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  }),
});

const snoozeTaskSchema = z.object({
  params: z.object({ id: numericIdSchema }),
  body: z.object({
    until: dueDateSchema,
  }),
});

const completeTaskSchema = z.object({
  params: z.object({ id: numericIdSchema }),
  body: z.object({
    completed: z.boolean().optional().default(true),
  }).optional().default({ completed: true }),
});

const toggleTaskSchema = z.object({
  params: z.object({ id: numericIdSchema }),
});

const deleteTaskSchema = z.object({
  params: z.object({ id: numericIdSchema }),
});

const reorderTasksSchema = z.object({
  body: z.object({
    ids: z.array(z.number().int().positive()).min(1, 'Provide at least one task id'),
    view: taskViewSchema.optional().default('today'),
  }),
});

module.exports = {
  completeTaskSchema,
  createTaskSchema,
  deleteTaskSchema,
  getTasksSchema,
  reorderTasksSchema,
  snoozeTaskSchema,
  taskTypeSchema,
  toggleTaskSchema,
  updateTaskSchema,
};
