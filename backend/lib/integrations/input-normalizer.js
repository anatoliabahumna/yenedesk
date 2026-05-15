const { fetchWithTimeout } = require('../http-client');
const {
  downloadTelegramFile,
  getTelegramFile,
} = require('./telegram-api');

function trimText(value) {
  return String(value || '').trim();
}

function photoScore(photo) {
  return Number(photo?.file_size) || (Number(photo?.width) || 0) * (Number(photo?.height) || 0);
}

function selectLargestPhoto(photos = []) {
  return [...photos].sort((left, right) => photoScore(right) - photoScore(left))[0] || null;
}

function getAudioConfig() {
  const provider = trimText(process.env.AI_AUDIO_PROVIDER || 'openai').toLowerCase();
  const apiKey = trimText(process.env.AI_AUDIO_API_KEY || process.env.OPENAI_API_KEY || process.env.AI_API_KEY);
  const model = trimText(process.env.AI_AUDIO_MODEL || 'whisper-1');
  const baseURL = trimText(process.env.AI_AUDIO_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  return { provider, apiKey, model, baseURL };
}

async function transcribe(buffer, { mime = 'audio/ogg', fetchImpl = fetchWithTimeout } = {}) {
  const config = getAudioConfig();
  if (!['openai', 'custom'].includes(config.provider)) {
    throw new Error(`Unsupported AI_AUDIO_PROVIDER "${config.provider}"`);
  }
  if (!config.apiKey) {
    throw new Error('AI audio transcription is not configured. Set AI_AUDIO_API_KEY or OPENAI_API_KEY.');
  }

  const form = new FormData();
  form.append('model', config.model);
  form.append('file', new Blob([buffer], { type: mime }), mime === 'audio/ogg' ? 'voice.ogg' : 'audio');

  const response = await fetchImpl(`${config.baseURL}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: form,
  }, {
    timeoutMs: 20000,
  });

  if (!response.ok) {
    throw new Error('AI audio transcription failed');
  }

  const payload = await response.json();
  return trimText(payload?.text);
}

async function normalizeTelegramInput(message, dependencies = {}) {
  const deps = {
    downloadTelegramFile,
    getTelegramFile,
    transcribe,
    ...dependencies,
  };

  if (message?.voice?.file_id) {
    const file = await deps.getTelegramFile(message.voice.file_id, dependencies);
    const data = await deps.downloadTelegramFile(file, dependencies);
    const text = await deps.transcribe(data, {
      mime: message.voice.mime_type || 'audio/ogg',
      fetchImpl: dependencies.fetchImpl,
    });
    return { text, attachments: [] };
  }

  const photo = selectLargestPhoto(message?.photo || []);
  if (photo?.file_id) {
    const file = await deps.getTelegramFile(photo.file_id, dependencies);
    const data = await deps.downloadTelegramFile(file, dependencies);
    return {
      text: trimText(message.caption),
      attachments: [{
        type: 'image',
        mime: 'image/jpeg',
        data,
      }],
    };
  }

  return {
    text: trimText(message?.text),
    attachments: [],
  };
}

module.exports = {
  normalizeTelegramInput,
  selectLargestPhoto,
  transcribe,
};
