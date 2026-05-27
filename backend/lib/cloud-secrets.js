const crypto = require('node:crypto');
const { one, query } = require('./postgres');

const SECRET_NAMESPACES = new Set(['ai', 'telegram']);
const AI_PROVIDERS = {
  openai: {
    adapter: 'openai-compatible',
    baseURL: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  anthropic: {
    adapter: 'anthropic',
    baseURL: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-5',
  },
  gemini: {
    adapter: 'gemini',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
  },
};

function encryptionKey() {
  const configured = String(process.env.USER_SECRETS_ENCRYPTION_KEY || '').trim();
  if (!configured && process.env.NODE_ENV === 'production') {
    throw new Error('USER_SECRETS_ENCRYPTION_KEY is required in production.');
  }

  const material = configured || 'development-only-user-secret-key';
  if (/^[A-Za-z0-9+/=]{43,88}$/.test(material)) {
    try {
      const decoded = Buffer.from(material, 'base64');
      if (decoded.length === 32) return decoded;
    } catch {
      // Fall through to hashing.
    }
  }
  return crypto.createHash('sha256').update(material).digest();
}

function encryptJson(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return {
    v: 1,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

function decryptJson(payload) {
  if (!payload?.iv || !payload?.tag || !payload?.ciphertext) return null;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(payload.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString('utf8'));
}

function assertNamespace(namespace) {
  if (!SECRET_NAMESPACES.has(namespace)) {
    throw new Error(`Unsupported user secret namespace: ${namespace}`);
  }
}

function sanitizeAISecret(input = {}) {
  const provider = String(input.provider || '').trim().toLowerCase();
  const defaults = AI_PROVIDERS[provider];
  if (!defaults) {
    throw new Error('Unsupported AI provider.');
  }
  return {
    provider,
    adapter: defaults.adapter,
    baseURL: String(input.baseURL || defaults.baseURL).trim().replace(/\/+$/, ''),
    model: String(input.model || defaults.model).trim(),
    apiKey: String(input.apiKey || '').trim(),
  };
}

function publicAIStatus(secret) {
  if (!secret) {
    return {
      configured: false,
      provider: null,
      adapter: null,
      model: null,
      baseURL: null,
      apiKeyConfigured: false,
    };
  }
  return {
    configured: Boolean(secret.apiKey && secret.model),
    provider: secret.provider,
    adapter: secret.adapter,
    model: secret.model || null,
    baseURL: secret.baseURL || null,
    apiKeyConfigured: Boolean(secret.apiKey),
  };
}

function sanitizeTelegramSecret(input = {}) {
  return {
    botToken: String(input.botToken || '').trim(),
    botUsername: String(input.botUsername || '').trim().replace(/^@+/, '') || null,
  };
}

function publicTelegramStatus(secret) {
  return {
    configured: Boolean(secret?.botToken),
    botTokenSet: Boolean(secret?.botToken),
    botUsername: secret?.botUsername || null,
  };
}

async function getSecret(ownerId, namespace, client = { query }) {
  assertNamespace(namespace);
  const result = await client.query(
    'select ciphertext from public.user_secrets where owner_id = $1 and namespace = $2',
    [ownerId, namespace],
  );
  return decryptJson(result.rows[0]?.ciphertext || null);
}

async function saveSecret(ownerId, namespace, value, client = { query }) {
  assertNamespace(namespace);
  await client.query(
    `insert into public.user_secrets (owner_id, namespace, ciphertext, updated_at)
     values ($1, $2, $3::jsonb, now())
     on conflict (owner_id, namespace) do update set
       ciphertext = excluded.ciphertext,
       updated_at = excluded.updated_at`,
    [ownerId, namespace, JSON.stringify(encryptJson(value))],
  );
}

async function deleteSecret(ownerId, namespace, client = { query }) {
  assertNamespace(namespace);
  await client.query(
    'delete from public.user_secrets where owner_id = $1 and namespace = $2',
    [ownerId, namespace],
  );
}

async function getAIConfig(ownerId) {
  const secret = await getSecret(ownerId, 'ai');
  if (!secret?.apiKey || !secret?.model) return null;
  return {
    provider: secret.provider,
    adapter: secret.adapter,
    baseURL: secret.baseURL,
    model: secret.model,
    apiKey: secret.apiKey,
  };
}

async function getAIStatus(ownerId) {
  return publicAIStatus(await getSecret(ownerId, 'ai'));
}

async function saveAISecret(ownerId, input) {
  const secret = sanitizeAISecret(input);
  if (!secret.apiKey) throw new Error('AI API key is required.');
  await saveSecret(ownerId, 'ai', secret);
  return publicAIStatus(secret);
}

async function getTelegramSecret(ownerId) {
  return getSecret(ownerId, 'telegram');
}

async function getTelegramStatus(ownerId) {
  return publicTelegramStatus(await getSecret(ownerId, 'telegram'));
}

async function saveTelegramSecret(ownerId, input) {
  const secret = sanitizeTelegramSecret(input);
  if (!secret.botToken) throw new Error('Telegram bot token is required.');
  await saveSecret(ownerId, 'telegram', secret);
  return publicTelegramStatus(secret);
}

async function getTelegramSecretByChatId(chatId) {
  const row = await one(
    `select owner_id, ciphertext
     from private.get_telegram_secret_by_chat_id($1)`,
    [String(chatId)],
  );
  if (!row) return null;
  const secret = decryptJson(row.ciphertext);
  if (!secret?.botToken) return null;
  return { ownerId: row.owner_id, ...secret };
}

module.exports = {
  AI_PROVIDERS,
  deleteSecret,
  encryptJson,
  getAIConfig,
  getAIStatus,
  getSecret,
  getTelegramSecret,
  getTelegramSecretByChatId,
  getTelegramStatus,
  publicAIStatus,
  publicTelegramStatus,
  saveAISecret,
  saveSecret,
  saveTelegramSecret,
  sanitizeAISecret,
  sanitizeTelegramSecret,
};
