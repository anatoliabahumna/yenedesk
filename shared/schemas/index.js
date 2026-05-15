const { z } = require('zod');

const recurrenceRuleSchema = z.string().trim().max(80).nullable().optional();
const taskSchema = z.object({
  id: z.number().int().optional(),
  content: z.string().trim().min(1),
  type: z.enum(['reminder', 'focus', 'general']).default('general'),
  due_date: z.string().nullable().optional(),
  original_due_date: z.string().nullable().optional(),
  recurrence_rule: recurrenceRuleSchema,
  recurrence_group_id: z.string().nullable().optional(),
  parent_task_id: z.number().int().positive().nullable().optional(),
  subtasks: z.array(z.string().trim().min(1)).default([]),
});

const noteSchema = z.object({
  id: z.number().int().optional(),
  title: z.string().trim().min(1),
  content: z.string().default(''),
  kind: z.enum(['note', 'journal']).default('note'),
  tags: z.array(z.string().trim().min(1).max(50)).default([]),
  is_pinned: z.union([z.boolean(), z.number()]).optional(),
  is_dashboard_pinned: z.union([z.boolean(), z.number()]).optional(),
  journal_date: z.string().nullable().optional(),
});

const financeTransactionSchema = z.object({
  id: z.number().int().optional(),
  category_id: z.number().int().positive(),
  amount: z.number().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().default(''),
});

const financeBudgetSchema = z.object({
  category_id: z.number().int().positive(),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  amount: z.number().nonnegative(),
});

const financeRecurringSchema = z.object({
  id: z.number().int().optional(),
  category_id: z.number().int().positive(),
  amount: z.number().positive(),
  recurrence_rule: z.string().trim().min(1).max(80),
  next_due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().default(''),
  active: z.union([z.boolean(), z.number()]).default(1),
});

const captureActionSchema = z.discriminatedUnion('kind', [
  noteSchema.extend({ kind: z.enum(['note', 'journal']) }),
  taskSchema.extend({ kind: z.enum(['task', 'reminder']) }),
  z.object({
    kind: z.literal('expense'),
    amount: z.number().positive(),
    date: z.string().min(1),
    category_name: z.string().optional(),
    category_hint: z.string().optional(),
    category_kind: z.enum(['income', 'expense']).default('expense'),
    recurrence_rule: recurrenceRuleSchema,
    note: z.string().default(''),
  }),
  z.object({
    kind: z.literal('budget'),
    category_name: z.string().trim().min(1),
    amount: z.number().nonnegative(),
    month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  }),
]);

module.exports = {
  captureActionSchema,
  financeBudgetSchema,
  financeRecurringSchema,
  financeTransactionSchema,
  noteSchema,
  recurrenceRuleSchema,
  taskSchema,
};
