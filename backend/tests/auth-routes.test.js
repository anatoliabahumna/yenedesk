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
    const { request } = setupTestApp({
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
});
