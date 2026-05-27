const crypto = require('node:crypto');
const db = require('../database');
const { PROVIDER_DEFAULTS, getActiveAdapterId } = require('./ai/config');

const SUPPORTED_BYOK_AI_PROVIDERS = ['openai', 'anthropic', 'gemini'];
const SECRET_PREFIX = 'user_secrets';

function ownerIdFromRequest(req) {
  return req.userId || req.user?.id || 'legacy_owner';
}

function getSecretKeyMaterial() {
  const configured = String(process.env.USER_SECRETS_ENCRYPTION_KEY || '').trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') {
    const error = new Error('USER_SECRETS_ENCRYPTION_KEY is required to store user API keys.');
    error.status = 503;
    error.expose = true;
    throw error;
  }
  return 'dev-only-yenedesk-user-secrets-key';
}

function encryptionKey() {
  const material = getSecretKeyMaterial();
  if (/^[a-f0-9]{64}$/i.test(material)) {
    return Buffer.from(material, 'hex');
  }
  try {
    const decoded = Buffer.from(material, 'base64');
    if (decoded.length === 32) return decoded;
  } catch {
    // Fall back to hashing below.
  }
  return crypto.createHash('sha256').update(material).digest();
}

function settingKey(ownerId, namespace) {
  return `${SECRET_PREFIX}:${ownerId}:${namespace}`;
}

function encryptJson(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
  ]);
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: encrypted.toString('base64'),
  });
}

function decryptJson(rawValue) {
  if (!rawValue) return null;
  const parsed = JSON.parse(rawValue);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(parsed.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(parsed.data, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8'));
}

function readUserSecret(ownerId, namespace) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(settingKey(ownerId, namespace));
  return decryptJson(row?.value || '');
}

function writeUserSecret(ownerId, namespace, value) {
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = datetime('now')
  `).run(settingKey(ownerId, namespace), encryptJson(value));
}

function deleteUserSecret(ownerId, namespace) {
  db.prepare('DELETE FROM app_settings WHERE key = ?').run(settingKey(ownerId, namespace));
}

function normalizeAIProvider(provider) {
  const normalized = String(provider || '').trim().toLowerCase();
  return SUPPORTED_BYOK_AI_PROVIDERS.includes(normalized) ? normalized : '';
}

function saveUserAISecret(ownerId, payload) {
  const provider = normalizeAIProvider(payload.provider);
  if (!provider) {
    const error = new Error('AI provider must be openai, anthropic, or gemini.');
    error.status = 400;
    error.expose = true;
    throw error;
  }
  const apiKey = String(payload.apiKey || '').trim();
  if (!apiKey) {
    const error = new Error('AI API key is required.');
    error.status = 400;
    error.expose = true;
    throw error;
  }

  const defaults = PROVIDER_DEFAULTS[provider];
  const model = String(payload.model || defaults.model || '').trim();
  const baseURL = String(payload.baseURL || defaults.baseURL || '').trim().replace(/\/+$/, '');
  writeUserSecret(ownerId, 'ai', { provider, apiKey, model, baseURL });
}

function getUserAISecret(ownerId) {
  return readUserSecret(ownerId, 'ai');
}

function deleteUserAISecret(ownerId) {
  deleteUserSecret(ownerId, 'ai');
}

function getUserAIStatus(ownerId) {
  const secret = getUserAISecret(ownerId);
  if (!secret) {
    return {
      configured: false,
      provider: null,
      adapter: null,
      model: null,
      baseURL: null,
      apiKeyConfigured: false,
      source: 'missing',
    };
  }

  return {
    configured: Boolean(secret.apiKey && secret.model),
    provider: secret.provider,
    adapter: getActiveAdapterId(secret.provider),
    model: secret.model || null,
    baseURL: secret.baseURL || null,
    apiKeyConfigured: Boolean(secret.apiKey),
    source: 'user',
  };
}

function getUserAIConfig(ownerId) {
  const secret = getUserAISecret(ownerId);
  if (!secret) return null;
  return {
    provider: secret.provider,
    adapter: getActiveAdapterId(secret.provider),
    model: secret.model,
    baseURL: secret.baseURL,
    apiKey: secret.apiKey,
    apiKeyEnvName: 'user BYOK',
  };
}

function saveUserTelegramSecret(ownerId, payload) {
  const botToken = String(payload.botToken || '').trim();
  if (!botToken) {
    const error = new Error('Telegram bot token is required.');
    error.status = 400;
    error.expose = true;
    throw error;
  }
  writeUserSecret(ownerId, 'telegram', {
    botToken,
    botUsername: String(payload.botUsername || '').trim() || null,
  });
}

function getUserTelegramSecret(ownerId) {
  return readUserSecret(ownerId, 'telegram');
}

function deleteUserTelegramSecret(ownerId) {
  deleteUserSecret(ownerId, 'telegram');
}

function getUserTelegramStatus(ownerId) {
  const secret = getUserTelegramSecret(ownerId);
  return {
    configured: Boolean(secret?.botToken),
    botTokenSet: Boolean(secret?.botToken),
    botUsername: secret?.botUsername || null,
    source: secret?.botToken ? 'user' : 'missing',
  };
}

module.exports = {
  SUPPORTED_BYOK_AI_PROVIDERS,
  deleteUserAISecret,
  deleteUserTelegramSecret,
  getUserAIConfig,
  getUserAISecret,
  getUserAIStatus,
  getUserTelegramSecret,
  getUserTelegramStatus,
  ownerIdFromRequest,
  saveUserAISecret,
  saveUserTelegramSecret,
};
