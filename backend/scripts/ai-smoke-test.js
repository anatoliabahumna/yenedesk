const { chatComplete } = require('../lib/ai/client');
const { getAIStatus } = require('../lib/ai/config');

async function main() {
  const startedAt = Date.now();
  const status = getAIStatus();
  if (!status.configured) {
    throw new Error(`AI is not configured for provider "${status.provider}".`);
  }

  const result = await chatComplete({
    system: 'You are a health-check endpoint. Reply with exactly: YeneDesk AI OK',
    messages: [{ role: 'user', content: 'Return the health-check phrase.' }],
    temperature: 0,
    maxTokens: 24,
  });

  console.log(JSON.stringify({
    ok: true,
    provider: status.provider,
    model: status.model,
    latencyMs: Date.now() - startedAt,
    response: result.content,
  }, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
