const { getTelegramUpdates, getTelegramWebhookInfo } = require('../lib/integrations/telegram-api');
const { handleTelegramUpdate } = require('../lib/integrations/telegram-service');

let shouldRun = true;

process.on('SIGINT', () => {
  shouldRun = false;
});

process.on('SIGTERM', () => {
  shouldRun = false;
});

async function main() {
  const webhookInfo = await getTelegramWebhookInfo();
  if (webhookInfo.url) {
    throw new Error('Webhook is active. Run npm run telegram:delete-webhook before polling.');
  }

  let offset = 0;

  console.log('Polling Telegram for updates...');

  while (shouldRun) {
    const updates = await getTelegramUpdates({ offset, timeout: 25 });

    for (const update of updates) {
      await handleTelegramUpdate(update);
      offset = update.update_id + 1;
    }
  }

  console.log('Polling stopped.');
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
