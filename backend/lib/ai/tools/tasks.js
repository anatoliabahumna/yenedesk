const { z } = require('zod');

const zodSchema = z.object({
  content: z.string().trim().min(1),
  type: z.enum(['focus', 'general']).default('general'),
  due_date: z.string().trim().nullable().optional(),
  recurrence_rule: z.string().trim().nullable().optional(),
  parent_task_id: z.number().int().positive().nullable().optional(),
  subtasks: z.array(z.string().trim()).default([]),
});

const schema = {
  type: 'function',
  function: {
    name: 'create_task',
    description: 'Create a task, focus item, or reminder-like action with optional due date, subtasks, and recurrence.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['content'],
      properties: {
        content: { type: 'string', description: 'Task description' },
        type: { type: 'string', enum: ['focus', 'general'], default: 'general' },
        due_date: {
          anyOf: [
            { type: 'string', description: 'ISO 8601 date or datetime string' },
            { type: 'null' },
          ],
        },
        recurrence_rule: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'Optional recurrence DSL such as weekdays@08:30' },
        parent_task_id: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        subtasks: { type: 'array', items: { type: 'string' }, default: [] },
      },
    },
  },
};

module.exports = {
  schema,
  zodSchema,
};
