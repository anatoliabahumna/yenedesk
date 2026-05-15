const { z } = require('zod');

const matchZodSchema = z.object({
  recent_within_days: z.number().int().positive().max(365).optional(),
  content_contains: z.string().trim().min(1).optional(),
  date: z.string().trim().min(1).optional(),
}).refine(
  (match) => Boolean(match.recent_within_days || match.content_contains || match.date),
  { message: 'At least one match field is required' },
);

const matchSchema = {
  type: 'object',
  additionalProperties: false,
  description: 'How to find the existing row to edit or delete. Include at least one field.',
  properties: {
    recent_within_days: { type: 'integer', minimum: 1, maximum: 365 },
    content_contains: { type: 'string' },
    date: { type: 'string' },
  },
};

function functionTool({ name, description, properties }) {
  return {
    schema: {
      type: 'function',
      function: {
        name,
        description,
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['match'],
          properties: {
            match: matchSchema,
            ...properties,
          },
        },
      },
    },
  };
}

function requireEditableField(schema, fields) {
  return schema.refine(
    (payload) => fields.some((field) => Object.prototype.hasOwnProperty.call(payload, field)),
    { message: 'At least one editable field is required' },
  );
}

const editTaskPayloadSchema = requireEditableField(
  z.object({
    match: matchZodSchema,
    content: z.string().trim().min(1).optional(),
    type: z.enum(['focus', 'general']).optional(),
    due_date: z.string().trim().nullable().optional(),
    recurrence_rule: z.string().trim().max(80).nullable().optional(),
  }),
  ['content', 'type', 'due_date', 'recurrence_rule'],
);

const editFinanceTransactionPayloadSchema = requireEditableField(
  z.object({
    match: matchZodSchema,
    amount: z.number().positive().optional(),
    date: z.string().trim().min(1).optional(),
    category_name: z.string().trim().min(1).optional(),
    category_kind: z.enum(['income', 'expense']).optional(),
    note: z.string().optional(),
  }),
  ['amount', 'date', 'category_name', 'category_kind', 'note'],
);

const editWorkoutPayloadSchema = requireEditableField(
  z.object({
    match: matchZodSchema,
    date: z.string().trim().min(1).optional(),
    type: z.enum(['Gym', 'Running', 'Cycling', 'Walking', 'Yoga', 'Sports']).optional(),
    duration_minutes: z.number().int().nonnegative().optional(),
    calories_burned: z.number().int().nonnegative().optional(),
    steps: z.number().int().nonnegative().optional(),
    note: z.string().optional(),
  }),
  ['date', 'type', 'duration_minutes', 'calories_burned', 'steps', 'note'],
);

const deletePayloadSchema = z.object({
  match: matchZodSchema,
});

const editTask = {
  ...functionTool({
    name: 'edit_task',
    description: 'Edit an existing task or reminder matched by recent date, content, or exact date.',
    properties: {
      content: { type: 'string' },
      type: { type: 'string', enum: ['focus', 'general'] },
      due_date: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      recurrence_rule: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    },
  }),
  zodSchema: editTaskPayloadSchema,
};

const editFinanceTransaction = {
  ...functionTool({
    name: 'edit_finance_transaction',
    description: 'Edit an existing finance transaction matched by recent date, content, category, or exact date.',
    properties: {
      amount: { type: 'number' },
      date: { type: 'string' },
      category_name: { type: 'string' },
      category_kind: { type: 'string', enum: ['income', 'expense'] },
      note: { type: 'string' },
    },
  }),
  zodSchema: editFinanceTransactionPayloadSchema,
};

const editWorkout = {
  ...functionTool({
    name: 'edit_workout',
    description: 'Edit an existing workout matched by recent date, content, type, or exact date.',
    properties: {
      date: { type: 'string' },
      type: { type: 'string', enum: ['Gym', 'Running', 'Cycling', 'Walking', 'Yoga', 'Sports'] },
      duration_minutes: { type: 'integer', minimum: 0 },
      calories_burned: { type: 'integer', minimum: 0 },
      steps: { type: 'integer', minimum: 0 },
      note: { type: 'string' },
    },
  }),
  zodSchema: editWorkoutPayloadSchema,
};

const deleteTask = {
  ...functionTool({
    name: 'delete_task',
    description: 'Soft-delete an existing task or reminder matched by recent date, content, or exact date.',
    properties: {},
  }),
  zodSchema: deletePayloadSchema,
};

const deleteFinanceTransaction = {
  ...functionTool({
    name: 'delete_finance_transaction',
    description: 'Soft-delete an existing finance transaction matched by recent date, content, category, or exact date.',
    properties: {},
  }),
  zodSchema: deletePayloadSchema,
};

const deleteMeal = {
  ...functionTool({
    name: 'delete_meal',
    description: 'Soft-delete an existing meal plan matched by recent date, content, meal type, or exact date.',
    properties: {},
  }),
  zodSchema: deletePayloadSchema,
};

const tools = [
  editFinanceTransaction,
  editTask,
  editWorkout,
  deleteTask,
  deleteFinanceTransaction,
  deleteMeal,
];

const payloadSchemas = {
  edit_finance_transaction: editFinanceTransactionPayloadSchema,
  edit_task: editTaskPayloadSchema,
  edit_workout: editWorkoutPayloadSchema,
  delete_task: deletePayloadSchema,
  delete_finance_transaction: deletePayloadSchema,
  delete_meal: deletePayloadSchema,
};

module.exports = {
  deleteFinanceTransaction,
  deleteMeal,
  deleteTask,
  editFinanceTransaction,
  editTask,
  editWorkout,
  matchZodSchema,
  payloadSchemas,
  tools,
};
