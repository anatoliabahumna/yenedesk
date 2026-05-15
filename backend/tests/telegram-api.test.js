const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestApp } = require('./helpers/test-app');

test('getTelegramFile fetches metadata and downloadTelegramFile returns a buffer', async () => {
  const context = createTestApp({
    env: {
      TELEGRAM_BOT_TOKEN: 'telegram-token',
    },
  });
  try {
    const {
      downloadTelegramFile,
      getTelegramFile,
    } = require('../lib/integrations/telegram-api');
    const calls = [];
    const fetchImpl = async (url, options = {}, requestOptions = {}) => {
      calls.push({ url, options, requestOptions });

      if (String(url).includes('/getFile')) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            result: {
              file_id: 'voice-file-id',
              file_path: 'voice/file one.ogg',
            },
          }),
        };
      }

      if (String(url).includes('/file/')) {
        return {
          ok: true,
          arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer,
        };
      }

      throw new Error(`Unhandled fetch URL in test: ${url}`);
    };

    const file = await getTelegramFile('voice-file-id', { fetchImpl });
    const buffer = await downloadTelegramFile(file, { fetchImpl });

    assert.equal(calls[0].url, 'https://api.telegram.org/bottelegram-token/getFile');
    assert.deepEqual(JSON.parse(calls[0].options.body), { file_id: 'voice-file-id' });
    assert.equal(calls[0].requestOptions.timeoutMs, 10000);
    assert.equal(calls[1].url, 'https://api.telegram.org/file/bottelegram-token/voice/file%20one.ogg');
    assert.equal(calls[1].requestOptions.timeoutMs, 10000);
    assert.equal(Buffer.isBuffer(buffer), true);
    assert.deepEqual([...buffer], [1, 2, 3, 4]);
  } finally {
    context.cleanup();
  }
});
