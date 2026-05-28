const crypto = require('node:crypto');

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const DEFAULT_WINDOW_MS = positiveInt(process.env.TELEGRAM_WEBHOOK_IDENTITY_RATE_LIMIT_WINDOW_MS, 60 * 1000);
const DEFAULT_MAX_PER_CHAT = positiveInt(process.env.TELEGRAM_WEBHOOK_MAX_PER_CHAT_PER_MINUTE, 40);
const DEFAULT_MAX_PER_USER = positiveInt(process.env.TELEGRAM_WEBHOOK_MAX_PER_USER_PER_MINUTE, 60);

function normalizeId(value) {
  if (value === undefined || value === null) return '';
  const id = String(value).trim();
  return id && id.length <= 128 ? id : '';
}

function getTelegramUpdateLimitKeys(update = {}) {
  const message = update.message || update.edited_message || update.channel_post || update.edited_channel_post;
  const callback = update.callback_query;
  const chatId = normalizeId(
    message?.chat?.id
      ?? callback?.message?.chat?.id
      ?? callback?.chat_instance,
  );
  const userId = normalizeId(message?.from?.id ?? callback?.from?.id);

  return {
    chatKey: chatId ? `telegram-chat:${chatId}` : null,
    userKey: userId ? `telegram-user:${userId}` : null,
  };
}

function hashKey(key) {
  return crypto.createHash('sha256').update(String(key)).digest('hex').slice(0, 16);
}

function checkBucket(store, key, { limit, windowMs, now }) {
  if (!key || !limit) return null;
  const current = store.get(key);
  const entry = current && current.resetAt > now
    ? current
    : { count: 0, resetAt: now + windowMs };

  entry.count += 1;
  store.set(key, entry);

  if (entry.count <= limit) return null;
  return {
    retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    keyHash: hashKey(key),
  };
}

function pruneExpired(store, now) {
  for (const [key, entry] of store.entries()) {
    if (!entry || entry.resetAt <= now) store.delete(key);
  }
}

function createTelegramUpdateRateLimiter(options = {}) {
  const store = new Map();
  const windowMs = positiveInt(options.windowMs, DEFAULT_WINDOW_MS);
  const maxPerChat = positiveInt(options.maxPerChat, DEFAULT_MAX_PER_CHAT);
  const maxPerUser = positiveInt(options.maxPerUser, DEFAULT_MAX_PER_USER);
  const nowFn = options.now || Date.now;
  let checks = 0;

  return {
    check(update) {
      const now = nowFn();
      checks += 1;
      if (checks % 1000 === 0) pruneExpired(store, now);

      const { chatKey, userKey } = getTelegramUpdateLimitKeys(update);
      const chatLimit = checkBucket(store, chatKey, { limit: maxPerChat, windowMs, now });
      if (chatLimit) return { allowed: false, scope: 'chat', ...chatLimit };

      const userLimit = checkBucket(store, userKey, { limit: maxPerUser, windowMs, now });
      if (userLimit) return { allowed: false, scope: 'user', ...userLimit };

      return { allowed: true };
    },
    reset() {
      store.clear();
      checks = 0;
    },
  };
}

const defaultLimiter = createTelegramUpdateRateLimiter();

function checkTelegramUpdateRateLimit(update) {
  return defaultLimiter.check(update);
}

function resetTelegramUpdateRateLimitForTests() {
  defaultLimiter.reset();
}

module.exports = {
  checkTelegramUpdateRateLimit,
  createTelegramUpdateRateLimiter,
  getTelegramUpdateLimitKeys,
  resetTelegramUpdateRateLimitForTests,
};
