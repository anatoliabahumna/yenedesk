const crypto = require('node:crypto');

const DEFAULT_ACTIVE_KEY_ID = 'primary';
const KEY_ID_PATTERN = /^[A-Za-z0-9._:-]{1,80}$/;

function getActiveKeyId(env = process.env) {
  const keyId = String(env.USER_SECRETS_ENCRYPTION_KEY_ID || DEFAULT_ACTIVE_KEY_ID).trim();
  if (!KEY_ID_PATTERN.test(keyId)) {
    throw new Error('USER_SECRETS_ENCRYPTION_KEY_ID must be 1-80 characters using letters, numbers, dot, underscore, colon, or dash.');
  }
  return keyId;
}

function normalizeKeyMaterial(material) {
  const text = String(material || '').trim();
  if (/^[a-f0-9]{64}$/i.test(text)) {
    return Buffer.from(text, 'hex');
  }
  try {
    const decoded = Buffer.from(text, 'base64');
    if (decoded.length === 32) return decoded;
  } catch {
    // Fall through to hashing below.
  }
  return crypto.createHash('sha256').update(text).digest();
}

function parseKeyPairs(raw) {
  const text = String(raw || '').trim();
  if (!text) return [];

  if (text.startsWith('{')) {
    const parsed = JSON.parse(text);
    return Object.entries(parsed);
  }

  return text
    .split(/[,\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const separator = entry.indexOf('=');
      if (separator === -1) {
        throw new Error('USER_SECRETS_ENCRYPTION_KEYS entries must use key_id=key_material.');
      }
      return [entry.slice(0, separator).trim(), entry.slice(separator + 1).trim()];
    });
}

function assertKeyMaterial(id, material) {
  if (!KEY_ID_PATTERN.test(id)) {
    throw new Error('User secret encryption key ids must be 1-80 characters using letters, numbers, dot, underscore, colon, or dash.');
  }
  if (!String(material || '').trim()) {
    throw new Error(`User secret encryption key material is missing for key_id ${id}.`);
  }
}

function getUserSecretKeyring({
  env = process.env,
  fallbackMaterial = 'development-only-user-secret-key',
} = {}) {
  const configuredActiveMaterial = String(env.USER_SECRETS_ENCRYPTION_KEY || '').trim();
  if (!configuredActiveMaterial && env.NODE_ENV === 'production') {
    const error = new Error('USER_SECRETS_ENCRYPTION_KEY is required in production.');
    error.status = 503;
    error.expose = true;
    throw error;
  }

  const activeKeyId = getActiveKeyId(env);
  const entries = [];
  const activeMaterial = configuredActiveMaterial || fallbackMaterial;
  entries.push([activeKeyId, activeMaterial]);

  for (const [id, material] of [
    ...parseKeyPairs(env.USER_SECRETS_ENCRYPTION_KEYS),
    ...parseKeyPairs(env.USER_SECRETS_DECRYPTION_KEYS),
  ]) {
    entries.push([id, material]);
  }

  const keys = new Map();
  for (const [id, material] of entries) {
    assertKeyMaterial(id, material);
    keys.set(id, normalizeKeyMaterial(material));
  }

  return {
    activeKeyId,
    keys,
  };
}

function keyIdsForPayload(payload, keyring) {
  const keyId = payload?.key_id || payload?.keyId || '';
  if (keyId) {
    if (!keyring.keys.has(keyId)) {
      throw new Error(`User secret encryption key is not configured for key_id ${keyId}.`);
    }
    return [keyId];
  }
  return [
    keyring.activeKeyId,
    ...[...keyring.keys.keys()].filter((candidate) => candidate !== keyring.activeKeyId),
  ];
}

function encryptJson(value, options = {}) {
  const keyring = getUserSecretKeyring(options);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyring.keys.get(keyring.activeKeyId), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
  ]);

  return {
    v: 1,
    alg: 'aes-256-gcm',
    key_id: keyring.activeKeyId,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

function decryptJson(payload, options = {}) {
  if (!payload) return null;
  const parsed = typeof payload === 'string' ? JSON.parse(payload) : payload;
  const encrypted = parsed.ciphertext || parsed.data;
  if (!parsed.iv || !parsed.tag || !encrypted) return null;

  const keyring = getUserSecretKeyring(options);
  let lastError;
  for (const keyId of keyIdsForPayload(parsed, keyring)) {
    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        keyring.keys.get(keyId),
        Buffer.from(parsed.iv, 'base64'),
      );
      decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
      const plaintext = Buffer.concat([
        decipher.update(Buffer.from(encrypted, 'base64')),
        decipher.final(),
      ]);
      return JSON.parse(plaintext.toString('utf8'));
    } catch (error) {
      lastError = error;
    }
  }

  const error = new Error('Unable to decrypt user secret with configured keyring.');
  error.cause = lastError;
  throw error;
}

function validateUserSecretKeyConfig(env = process.env) {
  try {
    const keyring = getUserSecretKeyring({ env });
    return {
      ok: true,
      activeKeyId: keyring.activeKeyId,
      keyCount: keyring.keys.size,
    };
  } catch (error) {
    return {
      ok: false,
      error: error?.message || 'User secret encryption keys are not configured.',
    };
  }
}

module.exports = {
  DEFAULT_ACTIVE_KEY_ID,
  decryptJson,
  encryptJson,
  getActiveKeyId,
  getUserSecretKeyring,
  validateUserSecretKeyConfig,
};
