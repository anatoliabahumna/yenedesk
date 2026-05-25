const { z } = require('zod');

const weatherLocationSchema = z.object({
  body: z.object({
    latitude: z
      .number({ required_error: 'latitude is required', invalid_type_error: 'latitude must be a number' })
      .min(-90, 'latitude must be between -90 and 90')
      .max(90, 'latitude must be between -90 and 90'),
    longitude: z
      .number({ required_error: 'longitude is required', invalid_type_error: 'longitude must be a number' })
      .min(-180, 'longitude must be between -180 and 180')
      .max(180, 'longitude must be between -180 and 180'),
    location: z
      .string({ required_error: 'location is required' })
      .trim()
      .min(1, 'location name is required')
      .max(120, 'location name is too long'),
    timezone: z.string().trim().max(80, 'timezone is too long').optional(),
  }),
});

const askScopeSchema = z.object({
  module: z.enum(['tasks', 'notes', 'inbox', 'finance', 'fitness', 'meals', 'review', 'today']),
  route: z.string().trim(),
});

const contextScalarSchema = z.union([
  z.string().max(2000, 'context value is too long'),
  z.number(),
  z.boolean(),
  z.null(),
]);

const contextRawSchema = z
  .record(
    z.string().max(80, 'context field name is too long'),
    z.union([contextScalarSchema, z.array(contextScalarSchema).max(30, 'context array is too large')]),
  )
  .refine((value) => Object.keys(value).length <= 50, 'context raw object has too many fields');

const askQuestionSchema = z.object({
  body: z.object({
    question: z
      .string({ required_error: 'question is required' })
      .trim()
      .min(1, 'question is required')
      .max(2000, 'question is too long'),
    scope: askScopeSchema.optional().nullable(),
    contextRef: z
      .object({
        module: z.enum(['tasks', 'notes', 'inbox', 'finance', 'fitness', 'meals', 'review', 'today']),
        id: z.union([z.string(), z.number()]),
        title: z.string().max(300, 'context title is too long').optional(),
        raw: contextRawSchema.optional(),
      })
      .optional()
      .nullable(),
  }),
});

module.exports = {
  askQuestionSchema,
  askScopeSchema,
  weatherLocationSchema,
};
