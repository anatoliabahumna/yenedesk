const { one, query } = require('./postgres');
const { assertSafeAIUrl } = require('./ai/outbound-url-policy');
const {
  decryptJson,
  encryptJson,
  getActiveKeyId,
} = require('./secret-keys');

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
  const model = String(input.model || defaults.model).trim();
  if (!model) {
    throw new Error('AI model is required.');
  }
  const baseURL = String(input.baseURL || defaults.baseURL).trim().replace(/\/+$/, '');
  return {
    provider,
    adapter: defaults.adapter,
    baseURL,
    model,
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

async function rewrapSecretsToActiveKey({ client = { query }, limit = 500 } = {}) {
  const activeKeyId = getActiveKeyId();
  const result = await client.query(
    `select owner_id, namespace, ciphertext
       from public.user_secrets
      where coalesce(ciphertext->>'key_id', '') <> $1
      order by updated_at asc
      limit $2`,
    [activeKeyId, Math.max(1, Number(limit) || 500)],
  );

  let rewrapped = 0;
  for (const row of result.rows) {
    const plaintext = decryptJson(row.ciphertext);
    const update = await client.query(
      `update public.user_secrets
          set ciphertext = $3::jsonb,
              updated_at = now()
        where owner_id = $1
          and namespace = $2
          and ciphertext = $4::jsonb`,
      [
        row.owner_id,
        row.namespace,
        JSON.stringify(encryptJson(plaintext)),
        JSON.stringify(row.ciphertext),
      ],
    );
    if (update.rowCount) rewrapped += 1;
  }

  return {
    activeKeyId,
    scanned: result.rows.length,
    rewrapped,
  };
}

async function getSecretKeyCounts(client = { query }) {
  const result = await client.query(
    `select coalesce(ciphertext->>'key_id', '__missing__') as key_id,
            count(*)::int as count
       from public.user_secrets
      group by 1
      order by 1`,
  );
  return result.rows;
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
  await assertSafeAIUrl(secret.baseURL);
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

async function getTelegramBindingOwnerByChatId(chatId, telegramUserId = null) {
  const row = await one(
    `select owner_id
     from private.get_telegram_binding_owner_by_chat_id($1, $2)`,
    [String(chatId), telegramUserId == null ? null : String(telegramUserId)],
  );
  return row?.owner_id || null;
}

module.exports = {
  AI_PROVIDERS,
  deleteSecret,
  decryptJson,
  encryptJson,
  getAIConfig,
  getAIStatus,
  getSecret,
  getSecretKeyCounts,
  getTelegramBindingOwnerByChatId,
  getTelegramSecret,
  getTelegramStatus,
  publicAIStatus,
  publicTelegramStatus,
  saveAISecret,
  saveSecret,
  saveTelegramSecret,
  rewrapSecretsToActiveKey,
  sanitizeAISecret,
  sanitizeTelegramSecret,
};
