const { z } = require('zod');

const numericIdSchema = z.string().regex(/^\d+$/, 'ID must be a valid number');
const isoDateLikeSchema = z.string().trim().min(1);

const noteActionSchema = z.object({
  kind: z.enum(['note', 'journal']),
  title: z.string().trim().min(1, 'Title is required'),
  content: z.string().trim().min(1, 'Content is required'),
  tags: z.array(z.string().trim().min(1).max(50)).optional().default([]),
});

const reminderActionSchema = z.object({
  kind: z.literal('reminder'),
  content: z.string().trim().min(1, 'Content is required'),
  due_date: z.string().trim().nullable().optional(),
  recurrence_rule: z.string().trim().max(80).nullable().optional(),
  parent_task_id: z.number().int().positive().nullable().optional(),
  subtasks: z.array(z.string().trim().min(1)).optional().default([]),
});

const workoutActionSchema = z.object({
  kind: z.literal('workout'),
  date: isoDateLikeSchema,
  type: z.enum(['Gym', 'Running', 'Cycling', 'Walking', 'Yoga', 'Sports']).optional().default('Gym'),
  duration_minutes: z.number().int().nonnegative().optional().default(0),
  calories_burned: z.number().int().nonnegative().optional().default(0),
  steps: z.number().int().nonnegative().optional().default(0),
  note: z.string().optional().default(''),
});

const expenseActionSchema = z.object({
  kind: z.literal('expense'),
  amount: z.number().positive('Amount must be greater than 0'),
  date: isoDateLikeSchema,
  category_name: z.string().trim().optional(),
  category_hint: z.string().trim().optional(),
  category_kind: z.enum(['income', 'expense']).optional().default('expense'),
  recurrence_rule: z.string().trim().max(80).nullable().optional(),
  note: z.string().optional().default(''),
});

const mealActionSchema = z.object({
  kind: z.literal('meal'),
  date: isoDateLikeSchema,
  type: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional().default('dinner'),
  note: z.string().optional().default(''),
});

const taskActionSchema = z.object({
  kind: z.literal('task'),
  content: z.string().trim().min(1, 'Content is required'),
  type: z.enum(['focus', 'general']).optional().default('general'),
  due_date: z.string().trim().nullable().optional(),
  recurrence_rule: z.string().trim().max(80).nullable().optional(),
  parent_task_id: z.number().int().positive().nullable().optional(),
  subtasks: z.array(z.string().trim().min(1)).optional().default([]),
});

const budgetActionSchema = z.object({
  kind: z.literal('budget'),
  category_name: z.string().trim().min(1),
  amount: z.number().nonnegative(),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
});

const ingestionActionSchema = z.discriminatedUnion('kind', [
  noteActionSchema,
  reminderActionSchema,
  workoutActionSchema,
  expenseActionSchema,
  mealActionSchema,
  taskActionSchema,
  budgetActionSchema,
]);

const ingestionIdParamsSchema = z.object({
  params: z.object({
    id: numericIdSchema,
  }),
});

const updateIngestionSchema = z.object({
  params: z.object({
    id: numericIdSchema,
  }),
  body: z.object({
    draft_actions: z.array(ingestionActionSchema).min(1, 'At least one draft action is required'),
  }),
});

module.exports = {
  ingestionActionSchema,
  ingestionIdParamsSchema,
  updateIngestionSchema,
};
