const { setTelegramWebhook, getTelegramWebhookInfo } = require('../lib/integrations/telegram-api');
const { getTelegramWebhookUrl } = require('../lib/integrations/config');

async function main() {
  const webhookUrl = getTelegramWebhookUrl();
  await setTelegramWebhook({ url: webhookUrl });
  const info = await getTelegramWebhookInfo();

  console.log(`Webhook configured for ${webhookUrl}`);
  console.log(JSON.stringify(info, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
