const { fetchWithTimeout } = require('../http-client');
const {
  downloadTelegramFile,
  getTelegramFile,
} = require('./telegram-api');
const { logger } = require('../logger');

const DEFAULT_VOICE_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_VOICE_MAX_DURATION_SECONDS = 120;
const DEFAULT_MEDIA_QUOTA_WINDOW_MS = 60 * 60 * 1000;
const DEFAULT_MEDIA_PER_CHAT_QUOTA = 20;
const DEFAULT_MEDIA_PER_USER_QUOTA = 40;
const DEFAULT_TRANSCRIPTION_SECONDS_QUOTA = 600;
const ALLOWED_VOICE_MIME_TYPES = new Set(['audio/ogg', 'audio/opus', 'application/ogg']);
const quotaStore = new Map();

class TelegramInputRejectedError extends Error {
  constructor(message, { code = 'telegram_media_rejected', status = 400 } = {}) {
    super(message);
    this.name = 'TelegramInputRejectedError';
    this.code = code;
    this.status = status;
    this.expose = true;
    this.telegramInputRejected = true;
  }
}

function trimText(value) {
  return String(value || '').trim();
}

function numericEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function getTelegramMediaPolicy() {
  return {
    voiceMaxBytes: numericEnv('TELEGRAM_VOICE_MAX_BYTES', DEFAULT_VOICE_MAX_BYTES),
    photoMaxBytes: numericEnv('TELEGRAM_PHOTO_MAX_BYTES', DEFAULT_PHOTO_MAX_BYTES),
    voiceMaxDurationSeconds: numericEnv(
      'TELEGRAM_VOICE_MAX_DURATION_SECONDS',
      DEFAULT_VOICE_MAX_DURATION_SECONDS,
    ),
    quotaWindowMs: numericEnv('TELEGRAM_MEDIA_QUOTA_WINDOW_MS', DEFAULT_MEDIA_QUOTA_WINDOW_MS),
    mediaPerChatQuota: numericEnv('TELEGRAM_MEDIA_PER_CHAT_QUOTA', DEFAULT_MEDIA_PER_CHAT_QUOTA),
    mediaPerUserQuota: numericEnv('TELEGRAM_MEDIA_PER_USER_QUOTA', DEFAULT_MEDIA_PER_USER_QUOTA),
    transcriptionSecondsQuota: numericEnv(
      'TELEGRAM_OPERATOR_TRANSCRIPTION_SECONDS_QUOTA',
      DEFAULT_TRANSCRIPTION_SECONDS_QUOTA,
    ),
  };
}

function formatMegabytes(bytes) {
  return `${Math.floor(bytes / 1024 / 1024)} MB`;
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

function rejectTelegramInput(message, code) {
  throw new TelegramInputRejectedError(message, { code });
}

function validateKnownFileSize(fileSize, maxBytes, label) {
  const knownSize = Number(fileSize);
  if (Number.isFinite(knownSize) && knownSize > maxBytes) {
    rejectTelegramInput(
      `${label} is too large. Send a file up to ${formatMegabytes(maxBytes)}.`,
      'telegram_media_too_large',
    );
  }
}

function validateVoiceMetadata(voice, policy) {
  const mime = trimText(voice?.mime_type || 'audio/ogg').toLowerCase();
  if (!ALLOWED_VOICE_MIME_TYPES.has(mime)) {
    rejectTelegramInput(
      'That voice message format is not supported. Send a Telegram voice note in OGG/Opus format.',
      'telegram_media_unsupported_mime',
    );
  }

  const duration = Number(voice?.duration);
  if (Number.isFinite(duration) && duration > policy.voiceMaxDurationSeconds) {
    rejectTelegramInput(
      `That voice message is too long. Send a voice note up to ${policy.voiceMaxDurationSeconds} seconds.`,
      'telegram_voice_too_long',
    );
  }

  validateKnownFileSize(voice?.file_size, policy.voiceMaxBytes, 'That voice message');
  return { mime, duration: Number.isFinite(duration) ? duration : 0 };
}

function validatePhotoMetadata(photo, policy) {
  validateKnownFileSize(photo?.file_size, policy.photoMaxBytes, 'That photo');
  return { mime: 'image/jpeg' };
}

function rejectUnsupportedTelegramMedia(message) {
  if (message?.document || message?.audio || message?.video || message?.video_note || message?.animation || message?.sticker) {
    rejectTelegramInput(
      'That media type is not supported. Send text, a Telegram voice note, or a photo.',
      'telegram_media_unsupported_type',
    );
  }
}

function quotaKey(scope, identifier) {
  return `${scope}:${String(identifier || 'unknown')}`;
}

function useQuota(store, key, units, limit, nowMs, windowMs) {
  const existing = store.get(key);
  const entry = existing && existing.resetAt > nowMs
    ? existing
    : { used: 0, resetAt: nowMs + windowMs };

  if (entry.used + units > limit) {
    store.set(key, entry);
    return false;
  }

  entry.used += units;
  store.set(key, entry);
  return true;
}

function enforceMediaQuota(message, { mediaUnits = 1, transcriptionSeconds = 0 }, dependencies, policy) {
  const store = dependencies.mediaQuotaStore || quotaStore;
  const nowMs = Number(dependencies.nowMs || Date.now());
  const userId = message?.from?.id;
  const chatId = message?.chat?.id;

  if (!useQuota(store, quotaKey('telegram-chat-media', chatId), mediaUnits, policy.mediaPerChatQuota, nowMs, policy.quotaWindowMs)) {
    rejectTelegramInput('This chat has reached the Telegram media quota. Try again later.', 'telegram_media_chat_quota');
  }

  if (!useQuota(store, quotaKey('telegram-user-media', userId), mediaUnits, policy.mediaPerUserQuota, nowMs, policy.quotaWindowMs)) {
    rejectTelegramInput('You have reached the Telegram media quota. Try again later.', 'telegram_media_user_quota');
  }

  if (transcriptionSeconds > 0 && !useQuota(
    store,
    'telegram-operator-transcription-seconds',
    transcriptionSeconds,
    policy.transcriptionSecondsQuota,
    nowMs,
    policy.quotaWindowMs,
  )) {
    rejectTelegramInput(
      'Telegram voice transcription quota is exhausted. Try again later.',
      'telegram_transcription_quota',
    );
  }
}

function auditTranscriptionEvent(dependencies, event) {
  if (typeof dependencies.auditTranscriptionEvent === 'function') {
    dependencies.auditTranscriptionEvent(event);
    return;
  }
  logger.info(event, 'telegram transcription cost event');
}

function validateDownloadedBuffer(buffer, maxBytes, label) {
  if (!Buffer.isBuffer(buffer)) {
    rejectTelegramInput(`${label} could not be processed.`, 'telegram_media_invalid_buffer');
  }
  validateKnownFileSize(buffer.length, maxBytes, label);
}

async function normalizeTelegramInput(message, dependencies = {}) {
  const deps = {
    downloadTelegramFile,
    getTelegramFile,
    transcribe,
    ...dependencies,
  };
  const policy = {
    ...getTelegramMediaPolicy(),
    ...(dependencies.telegramMediaPolicy || {}),
  };

  rejectUnsupportedTelegramMedia(message);

  if (message?.voice?.file_id) {
    const voice = validateVoiceMetadata(message.voice, policy);
    enforceMediaQuota(message, { transcriptionSeconds: Math.max(1, Math.ceil(voice.duration || 1)) }, dependencies, policy);
    auditTranscriptionEvent(dependencies, {
      event: 'telegram_transcription_accepted',
      provider_chat_id: String(message?.chat?.id || ''),
      provider_user_id: String(message?.from?.id || ''),
      duration_seconds: voice.duration || null,
    });
    const file = await deps.getTelegramFile(message.voice.file_id, dependencies);
    validateKnownFileSize(file?.file_size, policy.voiceMaxBytes, 'That voice message');
    const data = await deps.downloadTelegramFile(file, { ...dependencies, maxBytes: policy.voiceMaxBytes });
    validateDownloadedBuffer(data, policy.voiceMaxBytes, 'That voice message');
    const text = await deps.transcribe(data, {
      mime: voice.mime,
      fetchImpl: dependencies.fetchImpl,
    });
    auditTranscriptionEvent(dependencies, {
      event: 'telegram_transcription_completed',
      provider_chat_id: String(message?.chat?.id || ''),
      provider_user_id: String(message?.from?.id || ''),
      duration_seconds: voice.duration || null,
      bytes: data.length,
    });
    return { text, attachments: [] };
  }

  const photo = selectLargestPhoto(message?.photo || []);
  if (photo?.file_id) {
    const photoMetadata = validatePhotoMetadata(photo, policy);
    enforceMediaQuota(message, { mediaUnits: 1 }, dependencies, policy);
    const file = await deps.getTelegramFile(photo.file_id, dependencies);
    validateKnownFileSize(file?.file_size, policy.photoMaxBytes, 'That photo');
    const data = await deps.downloadTelegramFile(file, { ...dependencies, maxBytes: policy.photoMaxBytes });
    validateDownloadedBuffer(data, policy.photoMaxBytes, 'That photo');
    return {
      text: trimText(message.caption),
      attachments: [{
        type: 'image',
        mime: photoMetadata.mime,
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
  TelegramInputRejectedError,
  getTelegramMediaPolicy,
  normalizeTelegramInput,
  selectLargestPhoto,
  transcribe,
};
