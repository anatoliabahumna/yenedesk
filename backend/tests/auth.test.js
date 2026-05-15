const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');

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

describe('admin credential storage', () => {
  const originalSessionSecret = process.env.SESSION_SECRET;

  afterEach(() => {
    if (originalSessionSecret !== undefined) {
      process.env.SESSION_SECRET = originalSessionSecret;
    } else {
      delete process.env.SESSION_SECRET;
    }
  });

  function createCredentialsDb() {
    const db = new Database(':memory:');
    db.exec(`
      CREATE TABLE app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `);
    return db;
  }

  it('stores and verifies PBKDF2 admin credentials', () => {
    process.env.SESSION_SECRET = 'test-session-secret';
    const db = createCredentialsDb();
    const { hasSessionAuthConfigured, storeAdminCredentials, verifyAdminPassword } = require('../lib/session');

    try {
      storeAdminCredentials('correct horse battery staple', db);
      const row = db.prepare("SELECT value FROM app_settings WHERE key = 'admin_credentials'").get();
      const credentials = JSON.parse(row.value);

      assert.equal(hasSessionAuthConfigured(db), true);
      assert.equal(credentials.iterations, 210000);
      assert.notEqual(credentials.password_hash, 'correct horse battery staple');
      assert.equal(verifyAdminPassword('correct horse battery staple', db), true);
      assert.equal(verifyAdminPassword('wrong password', db), false);
    } finally {
      db.close();
    }
  });
});
