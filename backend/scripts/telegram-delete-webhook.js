const {
  deleteTelegramWebhook,
  getTelegramWebhookInfo,
} = require('../lib/integrations/telegram-api');

async function main() {
  await deleteTelegramWebhook();
  const info = await getTelegramWebhookInfo();

  console.log('Webhook removed.');
  console.log(JSON.stringify(info, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
