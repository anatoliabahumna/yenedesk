const { z } = require('zod');
const { parseRule } = require('../lib/recurrence');

const recurrenceRuleSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((value) => Boolean(parseRule(value)), {
    message: 'Recurrence rule must be a valid schedule',
  });

const nullableRecurrenceRuleSchema = z.preprocess(
  (value) => {
    if (typeof value === 'string' && value.trim() === '') return null;
    return value;
  },
  recurrenceRuleSchema.nullable().optional(),
);

module.exports = {
  nullableRecurrenceRuleSchema,
  recurrenceRuleSchema,
};
