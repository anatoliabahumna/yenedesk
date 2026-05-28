const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTelegramInput } = require('../lib/integrations/input-normalizer');

test('normalizeTelegramInput passes text-only messages through', async () => {
  const result = await normalizeTelegramInput({ text: '  add task buy milk  ' });

  assert.deepEqual(result, {
    text: 'add task buy milk',
    attachments: [],
  });
});

test('normalizeTelegramInput downloads voice messages and returns transcript text', async () => {
  const calls = [];
  const audio = Buffer.from('voice-bytes');
  const result = await normalizeTelegramInput(
    {
      from: { id: 12345 },
      chat: { id: 555 },
      voice: {
        file_id: 'voice-file-id',
        mime_type: 'audio/ogg',
        duration: 8,
      },
    },
    {
      getTelegramFile: async (fileId) => {
        calls.push(['get', fileId]);
        return { file_path: 'voice/file.ogg' };
      },
      downloadTelegramFile: async (file) => {
        calls.push(['download', file.file_path]);
        return audio;
      },
      transcribe: async (buffer, options) => {
        calls.push(['transcribe', buffer, options.mime]);
        return 'buy milk tomorrow';
      },
      auditTranscriptionEvent: (event) => calls.push(['audit', event.event]),
    },
  );

  assert.deepEqual(result, {
    text: 'buy milk tomorrow',
    attachments: [],
  });
  assert.deepEqual(calls, [
    ['audit', 'telegram_transcription_accepted'],
    ['get', 'voice-file-id'],
    ['download', 'voice/file.ogg'],
    ['transcribe', audio, 'audio/ogg'],
    ['audit', 'telegram_transcription_completed'],
  ]);
});

test('normalizeTelegramInput rejects oversized voice messages before Telegram getFile', async () => {
  const calls = [];

  await assert.rejects(
    normalizeTelegramInput(
      {
        from: { id: 12345 },
        chat: { id: 555 },
        voice: {
          file_id: 'voice-file-id',
          mime_type: 'audio/ogg',
          duration: 10,
          file_size: 2 * 1024 * 1024 + 1,
        },
      },
      {
        getTelegramFile: async () => calls.push('get'),
        downloadTelegramFile: async () => calls.push('download'),
        transcribe: async () => calls.push('transcribe'),
      },
    ),
    {
      name: 'TelegramInputRejectedError',
      code: 'telegram_media_too_large',
    },
  );

  assert.deepEqual(calls, []);
});

test('normalizeTelegramInput rejects unsupported voice MIME before Telegram getFile', async () => {
  const calls = [];

  await assert.rejects(
    normalizeTelegramInput(
      {
        from: { id: 12345 },
        chat: { id: 555 },
        voice: {
          file_id: 'voice-file-id',
          mime_type: 'audio/mpeg',
          duration: 10,
          file_size: 1000,
        },
      },
      {
        getTelegramFile: async () => calls.push('get'),
        downloadTelegramFile: async () => calls.push('download'),
        transcribe: async () => calls.push('transcribe'),
      },
    ),
    {
      name: 'TelegramInputRejectedError',
      code: 'telegram_media_unsupported_mime',
    },
  );

  assert.deepEqual(calls, []);
});

test('normalizeTelegramInput rejects oversized photos before Telegram getFile', async () => {
  const calls = [];

  await assert.rejects(
    normalizeTelegramInput(
      {
        from: { id: 12345 },
        chat: { id: 555 },
        photo: [
          { file_id: 'large-photo', width: 1280, height: 960, file_size: 5 * 1024 * 1024 + 1 },
        ],
      },
      {
        getTelegramFile: async () => calls.push('get'),
        downloadTelegramFile: async () => calls.push('download'),
      },
    ),
    {
      name: 'TelegramInputRejectedError',
      code: 'telegram_media_too_large',
    },
  );

  assert.deepEqual(calls, []);
});

test('normalizeTelegramInput enforces media and transcription quotas before download', async () => {
  const calls = [];
  const quotaStore = new Map();
  const message = {
    from: { id: 12345 },
    chat: { id: 555 },
    voice: {
      file_id: 'voice-file-id',
      mime_type: 'audio/ogg',
      duration: 8,
      file_size: 1000,
    },
  };

  await normalizeTelegramInput(message, {
    mediaQuotaStore: quotaStore,
    telegramMediaPolicy: {
      mediaPerChatQuota: 10,
      mediaPerUserQuota: 10,
      transcriptionSecondsQuota: 8,
    },
    getTelegramFile: async () => ({ file_path: 'voice/file.ogg' }),
    downloadTelegramFile: async () => Buffer.from('voice-bytes'),
    transcribe: async () => 'first transcript',
    auditTranscriptionEvent: () => {},
  });

  await assert.rejects(
    normalizeTelegramInput(message, {
      mediaQuotaStore: quotaStore,
      telegramMediaPolicy: {
        mediaPerChatQuota: 10,
        mediaPerUserQuota: 10,
        transcriptionSecondsQuota: 8,
      },
      getTelegramFile: async () => calls.push('get'),
      downloadTelegramFile: async () => calls.push('download'),
      transcribe: async () => calls.push('transcribe'),
    }),
    {
      name: 'TelegramInputRejectedError',
      code: 'telegram_transcription_quota',
    },
  );

  assert.deepEqual(calls, []);
});

test('normalizeTelegramInput downloads the largest photo and returns an image attachment', async () => {
  const image = Buffer.from([1, 2, 3]);
  const result = await normalizeTelegramInput(
    {
      from: { id: 12345 },
      chat: { id: 555 },
      caption: ' receipt from lunch ',
      photo: [
        { file_id: 'small-photo', width: 320, height: 240, file_size: 1000 },
        { file_id: 'large-photo', width: 1280, height: 960, file_size: 8000 },
      ],
    },
    {
      getTelegramFile: async (fileId) => ({ file_path: `${fileId}.jpg` }),
      downloadTelegramFile: async (file) => {
        assert.equal(file.file_path, 'large-photo.jpg');
        return image;
      },
    },
  );

  assert.equal(result.text, 'receipt from lunch');
  assert.equal(result.attachments.length, 1);
  assert.equal(result.attachments[0].type, 'image');
  assert.equal(result.attachments[0].mime, 'image/jpeg');
  assert.deepEqual(result.attachments[0].data, image);
});
