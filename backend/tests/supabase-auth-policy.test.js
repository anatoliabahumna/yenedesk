const { afterEach, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createTestApp } = require('./helpers/test-app');
const { validateSupabaseAuthLaunchPolicy } = require('../lib/supabase-auth-policy');

const cleanups = [];
const jwtSecret = 'test-secret-with-at-least-thirty-two-bytes';
const supabaseUrl = 'https://project-ref.supabase.co';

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

async function makeToken(claims = {}) {
  const { SignJWT } = await import('jose');
  return new SignJWT({
    sub: '11111111-1111-4111-8111-111111111111',
    role: 'authenticated',
    email: 'user@example.com',
    ...claims,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(`${supabaseUrl}/auth/v1`)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(jwtSecret));
}

function supabaseEnv(extra = {}) {
  return {
    AUTH_PROVIDER: 'supabase',
    SUPABASE_URL: supabaseUrl,
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    SUPABASE_AUTH_VERIFY_MODE: 'jwt-secret',
    SUPABASE_JWT_SECRET: jwtSecret,
    SUPABASE_REQUIRE_CONFIRMED_EMAIL: '1',
    ...extra,
  };
}

describe('Supabase Auth launch policy', () => {
  it('rejects unconfirmed users before protected routes run', async () => {
    const token = await makeToken();
    const previousFetch = global.fetch;
    global.fetch = async () => new Response(JSON.stringify({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'user@example.com',
      email_confirmed_at: null,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
    cleanups.push(() => {
      global.fetch = previousFetch;
    });

    const { request } = setupTestApp({ env: supabaseEnv() });
    const response = await request.get('/api/notes', {
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(response.status, 403);
    assert.deepEqual(response.body, { error: 'Email confirmation required.' });
  });

  it('allows confirmed Supabase users through protected routes', async () => {
    const token = await makeToken();
    const previousFetch = global.fetch;
    global.fetch = async () => new Response(JSON.stringify({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'user@example.com',
      email_confirmed_at: '2026-05-27T00:00:00Z',
    }), { status: 200, headers: { 'content-type': 'application/json' } });
    cleanups.push(() => {
      global.fetch = previousFetch;
    });

    const { request } = setupTestApp({ env: supabaseEnv() });
    const response = await request.get('/api/notes', {
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(response.status, 200);
  });

  it('validates reviewed Supabase Auth dashboard settings required for beta', () => {
    const today = new Date().toISOString().slice(0, 10);
    const policy = validateSupabaseAuthLaunchPolicy({
      NODE_ENV: 'production',
      AUTH_PROVIDER: 'supabase',
      FRONTEND_URL: 'https://app.yenedesk.com',
      SUPABASE_REQUIRE_CONFIRMED_EMAIL: '1',
      SUPABASE_AUTH_EMAIL_CONFIRMATION_REQUIRED: '1',
      SUPABASE_AUTH_CAPTCHA_ENABLED: '1',
      TURNSTILE_SITE_KEY: '0x4AAAA-valid-site-key',
      TURNSTILE_SECRET_KEY: '0x4AAAA-valid-secret-key',
      SUPABASE_AUTH_PASSWORD_MIN_LENGTH: '12',
      SUPABASE_AUTH_PASSWORD_REQUIRED_CHARACTERS: 'lowercase,uppercase,digits,symbols',
      SUPABASE_AUTH_LEAKED_PASSWORD_PROTECTION_ENABLED: '1',
      SUPABASE_AUTH_RESET_RATE_LIMIT_SECONDS: '60',
      SUPABASE_AUTH_REDIRECT_ALLOWLIST: 'https://app.yenedesk.com/login,https://app.yenedesk.com',
      SUPABASE_AUTH_JWT_EXPIRY_SECONDS: '3600',
      SUPABASE_AUTH_SETTINGS_REVIEWED_AT: today,
    });

    assert.equal(policy.ok, true);
  });

  it('fails closed when Supabase Auth beta settings are missing or broad', () => {
    const policy = validateSupabaseAuthLaunchPolicy({
      NODE_ENV: 'production',
      AUTH_PROVIDER: 'supabase',
      FRONTEND_URL: 'https://app.yenedesk.com',
      SUPABASE_REQUIRE_CONFIRMED_EMAIL: '0',
      SUPABASE_AUTH_REDIRECT_ALLOWLIST: 'http://localhost:5173/*',
      SUPABASE_AUTH_JWT_EXPIRY_SECONDS: '7200',
    });

    assert.equal(policy.ok, false);
    assert.match(policy.failures.join('\n'), /SUPABASE_REQUIRE_CONFIRMED_EMAIL/);
    assert.match(policy.failures.join('\n'), /SUPABASE_AUTH_CAPTCHA_ENABLED/);
    assert.match(policy.failures.join('\n'), /wildcards/);
    assert.match(policy.failures.join('\n'), /local hosts/);
    assert.match(policy.failures.join('\n'), /between 300 and 3600/);
  });
});
