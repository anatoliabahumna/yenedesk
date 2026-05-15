const { z } = require('zod');

const zodSchema = z.object({
  reply: z.string().trim().min(1),
});

const schema = {
  type: 'function',
  function: {
    name: 'answer_query',
    description: 'Return the final user-facing reply for a workspace question.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['reply'],
      properties: {
        reply: {
          type: 'string',
          description: 'A concise natural-language answer safe to send directly to the user.',
        },
      },
    },
  },
};

module.exports = {
  schema,
  zodSchema,
};
