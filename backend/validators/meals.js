const { z } = require('zod');

const mealTypeSchema = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);

// Recipe schemas
const recipeIntField = z.number().int().min(0).nullable();

const createRecipeSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1, 'Recipe title is required and cannot be empty'),
    ingredients: z.string().optional().default(''),
    steps: z.string().optional().default(''),
    prep_minutes: recipeIntField.optional(),
    servings: recipeIntField.optional(),
    calories: recipeIntField.optional(),
  }),
});

const updateRecipeSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
  body: z.object({
    title: z.string().trim().min(1).optional(),
    ingredients: z.string().nullable().optional(),
    steps: z.string().nullable().optional(),
    prep_minutes: recipeIntField.optional(),
    servings: recipeIntField.optional(),
    calories: recipeIntField.optional(),
  }).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  }),
});

const deleteRecipeSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
});

// Meal plan schemas
const createPlanSchema = z.object({
  body: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
    type: mealTypeSchema.optional().default('dinner'),
    recipe_id: z.number().int().positive().nullable().optional(),
    note: z.string().optional().default(''),
  }),
});

const updatePlanSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
  body: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional(),
    type: mealTypeSchema.optional(),
    recipe_id: z.number().int().positive().nullable().optional(),
    note: z.string().nullable().optional(),
  }).refine((data) => data.date !== undefined || data.type !== undefined || data.recipe_id !== undefined || data.note !== undefined, {
    message: 'At least one field (date, type, recipe, or note) must be provided',
  }),
});

const deletePlanSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be a valid number'),
  }),
});

module.exports = {
  createRecipeSchema,
  updateRecipeSchema,
  deleteRecipeSchema,
  createPlanSchema,
  updatePlanSchema,
  deletePlanSchema,
};
