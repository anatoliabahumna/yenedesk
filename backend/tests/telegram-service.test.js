const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function clearBackendModules() {
  for (const key of Object.keys(require.cache)) {
    if (key.includes(`${path.sep}backend${path.sep}`)) {
      delete require.cache[key];
    }
  }
}

function cleanupDatabaseFiles(dbPath) {
  for (const suffix of ['', '-shm', '-wal']) {
    try {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    } catch {
      // Cleanup should not hide the test result.
    }
  }
}

function createTelegramFetchMock(telegramMessageId = 901) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.includes('/sendMessage')) {
      return {
        ok: true,
        json: async () => ({ ok: true, result: { message_id: telegramMessageId } }),
      };
    }
    if (url.includes('/answerCallbackQuery') || url.includes('/editMessageText')) {
      return {
        ok: true,
        json: async () => ({ ok: true, result: true }),
      };
    }
    throw new Error(`Unhandled fetch URL in test: ${url}`);
  };
  return { calls, fetchImpl };
}

function loadTelegramTestContext() {
  const dbPath = path.join(
    os.tmpdir(),
    `yenedesk-telegram-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
  );

  process.env.DATABASE_PATH = dbPath;
  process.env.TELEGRAM_BOT_TOKEN = 'telegram-token';
  process.env.TELEGRAM_ALLOWED_USER_ID = '12345';
  process.env.TELEGRAM_WEBHOOK_SECRET = 'telegram-secret';
  process.env.APP_BASE_URL = 'https://example.test';

  clearBackendModules();

  const db = require('../database');
  const { handleTelegramUpdate } = require('../lib/integrations/telegram-service');

  return {
    db,
    handleTelegramUpdate,
    requireBackend: require,
    teardown() {
      db.close();
      cleanupDatabaseFiles(dbPath);
      delete process.env.DATABASE_PATH;
      delete process.env.TELEGRAM_BOT_TOKEN;
      delete process.env.TELEGRAM_ALLOWED_USER_ID;
      delete process.env.TELEGRAM_WEBHOOK_SECRET;
      delete process.env.APP_BASE_URL;
      clearBackendModules();
    },
  };
}

function makeMessage(messageId, text, fromId = 12345) {
  return {
    message: {
      message_id: messageId,
      text,
      from: { id: fromId },
      chat: { id: 555 },
    },
  };
}

function makeCallback(id, data, messageId = 901) {
  return {
    callback_query: {
      id,
      data,
      from: { id: 12345 },
      message: { message_id: messageId, chat: { id: 555 } },
    },
  };
}

function conversationMessages(db) {
  return db
    .prepare(
      `SELECT c.surface, c.external_key, m.role, m.content
       FROM ai_conversations c
       JOIN ai_messages m ON m.conversation_id = c.id
       ORDER BY m.id`,
    )
    .all();
}

test('unauthorized users are ignored before runAgent', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createTelegramFetchMock();
  let ranAgent = false;

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(1001, 'save this', 99999),
      {
        fetchImpl,
        runAgent: async () => {
          ranAgent = true;
          return { reply: 'should not run' };
        },
      },
    );

    assert.equal(result.reason, 'unauthorized');
    assert.equal(ranAgent, false);
    assert.equal(calls.length, 0);
    assert.deepEqual(conversationMessages(context.db), []);
  } finally {
    context.teardown();
  }
});

test('photo messages call runAgent with an image attachment', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createTelegramFetchMock();
  const image = Buffer.from([9, 8, 7]);
  let agentPayload;

  try {
    const result = await context.handleTelegramUpdate(
      {
        message: {
          message_id: 1002,
          caption: 'receipt from cafe',
          photo: [
            { file_id: 'small-photo', width: 100, height: 100, file_size: 100 },
            { file_id: 'large-photo', width: 1200, height: 900, file_size: 9000 },
          ],
          from: { id: 12345 },
          chat: { id: 555 },
        },
      },
      {
        fetchImpl,
        getTelegramFile: async (fileId) => {
          assert.equal(fileId, 'large-photo');
          return { file_path: 'photos/large.jpg' };
        },
        downloadTelegramFile: async (file) => {
          assert.equal(file.file_path, 'photos/large.jpg');
          return image;
        },
        runAgent: async (payload) => {
          agentPayload = payload;
          return { reply: 'Got the receipt.', calls: [] };
        },
      },
    );

    assert.equal(result.reason, 'conversational');
    assert.equal(agentPayload.input.text, 'receipt from cafe');
    assert.equal(agentPayload.input.attachments.length, 1);
    assert.equal(agentPayload.input.attachments[0].type, 'image');
    assert.equal(agentPayload.input.attachments[0].mime, 'image/jpeg');
    assert.deepEqual(agentPayload.input.attachments[0].data, image);
    assert.equal(JSON.parse(calls[0].options.body).text, 'Got the receipt.');
    assert.deepEqual(conversationMessages(context.db).map((m) => [m.role, m.content]), [
      ['user', 'receipt from cafe'],
      ['assistant', 'Got the receipt.'],
    ]);
  } finally {
    context.teardown();
  }
});

test('voice messages insert the transcript into runAgent input', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createTelegramFetchMock();
  const audio = Buffer.from([1, 3, 5]);
  let agentPayload;

  try {
    const result = await context.handleTelegramUpdate(
      {
        message: {
          message_id: 1003,
          voice: { file_id: 'voice-file', mime_type: 'audio/ogg' },
          from: { id: 12345 },
          chat: { id: 555 },
        },
      },
      {
        fetchImpl,
        getTelegramFile: async (fileId) => {
          assert.equal(fileId, 'voice-file');
          return { file_path: 'voice/message.ogg' };
        },
        downloadTelegramFile: async (file) => {
          assert.equal(file.file_path, 'voice/message.ogg');
          return audio;
        },
        transcribe: async (buffer, options) => {
          assert.deepEqual(buffer, audio);
          assert.equal(options.mime, 'audio/ogg');
          return 'log lunch at noon';
        },
        runAgent: async (payload) => {
          agentPayload = payload;
          return { reply: 'Lunch noted.', calls: [] };
        },
      },
    );

    assert.equal(result.reason, 'conversational');
    assert.equal(agentPayload.input.text, 'log lunch at noon');
    assert.deepEqual(agentPayload.input.attachments, []);
    assert.equal(JSON.parse(calls[0].options.body).text, 'Lunch noted.');
    assert.deepEqual(conversationMessages(context.db).map((m) => [m.role, m.content]), [
      ['user', 'log lunch at noon'],
      ['assistant', 'Lunch noted.'],
    ]);
  } finally {
    context.teardown();
  }
});

test('oversized voice messages reply before getFile, download, transcription, or runAgent', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createTelegramFetchMock();
  const blockedCalls = [];

  try {
    const result = await context.handleTelegramUpdate(
      {
        message: {
          message_id: 1004,
          voice: {
            file_id: 'voice-file',
            mime_type: 'audio/ogg',
            duration: 10,
            file_size: 2 * 1024 * 1024 + 1,
          },
          from: { id: 12345 },
          chat: { id: 555 },
        },
      },
      {
        fetchImpl,
        getTelegramFile: async () => blockedCalls.push('get'),
        downloadTelegramFile: async () => blockedCalls.push('download'),
        transcribe: async () => blockedCalls.push('transcribe'),
        runAgent: async () => blockedCalls.push('runAgent'),
      },
    );

    assert.equal(result.reason, 'telegram_media_too_large');
    assert.deepEqual(blockedCalls, []);
    assert.equal(JSON.parse(calls[0].options.body).text.includes('too large'), true);
    assert.deepEqual(conversationMessages(context.db), []);
  } finally {
    context.teardown();
  }
});

test('unsupported media replies before normalization downloads or runAgent', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createTelegramFetchMock();
  const blockedCalls = [];

  try {
    const result = await context.handleTelegramUpdate(
      {
        message: {
          message_id: 1005,
          document: {
            file_id: 'document-file',
            mime_type: 'application/pdf',
            file_size: 1000,
          },
          from: { id: 12345 },
          chat: { id: 555 },
        },
      },
      {
        fetchImpl,
        getTelegramFile: async () => blockedCalls.push('get'),
        downloadTelegramFile: async () => blockedCalls.push('download'),
        transcribe: async () => blockedCalls.push('transcribe'),
        runAgent: async () => blockedCalls.push('runAgent'),
      },
    );

    assert.equal(result.reason, 'telegram_media_unsupported_type');
    assert.deepEqual(blockedCalls, []);
    assert.equal(JSON.parse(calls[0].options.body).text.includes('not supported'), true);
    assert.deepEqual(conversationMessages(context.db), []);
  } finally {
    context.teardown();
  }
});

test('text messages call runAgent and persist the reply', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createTelegramFetchMock();
  let agentPayload;

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(2001, 'hello'),
      {
        fetchImpl,
        runAgent: async (payload) => {
          agentPayload = payload;
          return { reply: 'Hello from runAgent.', calls: [] };
        },
      },
    );

    assert.equal(result.reason, 'conversational');
    assert.equal(agentPayload.surface, 'telegram');
    assert.equal(agentPayload.input.text, 'hello');
    assert.equal(agentPayload.options.providerChatId, 555);
    assert.equal(agentPayload.options.providerMessageId, 2001);
    assert.equal(JSON.parse(calls[0].options.body).text, 'Hello from runAgent.');
    assert.deepEqual(conversationMessages(context.db).map((m) => [m.role, m.content]), [
      ['user', 'hello'],
      ['assistant', 'Hello from runAgent.'],
    ]);
  } finally {
    context.teardown();
  }
});

test('agent ingestion result sends a confirmation preview', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createTelegramFetchMock(902);
  const action = { kind: 'task', content: 'Buy milk', type: 'general' };

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(2002, 'add task buy milk'),
      {
        fetchImpl,
        runAgent: async (payload) => {
          const { createIngestion } = context.requireBackend('../lib/integrations/message-ingestions');
          const ingestion = createIngestion({
            provider: 'telegram',
            providerUserId: payload.options.providerUserId,
            providerChatId: payload.options.providerChatId,
            providerMessageId: payload.options.providerMessageId,
            rawText: payload.input.text,
            draftActions: [action],
          });
          return {
            reply: 'Preview ready.',
            ingestionId: ingestion.id,
            draftActions: [action],
            calls: [{ tool_calls: ['create_task'] }],
          };
        },
      },
    );

    assert.equal(result.status, 'pending');
    const sendBody = JSON.parse(calls.find((call) => call.url.includes('/sendMessage')).options.body);
    assert.equal(sendBody.text.includes('Task: Buy milk'), true);
    const { buildCallbackData } = context.requireBackend('../lib/integrations/telegram-callbacks');
    assert.equal(
      sendBody.reply_markup.inline_keyboard[0][0].callback_data,
      buildCallbackData('confirm', result.ingestionId, 'telegram-secret'),
    );
    assert.equal(
      context.db.prepare('SELECT preview_message_id FROM message_ingestions WHERE id = ?').get(result.ingestionId).preview_message_id,
      '902',
    );
  } finally {
    context.teardown();
  }
});

test('confirm callback applies a pending ingestion', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createTelegramFetchMock();

  try {
    const { createIngestion } = context.requireBackend('../lib/integrations/message-ingestions');
    const ingestion = createIngestion({
      provider: 'telegram',
      providerUserId: '12345',
      providerChatId: '555',
      providerMessageId: '3001',
      rawText: 'add task',
      draftActions: [{ kind: 'task', content: 'Write plan', type: 'general' }],
    });

    const result = await context.handleTelegramUpdate(
      makeCallback(
        'callback-confirm',
        context.requireBackend('../lib/integrations/telegram-callbacks').buildCallbackData('confirm', ingestion.id, 'telegram-secret'),
      ),
      { fetchImpl },
    );

    assert.equal(result, 'applied');
    assert.equal(context.db.prepare("SELECT COUNT(*) AS count FROM tasks WHERE content = 'Write plan'").get().count, 1);
    assert.equal(calls.some((call) => call.url.includes('/answerCallbackQuery')), true);
    assert.equal(calls.some((call) => call.url.includes('/editMessageText')), true);
  } finally {
    context.teardown();
  }
});

test('runAgent failures create a failed ingestion and send an error reply', async () => {
  const context = loadTelegramTestContext();
  const { calls, fetchImpl } = createTelegramFetchMock();

  try {
    const result = await context.handleTelegramUpdate(
      makeMessage(2003, 'save this if you can'),
      {
        fetchImpl,
        runAgent: async () => {
          throw new Error('AI unavailable');
        },
      },
    );

    assert.equal(result.reason, 'fireworks_error');
    assert.equal(
      context.db.prepare('SELECT status FROM message_ingestions WHERE provider_message_id = ?').get('2003').status,
      'failed',
    );
    assert.equal(JSON.parse(calls[0].options.body).text.includes('AI parser failed'), true);
  } finally {
    context.teardown();
  }
});
