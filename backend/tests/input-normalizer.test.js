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
      voice: {
        file_id: 'voice-file-id',
        mime_type: 'audio/ogg',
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
    },
  );

  assert.deepEqual(result, {
    text: 'buy milk tomorrow',
    attachments: [],
  });
  assert.deepEqual(calls, [
    ['get', 'voice-file-id'],
    ['download', 'voice/file.ogg'],
    ['transcribe', audio, 'audio/ogg'],
  ]);
});

test('normalizeTelegramInput downloads the largest photo and returns an image attachment', async () => {
  const image = Buffer.from([1, 2, 3]);
  const result = await normalizeTelegramInput(
    {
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
