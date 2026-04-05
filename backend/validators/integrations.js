const { z } = require('zod');
const { normalizeBaseUrl } = require('../lib/integrations/config');

function optionalTrimmedString(maxLength, tooLongMessage) {
  return z.string().trim().max(maxLength, tooLongMessage).optional();
}

const fireworksConfigSchema = z
  .object({
    apiKey: optionalTrimmedString(500, 'API key is too long.'),
    clearApiKey: z.boolean().optional(),
    model: optionalTrimmedString(200, 'Model is too long.'),
  })
  .superRefine((value, ctx) => {
    if (value.clearApiKey && value.apiKey) {
      ctx.addIssue({
        code: 'custom',
        path: ['apiKey'],
        message: 'Provide a new API key or clear the saved API key, not both.',
      });
    }
  });

const telegramConfigSchema = z
  .object({
    botToken: optionalTrimmedString(200, 'Bot token is too long.'),
    clearBotToken: z.boolean().optional(),
    allowedUserId: z
      .string()
      .trim()
      .max(100, 'Allowed user ID is too long.')
      .refine((value) => value === '' || /^\d+$/.test(value), {
        message: 'Allowed user ID must contain only digits.',
      })
      .optional(),
    webhookSecret: optionalTrimmedString(200, 'Webhook secret is too long.'),
    clearWebhookSecret: z.boolean().optional(),
    appBaseUrl: optionalTrimmedString(500, 'App base URL is too long.'),
  })
  .superRefine((value, ctx) => {
    if (value.clearBotToken && value.botToken) {
      ctx.addIssue({
        code: 'custom',
        path: ['botToken'],
        message: 'Provide a new bot token or clear the saved bot token, not both.',
      });
    }

    if (value.clearWebhookSecret && value.webhookSecret) {
      ctx.addIssue({
        code: 'custom',
        path: ['webhookSecret'],
        message: 'Provide a new webhook secret or clear the saved webhook secret, not both.',
      });
    }

    if (!value.appBaseUrl) {
      return;
    }

    try {
      const url = new URL(normalizeBaseUrl(value.appBaseUrl));
      if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error('unsupported');
      }
    } catch {
      ctx.addIssue({
        code: 'custom',
        path: ['appBaseUrl'],
        message: 'App base URL must be a valid http or https URL.',
      });
    }
  });

const updateIntegrationConfigSchema = z.object({
  body: z
    .object({
      fireworks: fireworksConfigSchema.optional(),
      telegram: telegramConfigSchema.optional(),
    })
    .default({}),
});

module.exports = {
  updateIntegrationConfigSchema,
};
