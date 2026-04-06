const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

describe('authMiddleware', () => {
  const originalApiKey = process.env.API_KEY;

  afterEach(() => {
    if (originalApiKey !== undefined) {
      process.env.API_KEY = originalApiKey;
    } else {
      delete process.env.API_KEY;
    }
    // Clear module cache so auth.js re-reads API_KEY
    delete require.cache[require.resolve('../lib/auth')];
  });

  function makeMocks(path = '/api/notes', authHeader) {
    const req = {
      path,
      get: (name) => (name === 'Authorization' ? authHeader : undefined),
    };
    let statusCode;
    let jsonBody;
    let nextCalled = false;
    const res = {
      status: (code) => {
        statusCode = code;
        return res;
      },
      json: (body) => {
        jsonBody = body;
      },
    };
    const next = () => {
      nextCalled = true;
    };
    return { req, res, next, getStatus: () => statusCode, getBody: () => jsonBody, wasNextCalled: () => nextCalled };
  }

  it('allows all requests when API_KEY is not set', () => {
    delete process.env.API_KEY;
    delete require.cache[require.resolve('../lib/auth')];
    const { authMiddleware } = require('../lib/auth');
    const { req, res, next, wasNextCalled } = makeMocks();
    authMiddleware(req, res, next);
    assert.equal(wasNextCalled(), true);
  });

  it('rejects requests without Authorization header when API_KEY is set', () => {
    process.env.API_KEY = 'test-key';
    delete require.cache[require.resolve('../lib/auth')];
    const { authMiddleware } = require('../lib/auth');
    const { req, res, next, getStatus, getBody, wasNextCalled } = makeMocks();
    authMiddleware(req, res, next);
    assert.equal(wasNextCalled(), false);
    assert.equal(getStatus(), 401);
    assert.deepEqual(getBody(), { error: 'Authentication required' });
  });

  it('rejects requests with wrong API key', () => {
    process.env.API_KEY = 'test-key';
    delete require.cache[require.resolve('../lib/auth')];
    const { authMiddleware } = require('../lib/auth');
    const { req, res, next, getStatus, wasNextCalled } = makeMocks('/api/notes', 'Bearer wrong-key');
    authMiddleware(req, res, next);
    assert.equal(wasNextCalled(), false);
    assert.equal(getStatus(), 401);
  });

  it('allows requests with correct API key', () => {
    process.env.API_KEY = 'test-key';
    delete require.cache[require.resolve('../lib/auth')];
    const { authMiddleware } = require('../lib/auth');
    const { req, res, next, wasNextCalled } = makeMocks('/api/notes', 'Bearer test-key');
    authMiddleware(req, res, next);
    assert.equal(wasNextCalled(), true);
  });

  it('skips auth for telegram webhook path (as seen when mounted at /api)', () => {
    process.env.API_KEY = 'test-key';
    delete require.cache[require.resolve('../lib/auth')];
    const { authMiddleware } = require('../lib/auth');
    // Express strips the mount prefix, so req.path is relative to mount point
    const { req, res, next, wasNextCalled } = makeMocks('/integrations/telegram/webhook');
    authMiddleware(req, res, next);
    assert.equal(wasNextCalled(), true);
  });

  it('does NOT skip auth for the full /api/... path (would be a bug)', () => {
    process.env.API_KEY = 'test-key';
    delete require.cache[require.resolve('../lib/auth')];
    const { authMiddleware } = require('../lib/auth');
    // If someone accidentally uses the full path, it should NOT match
    const { req, res, next, wasNextCalled, getStatus } = makeMocks('/api/integrations/telegram/webhook');
    authMiddleware(req, res, next);
    assert.equal(wasNextCalled(), false);
    assert.equal(getStatus(), 401);
  });
});
