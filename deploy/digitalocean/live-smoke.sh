#!/usr/bin/env bash
set -euo pipefail

node <<'EOF'
const crypto = require('node:crypto');

const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS || 15000);
const failures = [];
const skips = [];
let bearerToken = String(process.env.SMOKE_ACCESS_TOKEN || '').trim();
let createdSmokeAccount = false;

function env(name) {
  return String(process.env[name] || '').trim();
}

function cleanBase(value) {
  return String(value || '').replace(/\/+$/, '');
}

function firstValue(...names) {
  for (const name of names) {
    const current = env(name);
    if (current) return current;
  }
  return '';
}

const domain = env('YENEDESK_DOMAIN');
const appUrl = cleanBase(firstValue('APP_URL', 'YENEDESK_APP_URL') || (domain ? `https://app.${domain}` : ''));
const apiUrl = cleanBase(firstValue('API_URL', 'PUBLIC_API_BASE_URL', 'YENEDESK_API_URL') || (domain ? `https://api.${domain}` : ''));
const supabaseUrl = cleanBase(firstValue('SUPABASE_URL'));
const supabasePublishableKey = firstValue('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY');

function joinUrl(base, path) {
  return `${cleanBase(base)}/${String(path).replace(/^\/+/, '')}`;
}

function redact(text) {
  let output = String(text || '');
  for (const secret of [
    env('SMOKE_ACCESS_TOKEN'),
    env('SMOKE_PASSWORD'),
    env('SUPABASE_PUBLISHABLE_KEY'),
    env('SUPABASE_ANON_KEY'),
    env('SMOKE_AI_KEY'),
    env('SMOKE_TELEGRAM_BOT_TOKEN'),
  ].filter(Boolean)) {
    output = output.split(secret).join('[redacted]');
  }
  return output.replace(/[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{24,}/g, '[jwt]');
}

function detailFromResponse(response, text) {
  const safeText = redact(text || '').replace(/\s+/g, ' ').trim();
  return `${response.status}${safeText ? ` ${safeText.slice(0, 180)}` : ''}`;
}

async function http(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = {
    Accept: options.accept || 'application/json',
    ...options.headers,
  };
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  try {
    const response = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.json === undefined ? undefined : JSON.stringify(options.json),
      signal: controller.signal,
    });
    const text = await response.text();
    let json = null;
    if (text && (response.headers.get('content-type') || '').includes('application/json')) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { response, text, json };
  } catch (error) {
    throw new Error(`${url} failed: ${error.message}`);
  } finally {
    clearTimeout(timer);
  }
}

function requireBaseUrl(label, value) {
  if (!value) throw new Error(`${label} is required`);
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} is not a valid URL`);
  }
  if (parsed.protocol !== 'https:' && process.env.SMOKE_ALLOW_HTTP !== '1') {
    throw new Error(`${label} must use https, or set SMOKE_ALLOW_HTTP=1 for a local-only smoke run`);
  }
}

async function check(name, fn, { optional = false } = {}) {
  try {
    const detail = await fn();
    console.log(`ok - ${name}${detail ? `: ${detail}` : ''}`);
  } catch (error) {
    const message = redact(error.message || String(error));
    if (optional || error.skip) {
      skips.push(`${name}: ${message}`);
      console.log(`skip - ${name}: ${message}`);
      return;
    }
    failures.push(`${name}: ${message}`);
    console.error(`fail - ${name}: ${message}`);
  }
}

function skip(message) {
  const error = new Error(message);
  error.skip = true;
  return error;
}

function skipIfMissing(label, value) {
  if (!value) throw skip(`${label} is missing`);
}

function extractAccessToken(payload) {
  return payload?.access_token || payload?.session?.access_token || '';
}

function supabaseHeaders() {
  return {
    apikey: supabasePublishableKey,
    Authorization: `Bearer ${supabasePublishableKey}`,
  };
}

async function signInWithPassword(email, password) {
  const result = await http(joinUrl(supabaseUrl, '/auth/v1/token?grant_type=password'), {
    method: 'POST',
    headers: supabaseHeaders(),
    json: { email, password },
  });
  if (!result.response.ok) {
    throw new Error(`password login failed: ${detailFromResponse(result.response, result.text)}`);
  }
  const token = extractAccessToken(result.json);
  if (!token) throw new Error('password login did not return an access token');
  return token;
}

async function acquireToken() {
  if (bearerToken) return 'using SMOKE_ACCESS_TOKEN';
  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required for auth smoke tests');
  }

  const email = env('SMOKE_EMAIL') || `yenedesk-smoke-${Date.now()}@yenedesk.com`;
  const password = env('SMOKE_PASSWORD') || `${crypto.randomBytes(18).toString('base64url')}Aa1!`;
  const signupBody = { email, password };
  if (env('SMOKE_CAPTCHA_TOKEN')) {
    signupBody.gotrue_meta_security = { captcha_token: env('SMOKE_CAPTCHA_TOKEN') };
  }

  const signup = await http(joinUrl(supabaseUrl, '/auth/v1/signup'), {
    method: 'POST',
    headers: supabaseHeaders(),
    json: signupBody,
  });

  if (signup.response.ok) {
    createdSmokeAccount = true;
    const token = extractAccessToken(signup.json);
    if (token) {
      bearerToken = token;
      return env('SMOKE_EMAIL') ? 'signup returned a session for SMOKE_EMAIL' : 'signup returned a session for generated smoke account';
    }
    if (env('SMOKE_EMAIL') && env('SMOKE_PASSWORD')) {
      bearerToken = await signInWithPassword(email, password);
      return 'password login returned a session for confirmed SMOKE_EMAIL';
    }
    throw new Error('signup succeeded but no session was returned; confirm the smoke user email or set SMOKE_ACCESS_TOKEN');
  }

  const signupText = (signup.text || '').toLowerCase();
  if (signupText.includes('captcha') && !env('SMOKE_CAPTCHA_TOKEN')) {
    throw new Error('Supabase CAPTCHA rejected API signup; set SMOKE_ACCESS_TOKEN from a confirmed smoke user for protected checks');
  }

  if (env('SMOKE_EMAIL') && env('SMOKE_PASSWORD')) {
    bearerToken = await signInWithPassword(email, password);
    return 'password login returned a session for SMOKE_EMAIL';
  }

  throw new Error(`signup failed and no confirmed SMOKE_EMAIL/SMOKE_PASSWORD fallback was provided: ${detailFromResponse(signup.response, signup.text)}`);
}

async function requireJsonOk(path, options = {}) {
  skipIfMissing('API_URL', apiUrl);
  const result = await http(joinUrl(apiUrl, path), {
    ...options,
    token: options.token || bearerToken,
  });
  if (!result.response.ok) throw new Error(detailFromResponse(result.response, result.text));
  return result;
}

function assertNoSecretEcho(payload, names) {
  const text = JSON.stringify(payload || {});
  for (const name of names) {
    const secret = env(name);
    if (secret && text.includes(secret)) throw new Error(`${name} was echoed by the API`);
  }
  for (const key of ['apiKey', 'botToken', 'secretValue', 'keyValue']) {
    if (new RegExp(`"${key}"\\s*:`, 'i').test(text)) {
      throw new Error(`secret-shaped field ${key} was returned by the API`);
    }
  }
}

function canMutateWorkspace() {
  return createdSmokeAccount || env('SMOKE_MUTATE_WORKSPACE') === '1';
}

function canMutateKeys() {
  return createdSmokeAccount || env('SMOKE_ALLOW_KEY_MUTATION') === '1' || env('SMOKE_MUTATE_KEYS') === '1';
}

async function deleteIfCreated(path, id) {
  if (!id) return;
  await http(joinUrl(apiUrl, `${path}/${id}`), {
    method: 'DELETE',
    token: bearerToken,
  }).catch(() => {});
}

async function main() {
console.log('YeneDesk live smoke test');
console.log(`target - app: ${appUrl || '(missing)'}`);
console.log(`target - api: ${apiUrl || '(missing)'}`);

await check('public target configuration', async () => {
  requireBaseUrl('APP_URL', appUrl);
  requireBaseUrl('API_URL', apiUrl);
  return 'app and API URLs are usable';
});

await check('public web app responds', async () => {
  skipIfMissing('APP_URL', appUrl);
  const result = await http(joinUrl(appUrl, '/'), { accept: 'text/html' });
  if (result.response.status < 200 || result.response.status >= 400) {
    throw new Error(detailFromResponse(result.response, result.text));
  }
  const contentType = result.response.headers.get('content-type') || '';
  if (!contentType.includes('text/html') && !/<!doctype html|<html/i.test(result.text)) {
    throw new Error(`unexpected content type: ${contentType || 'none'}`);
  }
  return `${result.response.status}`;
});

await check('public runtime env.js is safe and complete', async () => {
  skipIfMissing('APP_URL', appUrl);
  const result = await http(joinUrl(appUrl, '/env.js'), { accept: 'application/javascript' });
  if (!result.response.ok) throw new Error(detailFromResponse(result.response, result.text));
  const match = /window\.__YENEDESK_CONFIG__\s*=\s*(\{[\s\S]*?\})\s*;?\s*$/m.exec(result.text);
  if (!match) throw new Error('runtime config assignment was not found');
  const config = JSON.parse(match[1]);
  for (const key of ['apiBaseUrl', 'supabaseUrl', 'supabasePublishableKey']) {
    if (!String(config[key] || '').trim()) throw new Error(`${key} is empty`);
  }
  const raw = result.text.toLowerCase();
  for (const forbidden of ['database_url', 'service_role', 'jwt_secret', 'user_secrets_encryption_key', 'telegram_webhook_secret', 'bot_token']) {
    if (raw.includes(forbidden)) throw new Error(`env.js exposes ${forbidden}`);
  }
  return 'runtime config contains only public launch fields';
});

await check('API health responds', async () => {
  skipIfMissing('API_URL', apiUrl);
  const result = await http(joinUrl(apiUrl, '/api/health'));
  if (!result.response.ok || result.json?.status !== 'ok') throw new Error(detailFromResponse(result.response, result.text));
  return 'status ok';
});

await check('API readiness is green', async () => {
  skipIfMissing('API_URL', apiUrl);
  const result = await http(joinUrl(apiUrl, '/api/ready'));
  if (!result.response.ok || result.json?.status !== 'ok') throw new Error(detailFromResponse(result.response, result.text));
  return 'status ok';
});

await check('protected API rejects anonymous requests', async () => {
  skipIfMissing('API_URL', apiUrl);
  const result = await http(joinUrl(apiUrl, '/api/auth/me'));
  if (result.response.status !== 401) throw new Error(`expected 401, got ${detailFromResponse(result.response, result.text)}`);
  return '401 without bearer token';
});

await check('Supabase signup/login produces a bearer token', acquireToken, {
  optional: env('SMOKE_ALLOW_PARTIAL') === '1',
});

await check('protected profile endpoint accepts Supabase bearer token', async () => {
  if (!bearerToken) throw skip('no bearer token available');
  const result = await requireJsonOk('/api/auth/me');
  if (!result.json?.id) throw new Error('profile response did not include a user id');
  return result.json.email ? `user ${result.json.email}` : `user ${result.json.id}`;
});

await check('integration status is user-scoped and does not echo secrets', async () => {
  if (!bearerToken) throw skip('no bearer token available');
  const result = await requireJsonOk('/api/integrations/status');
  if (!result.json?.user || !result.json.user.ai || !result.json.user.telegram) {
    throw new Error('missing per-user integration status');
  }
  assertNoSecretEcho(result.json, ['SMOKE_AI_KEY', 'SMOKE_TELEGRAM_BOT_TOKEN']);
  return 'AI and Telegram status returned';
});

await check('workspace note/task CRUD works for smoke user', async () => {
  if (!bearerToken) throw skip('no bearer token available');
  if (!canMutateWorkspace()) {
    throw skip('set SMOKE_MUTATE_WORKSPACE=1 to write into an existing smoke account');
  }

  let noteId = null;
  let taskId = null;
  try {
    const note = await requireJsonOk('/api/notes', {
      method: 'POST',
      json: {
        title: `Launch smoke ${new Date().toISOString()}`,
        content: 'Automated launch smoke note.',
        kind: 'note',
      },
    });
    noteId = note.json?.id;
    if (!noteId) throw new Error('note create response did not include an id');
    await requireJsonOk(`/api/notes/${noteId}`);

    const task = await requireJsonOk('/api/tasks', {
      method: 'POST',
      json: {
        content: `Launch smoke ${new Date().toISOString()}`,
        type: 'general',
      },
    });
    taskId = task.json?.id;
    if (!taskId) throw new Error('task create response did not include an id');
    await requireJsonOk(`/api/tasks/${taskId}`);
    return 'created, read, and cleaned up note/task records';
  } finally {
    await deleteIfCreated('/api/notes', noteId);
    await deleteIfCreated('/api/tasks', taskId);
  }
});

await check('AI BYOK save/remove smoke', async () => {
  if (!bearerToken) throw skip('no bearer token available');
  if (!env('SMOKE_AI_KEY')) throw skip('SMOKE_AI_KEY not provided');
  if (!canMutateKeys()) throw skip('set SMOKE_ALLOW_KEY_MUTATION=1 for a dedicated smoke account before replacing keys');

  const provider = (env('SMOKE_AI_PROVIDER') || 'openai').toLowerCase();
  if (!['openai', 'anthropic', 'gemini'].includes(provider)) throw new Error('SMOKE_AI_PROVIDER must be openai, anthropic, or gemini');

  let saved = false;
  try {
    const result = await requireJsonOk('/api/integrations/ai/key', {
      method: 'PUT',
      json: {
        provider,
        apiKey: env('SMOKE_AI_KEY'),
        ...(env('SMOKE_AI_MODEL') ? { model: env('SMOKE_AI_MODEL') } : {}),
        ...(env('SMOKE_AI_BASE_URL') ? { baseURL: env('SMOKE_AI_BASE_URL') } : {}),
      },
    });
    saved = true;
    assertNoSecretEcho(result.json, ['SMOKE_AI_KEY']);

    if (env('SMOKE_RUN_AI_ASK') === '1') {
      const ask = await requireJsonOk('/api/ai/ask', {
        method: 'POST',
        json: { question: 'Reply with exactly: ok' },
      });
      if (!ask.json?.reply) throw new Error('AI ask response did not include a reply');
    }

    return env('SMOKE_RUN_AI_ASK') === '1' ? 'saved key and completed AI ask' : 'saved encrypted key status';
  } finally {
    if (saved && env('SMOKE_KEEP_AI_KEY') !== '1') {
      await http(joinUrl(apiUrl, '/api/integrations/ai/key'), {
        method: 'DELETE',
        token: bearerToken,
      }).catch(() => {});
    }
  }
}, { optional: true });

await check('Telegram BYOK save/webhook/bind smoke', async () => {
  if (!bearerToken) throw skip('no bearer token available');
  if (!env('SMOKE_TELEGRAM_BOT_TOKEN')) throw skip('SMOKE_TELEGRAM_BOT_TOKEN not provided');
  if (!canMutateKeys()) throw skip('set SMOKE_ALLOW_KEY_MUTATION=1 for a dedicated smoke account before replacing keys');

  let saved = false;
  try {
    const result = await requireJsonOk('/api/integrations/telegram/key', {
      method: 'PUT',
      json: {
        botToken: env('SMOKE_TELEGRAM_BOT_TOKEN'),
        ...(env('SMOKE_TELEGRAM_BOT_USERNAME') ? { botUsername: env('SMOKE_TELEGRAM_BOT_USERNAME') } : {}),
      },
    });
    saved = true;
    assertNoSecretEcho(result.json, ['SMOKE_TELEGRAM_BOT_TOKEN']);

    await requireJsonOk('/api/integrations/telegram/webhook');
    const bind = await requireJsonOk('/api/integrations/telegram/bind/start', { method: 'POST' });
    if (!bind.json?.code) throw new Error('bind/start did not return a code');
    return 'saved bot key, checked webhook route, and issued bind code';
  } finally {
    if (saved && env('SMOKE_KEEP_TELEGRAM_KEY') !== '1') {
      await http(joinUrl(apiUrl, '/api/integrations/telegram/key'), {
        method: 'DELETE',
        token: bearerToken,
      }).catch(() => {});
    }
  }
}, { optional: true });

console.log(`Summary: ${failures.length ? 'failed' : 'passed'} with ${skips.length} skipped check(s).`);
if (failures.length) {
  for (const failure of failures) console.error(`failure - ${failure}`);
  process.exit(1);
}
}

main().catch((error) => {
  console.error(`fail - smoke runner crashed: ${redact(error.stack || error.message || String(error))}`);
  process.exit(1);
});
EOF
