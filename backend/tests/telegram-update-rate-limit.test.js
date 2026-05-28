const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createTelegramUpdateRateLimiter,
  getTelegramUpdateLimitKeys,
} = require('../lib/telegram-update-rate-limit');

test('Telegram update limiter throttles bursts by chat and resets after the window', () => {
  let now = 1000;
  const limiter = createTelegramUpdateRateLimiter({
    windowMs: 60_000,
    maxPerChat: 2,
    maxPerUser: 100,
    now: () => now,
  });
  const update = {
    message: {
      chat: { id: 123 },
      from: { id: 456 },
      text: 'private message body must not matter',
    },
  };

  assert.deepEqual(limiter.check(update), { allowed: true });
  assert.deepEqual(limiter.check(update), { allowed: true });
  const denied = limiter.check(update);

  assert.equal(denied.allowed, false);
  assert.equal(denied.scope, 'chat');
  assert.equal(denied.retryAfterSeconds, 60);
  assert.match(denied.keyHash, /^[a-f0-9]{16}$/);
  assert.notEqual(denied.keyHash, '123');

  now += 60_001;
  assert.deepEqual(limiter.check(update), { allowed: true });
});

test('Telegram update limiter throttles a user across chats', () => {
  let now = 1000;
  const limiter = createTelegramUpdateRateLimiter({
    windowMs: 60_000,
    maxPerChat: 100,
    maxPerUser: 2,
    now: () => now,
  });

  assert.deepEqual(limiter.check({ message: { chat: { id: 1 }, from: { id: 9 } } }), { allowed: true });
  assert.deepEqual(limiter.check({ message: { chat: { id: 2 }, from: { id: 9 } } }), { allowed: true });
  const denied = limiter.check({ callback_query: { id: 'cb', from: { id: 9 }, message: { chat: { id: 3 } } } });

  assert.equal(denied.allowed, false);
  assert.equal(denied.scope, 'user');
  assert.equal(denied.retryAfterSeconds, 60);
});

test('Telegram update limiter extracts message and callback identities without payload text', () => {
  assert.deepEqual(
    getTelegramUpdateLimitKeys({
      message: {
        chat: { id: '-100' },
        from: { id: 42 },
        text: 'do not use me',
      },
    }),
    {
      chatKey: 'telegram-chat:-100',
      userKey: 'telegram-user:42',
    },
  );

  assert.deepEqual(
    getTelegramUpdateLimitKeys({
      callback_query: {
        id: 'abc',
        from: { id: 77 },
        data: 'signed callback payload',
        message: { chat: { id: 88 } },
      },
    }),
    {
      chatKey: 'telegram-chat:88',
      userKey: 'telegram-user:77',
    },
  );
});
