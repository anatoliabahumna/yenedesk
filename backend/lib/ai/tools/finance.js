const { z } = require('zod');

const expensePayloadSchema = z.object({
  amount: z.number().positive(),
  date: z.string().trim().min(1),
  category_name: z.string().trim().optional(),
  category_hint: z.string().trim().optional(),
  category_kind: z.enum(['income', 'expense']).default('expense'),
  recurrence_rule: z.string().trim().nullable().optional(),
  note: z.string().trim().optional().default(''),
});

const budgetPayloadSchema = z.object({
  category_name: z.string().trim().min(1),
  amount: z.number().nonnegative(),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
});

const logExpense = {
  schema: {
    type: 'function',
    function: {
      name: 'log_expense',
      description: 'Log an income or expense transaction in the finance tracker. Add recurrence_rule when this should repeat.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['amount', 'date', 'category_name', 'category_kind'],
        properties: {
          amount: { type: 'number', description: 'Transaction amount (positive number)' },
          date: { type: 'string', description: 'Transaction date in YYYY-MM-DD format' },
          category_name: { type: 'string', description: 'Category name, e.g. Food, Transport, Salary' },
          category_hint: { type: 'string', description: 'Fuzzy category target when the exact category is unclear' },
          category_kind: { type: 'string', enum: ['income', 'expense'], description: 'Whether this is income or expense' },
          recurrence_rule: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'Optional recurrence DSL such as monthly:1@09:00' },
          note: { type: 'string', description: 'Optional transaction note', default: '' },
        },
      },
    },
  },
  zodSchema: expensePayloadSchema,
};

const setBudget = {
  schema: {
    type: 'function',
    function: {
      name: 'set_budget',
      description: 'Set a monthly budget for an expense category.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['category_name', 'amount'],
        properties: {
          category_name: { type: 'string' },
          amount: { type: 'number' },
          month: { type: 'string', description: 'YYYY-MM when specified, otherwise current month' },
        },
      },
    },
  },
  zodSchema: budgetPayloadSchema,
};

module.exports = {
  logExpense,
  setBudget,
  expensePayloadSchema,
  budgetPayloadSchema,
};
