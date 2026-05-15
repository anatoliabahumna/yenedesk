const { z } = require('zod');

const createWorkoutSchema = z.object({
  body: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
    type: z.string().optional().default('General'),
    duration_minutes: z.number().int().nonnegative().optional().default(0),
    calories_burned: z.number().int().nonnegative().optional().default(0),
    steps: z.number().int().nonnegative().optional().default(0),
    note: z.string().optional().default(''),
  }),
});

const updateWorkoutSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
  body: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional(),
    type: z.string().optional(),
    duration_minutes: z.number().int().nonnegative().optional(),
    calories_burned: z.number().int().nonnegative().optional(),
    steps: z.number().int().nonnegative().optional(),
    note: z.string().optional(),
  }).refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'At least one field must be provided',
  }),
});

const deleteWorkoutSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
});

module.exports = {
  createWorkoutSchema,
  updateWorkoutSchema,
  deleteWorkoutSchema,
};
