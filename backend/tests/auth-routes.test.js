const { afterEach, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createTestApp } = require('./helpers/test-app');

const cleanups = [];

afterEach(() => {
  while (cleanups.length) {
    cleanups.pop()();
  }
});

function setupTestApp(options) {
  const context = createTestApp(options);
  cleanups.push(() => context.cleanup());
  return context;
}

function getCookieHeader(response) {
  const setCookie = response.headers['set-cookie'];
  const values = Array.isArray(setCookie) ? setCookie : [setCookie];
  return String(values[0] || '').split(';')[0];
}

describe('auth routes', () => {
  it('creates a session cookie on login and authorizes subsequent requests', async () => {
    const { request, db } = setupTestApp({
      env: {
        NODE_ENV: 'production',
        ADMIN_PASSWORD: 'correct horse battery staple',
        SESSION_SECRET: 'test-session-secret',
        API_KEY: '',
      },
    });

    const beforeLogin = await request.get('/api/auth/session');
    const login = await request.post('/api/auth/login', {
      body: { password: 'correct horse battery staple' },
    });
    const cookie = getCookieHeader(login);
    const afterLogin = await request.get('/api/auth/session', {
      headers: { Cookie: cookie },
    });
    const protectedRoute = await request.get('/api/notes', {
      headers: { Cookie: cookie },
    });

    assert.equal(beforeLogin.status, 200);
    assert.equal(beforeLogin.body.authenticated, false);
    assert.equal(login.status, 200);
    assert.match(cookie, /^yenedesk_session=/);
    const credentialsRow = db.prepare("SELECT value FROM app_settings WHERE key = 'admin_credentials'").get();
    const credentials = JSON.parse(credentialsRow.value);
    assert.equal(credentials.username, 'admin');
    assert.notEqual(credentials.password_hash, 'correct horse battery staple');
    assert.equal(credentials.iterations, 210000);
    assert.equal(afterLogin.status, 200);
    assert.equal(afterLogin.body.authenticated, true);
    assert.equal(protectedRoute.status, 200);
  });

  it('rejects invalid login attempts', async () => {
    const { request } = setupTestApp({
      env: {
        NODE_ENV: 'production',
        ADMIN_PASSWORD: 'correct horse battery staple',
        SESSION_SECRET: 'test-session-secret',
        API_KEY: '',
      },
    });

    const response = await request.post('/api/auth/login', {
      body: { password: 'wrong password' },
    });

    assert.equal(response.status, 401);
    assert.deepEqual(response.body, { error: 'Invalid password' });
  });

  it('logs in against a stored hash after bootstrap env is removed', async () => {
    const { request, db } = setupTestApp({
      env: {
        NODE_ENV: 'production',
        ADMIN_PASSWORD: 'correct horse battery staple',
        SESSION_SECRET: 'test-session-secret',
        API_KEY: '',
      },
    });

    const bootstrap = await request.post('/api/auth/login', {
      body: { password: 'correct horse battery staple' },
    });
    assert.equal(bootstrap.status, 200);

    delete process.env.ADMIN_PASSWORD;
    const storedLogin = await request.post('/api/auth/login', {
      body: { password: 'correct horse battery staple' },
    });
    const wrongLogin = await request.post('/api/auth/login', {
      body: { password: 'wrong password' },
    });

    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM app_settings WHERE key = 'admin_credentials'").get().count, 1);
    assert.equal(storedLogin.status, 200);
    assert.equal(wrongLogin.status, 401);
  });

  it('changes the stored admin password for authenticated sessions', async () => {
    const { request } = setupTestApp({
      env: {
        NODE_ENV: 'production',
        ADMIN_PASSWORD: 'correct horse battery staple',
        SESSION_SECRET: 'test-session-secret',
        API_KEY: '',
      },
    });

    const login = await request.post('/api/auth/login', {
      body: { password: 'correct horse battery staple' },
    });
    const cookie = getCookieHeader(login);
    const change = await request.post('/api/auth/change-password', {
      headers: { Cookie: cookie },
      body: {
        currentPassword: 'correct horse battery staple',
        newPassword: 'new correct horse battery staple',
      },
    });
    const oldPasswordLogin = await request.post('/api/auth/login', {
      body: { password: 'correct horse battery staple' },
    });
    const newPasswordLogin = await request.post('/api/auth/login', {
      body: { password: 'new correct horse battery staple' },
    });

    assert.equal(change.status, 200);
    assert.deepEqual(change.body, { ok: true });
    assert.equal(oldPasswordLogin.status, 401);
    assert.equal(newPasswordLogin.status, 200);
  });
});
