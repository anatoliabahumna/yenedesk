const { z } = require('zod');

const httpUrlSchema = z
  .string()
  .trim()
  .refine((value) => {
    if (!value) return true;

    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL must be a valid http or https URL');

// Build schemas
const createBuildSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, 'Build name is required and cannot be empty'),
    note: z.string().optional().default(''),
  }),
});

const updateBuildSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
  body: z.object({
    name: z.string().trim().min(1).optional(),
    note: z.string().optional(),
  }).refine((data) => data.name !== undefined || data.note !== undefined, {
    message: 'At least one field (name or note) must be provided',
  }),
});

const deleteBuildSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
});

// Parts schemas
const getPartsSchema = z.object({
  query: z.object({
    build_id: z.string().regex(/^\d+$/, 'build_id must be a valid number').optional(),
  }),
});

const createPartSchema = z.object({
  body: z.object({
    build_id: z.number().int().positive().nullable().optional(),
    category: z.string().trim().min(1, 'Category is required and cannot be empty'),
    part_name: z.string().trim().min(1, 'Part name is required and cannot be empty'),
    store: z.string().optional().default(''),
    price: z.number().min(0, 'Price must be non-negative').optional().default(0),
    url: httpUrlSchema.optional().default(''),
    note: z.string().optional().default(''),
  }),
});

const updatePartSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
  body: z.object({
    build_id: z.number().int().positive().nullable().optional(),
    category: z.string().trim().min(1).optional(),
    part_name: z.string().trim().min(1).optional(),
    store: z.string().optional(),
    price: z.number().min(0, 'Price must be non-negative').optional(),
    url: httpUrlSchema.optional(),
    note: z.string().optional(),
  }).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  }),
});

const deletePartSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
});

// Order schemas
const validStatuses = ['ordered', 'shipped', 'delivered', 'returned', 'cancelled'];

const getOrdersSchema = z.object({
  query: z.object({
    build_id: z.string().regex(/^\d+$/, 'build_id must be a valid number').optional(),
  }),
});

const createOrderSchema = z.object({
  body: z.object({
    build_id: z.number().int().positive().nullable().optional(),
    item: z.string().trim().min(1, 'Item is required and cannot be empty'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
    store: z.string().trim().min(1, 'Store is required and cannot be empty'),
    price: z.number().min(0, 'Price must be non-negative').optional().default(0),
    status: z.enum(validStatuses, {
      errorMap: () => ({ message: `Status must be one of: ${validStatuses.join(', ')}` })
    }),
    courier: z.string().optional().default(''),
    tracking_number: z.string().optional().default(''),
    note: z.string().optional().default(''),
  }),
});

const updateOrderSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
  body: z.object({
    build_id: z.number().int().positive().nullable().optional(),
    item: z.string().trim().min(1).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional(),
    store: z.string().trim().min(1).optional(),
    price: z.number().min(0, 'Price must be non-negative').optional(),
    status: z.enum(validStatuses).optional(),
    courier: z.string().optional(),
    tracking_number: z.string().optional(),
    note: z.string().optional(),
  }).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  }),
});

const deleteOrderSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
});

module.exports = {
  createBuildSchema,
  updateBuildSchema,
  deleteBuildSchema,
  getPartsSchema,
  createPartSchema,
  updatePartSchema,
  deletePartSchema,
  getOrdersSchema,
  createOrderSchema,
  updateOrderSchema,
  deleteOrderSchema,
};
