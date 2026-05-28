const { afterEach, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createTestApp } = require('./helpers/test-app');
const { buildContentSecurityPolicy } = require('../lib/security-headers');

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

describe('security headers and cache controls', () => {
  it('sets production CSP and HSTS with app, API, Supabase, Turnstile, and font sources', async () => {
    const { request } = setupTestApp({
      env: {
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://app.example.com',
        PUBLIC_API_BASE_URL: 'https://api.example.com',
        SUPABASE_URL: 'https://project-ref.supabase.co',
      },
    });

    const response = await request.get('/env.js');
    const csp = response.headers['content-security-policy'];

    assert.equal(response.status, 200);
    assert.equal(response.headers['strict-transport-security'], 'max-age=31536000; includeSubDomains');
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self' https:\/\/challenges\.cloudflare\.com/);
    assert.match(csp, /connect-src .*https:\/\/app\.example\.com/);
    assert.match(csp, /connect-src .*https:\/\/api\.example\.com/);
    assert.match(csp, /connect-src .*https:\/\/project-ref\.supabase\.co/);
    assert.match(csp, /connect-src .*wss:\/\/project-ref\.supabase\.co/);
    assert.match(csp, /connect-src .*https:\/\/\*\.supabase\.co/);
    assert.match(csp, /connect-src .*wss:\/\/\*\.supabase\.co/);
    assert.match(csp, /frame-src https:\/\/challenges\.cloudflare\.com/);
    assert.match(csp, /font-src 'self' data: https:\/\/fonts\.gstatic\.com/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
  });

  it('adds no-store to API and runtime config responses', async () => {
    const { request } = setupTestApp();

    const envResponse = await request.get('/env.js');
    const apiResponse = await request.get('/api/notes');

    assert.equal(envResponse.headers['cache-control'], 'no-store');
    assert.equal(apiResponse.status, 200);
    assert.equal(apiResponse.headers['cache-control'], 'no-store');
  });

  it('builds a deterministic CSP without duplicate sources', () => {
    const csp = buildContentSecurityPolicy({
      FRONTEND_URL: 'https://app.example.com, https://app.example.com',
      PUBLIC_API_BASE_URL: 'https://api.example.com/v1',
      SUPABASE_URL: 'https://project-ref.supabase.co',
    });

    assert.equal((csp.match(/https:\/\/app\.example\.com/g) || []).length, 1);
    assert.match(csp, /connect-src 'self' https:\/\/app\.example\.com https:\/\/api\.example\.com/);
  });
});
