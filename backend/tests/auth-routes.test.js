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

function getCookieHeaders(response) {
  const setCookie = response.headers['set-cookie'];
  const values = Array.isArray(setCookie) ? setCookie : [setCookie];
  return values.filter(Boolean).map((value) => String(value).split(';')[0]);
}

function getCookieValue(response, name) {
  const cookie = getCookieHeaders(response).find((value) => value.startsWith(`${name}=`));
  return cookie ? cookie.slice(name.length + 1) : '';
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
    const cookie = getCookieHeaders(login).join('; ');
    const csrf = getCookieValue(login, 'yenedesk_csrf');
    const change = await request.post('/api/auth/change-password', {
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf },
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

  it('requires a matching CSRF header for password changes', async () => {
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
    const cookie = getCookieHeaders(login).join('; ');
    const csrf = getCookieValue(login, 'yenedesk_csrf');
    const payload = {
      currentPassword: 'correct horse battery staple',
      newPassword: 'new correct horse battery staple',
    };

    const missingHeader = await request.post('/api/auth/change-password', {
      headers: { Cookie: cookie },
      body: payload,
    });
    const wrongHeader = await request.post('/api/auth/change-password', {
      headers: { Cookie: cookie, 'X-CSRF-Token': 'wrong-token' },
      body: payload,
    });
    const validHeader = await request.post('/api/auth/change-password', {
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf },
      body: payload,
    });

    assert.equal(missingHeader.status, 403);
    assert.deepEqual(missingHeader.body, { error: 'CSRF token required' });
    assert.equal(wrongHeader.status, 403);
    assert.deepEqual(wrongHeader.body, { error: 'CSRF token required' });
    assert.equal(validHeader.status, 200);
  });

  it('requires matching CSRF headers for cookie-authenticated mutations', async () => {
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
    const cookie = getCookieHeaders(login).join('; ');
    const csrf = getCookieValue(login, 'yenedesk_csrf');

    const missingHeader = await request.post('/api/tasks', {
      headers: { Cookie: cookie },
      body: { content: 'Missing CSRF task' },
    });
    const wrongHeader = await request.post('/api/tasks', {
      headers: { Cookie: cookie, 'X-CSRF-Token': 'wrong-token' },
      body: { content: 'Wrong CSRF task' },
    });
    const validHeader = await request.post('/api/tasks', {
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf },
      body: { content: 'Valid CSRF task' },
    });

    assert.match(csrf, /.+/);
    assert.equal(missingHeader.status, 403);
    assert.deepEqual(missingHeader.body, { error: 'CSRF token required' });
    assert.equal(wrongHeader.status, 403);
    assert.deepEqual(wrongHeader.body, { error: 'CSRF token required' });
    assert.equal(validHeader.status, 201);
    assert.equal(validHeader.body.content, 'Valid CSRF task');
  });

  it('skips CSRF checks for API-key authenticated mutations', async () => {
    const { request } = setupTestApp({
      env: {
        NODE_ENV: 'production',
        ADMIN_PASSWORD: 'correct horse battery staple',
        SESSION_SECRET: 'test-session-secret',
        API_KEY: 'test-api-key',
      },
    });

    const response = await request.post('/api/tasks', {
      headers: { Authorization: 'Bearer test-api-key' },
      body: { content: 'API key task' },
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.content, 'API key task');
  });
});
