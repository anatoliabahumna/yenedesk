const { z } = require('zod');

// Category schemas
const createCategorySchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, 'Category name is required and cannot be empty'),
    kind: z.enum(['income', 'expense'], {
      errorMap: () => ({ message: 'Kind must be either "income" or "expense"' })
    }),
  }),
});

const updateCategorySchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
  body: z.object({
    name: z.string().trim().min(1).optional(),
    kind: z.enum(['income', 'expense']).optional(),
  }).refine((data) => data.name !== undefined || data.kind !== undefined, {
    message: 'At least one field (name or kind) must be provided',
  }),
});

const deleteCategorySchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
});

// Transaction schemas
const createTransactionSchema = z.object({
  body: z.object({
    category_id: z.number({
      required_error: 'Category ID is required',
      invalid_type_error: 'Category ID must be a number'
    }).int().positive(),
    amount: z.number({
      required_error: 'Amount is required',
      invalid_type_error: 'Amount must be a number'
    }).positive('Amount must be greater than 0'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
    note: z.string().optional().default(''),
  }),
});

const updateTransactionSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
  body: z.object({
    category_id: z.number().int().positive().optional(),
    amount: z.number().positive('Amount must be greater than 0').optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional(),
    note: z.string().optional(),
  }).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  }),
});

const deleteTransactionSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
});

module.exports = {
  createCategorySchema,
  updateCategorySchema,
  deleteCategorySchema,
  createTransactionSchema,
  updateTransactionSchema,
  deleteTransactionSchema,
};
