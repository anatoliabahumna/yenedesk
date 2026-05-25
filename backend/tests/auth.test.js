const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');

describe('authMiddleware', () => {
  const originalEnv = {
    API_KEY: process.env.API_KEY,
    NODE_ENV: process.env.NODE_ENV,
    YENEDESK_DEV_AUTH_BYPASS: process.env.YENEDESK_DEV_AUTH_BYPASS,
    SESSION_SECRET: process.env.SESSION_SECRET,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value !== undefined) {
        process.env[key] = value;
      } else {
        delete process.env[key];
      }
    }
    // Clear module cache so auth.js re-reads API_KEY
    delete require.cache[require.resolve('../lib/auth')];
    delete require.cache[require.resolve('../lib/auth-policy')];
  });

  function makeMocks(path = '/api/notes', authHeader, method = 'GET') {
    const req = {
      path,
      method,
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

  it('allows requests only when blank-auth development bypass is explicitly enabled', () => {
    delete process.env.API_KEY;
    delete process.env.SESSION_SECRET;
    delete process.env.ADMIN_PASSWORD;
    process.env.NODE_ENV = 'development';
    process.env.YENEDESK_DEV_AUTH_BYPASS = '1';
    delete require.cache[require.resolve('../lib/auth')];
    const { authMiddleware } = require('../lib/auth');
    const { req, res, next, wasNextCalled } = makeMocks();
    authMiddleware(req, res, next);
    assert.equal(wasNextCalled(), true);
  });

  it('rejects blank-auth development requests when bypass is not enabled', () => {
    delete process.env.API_KEY;
    delete process.env.SESSION_SECRET;
    delete process.env.ADMIN_PASSWORD;
    delete process.env.YENEDESK_DEV_AUTH_BYPASS;
    process.env.NODE_ENV = 'development';
    delete require.cache[require.resolve('../lib/auth')];
    const { authMiddleware } = require('../lib/auth');
    const { req, res, next, getStatus, getBody, wasNextCalled } = makeMocks();
    authMiddleware(req, res, next);
    assert.equal(wasNextCalled(), false);
    assert.equal(getStatus(), 503);
    assert.deepEqual(getBody(), { error: 'API auth is not configured.' });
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

  it('skips auth only for POST telegram webhook path (as seen when mounted at /api)', () => {
    process.env.API_KEY = 'test-key';
    delete require.cache[require.resolve('../lib/auth')];
    const { authMiddleware } = require('../lib/auth');
    // Express strips the mount prefix, so req.path is relative to mount point
    const { req, res, next, wasNextCalled } = makeMocks('/integrations/telegram/webhook', undefined, 'POST');
    authMiddleware(req, res, next);
    assert.equal(wasNextCalled(), true);
  });

  it('does not skip auth for GET telegram webhook metadata', () => {
    process.env.API_KEY = 'test-key';
    delete require.cache[require.resolve('../lib/auth')];
    const { authMiddleware } = require('../lib/auth');
    const { req, res, next, wasNextCalled, getStatus } = makeMocks('/integrations/telegram/webhook', undefined, 'GET');
    authMiddleware(req, res, next);
    assert.equal(wasNextCalled(), false);
    assert.equal(getStatus(), 401);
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

describe('development auth bypass listen policy', () => {
  function emptyAuthDb() {
    return {
      prepare() {
        return { get: () => null };
      },
    };
  }

  it('refuses blank-auth development bypass on a non-loopback host', () => {
    const { assertSafeDevAuthListen } = require('../lib/auth-policy');

    assert.throws(
      () => assertSafeDevAuthListen({
        host: '0.0.0.0',
        db: emptyAuthDb(),
        env: {
          NODE_ENV: 'development',
          API_KEY: '',
          SESSION_SECRET: '',
          ADMIN_PASSWORD: '',
          YENEDESK_DEV_AUTH_BYPASS: '1',
        },
      }),
      /unauthenticated development API on a non-loopback host/,
    );
  });

  it('allows loopback blank-auth development bypass and protected non-loopback dev startup', () => {
    const { assertSafeDevAuthListen } = require('../lib/auth-policy');

    assert.doesNotThrow(() => assertSafeDevAuthListen({
      host: '127.0.0.1',
      db: emptyAuthDb(),
      env: {
        NODE_ENV: 'development',
        API_KEY: '',
        SESSION_SECRET: '',
        ADMIN_PASSWORD: '',
        YENEDESK_DEV_AUTH_BYPASS: '1',
      },
    }));

    assert.doesNotThrow(() => assertSafeDevAuthListen({
      host: '0.0.0.0',
      db: emptyAuthDb(),
      env: {
        NODE_ENV: 'development',
        API_KEY: '',
        SESSION_SECRET: '',
        ADMIN_PASSWORD: '',
      },
    }));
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
