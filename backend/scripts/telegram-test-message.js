const { sendTelegramMessage } = require('../lib/integrations/telegram-api');
const { assertTelegramConfig } = require('../lib/integrations/config');

async function main() {
  const config = assertTelegramConfig();
  const result = await sendTelegramMessage({
    chatId: config.allowedUserId,
    text: `YeneDesk Telegram test ${new Date().toISOString()}`,
  });

  console.log(JSON.stringify({
    ok: true,
    messageId: result.message_id,
    chatId: result.chat?.id || config.allowedUserId,
  }, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
