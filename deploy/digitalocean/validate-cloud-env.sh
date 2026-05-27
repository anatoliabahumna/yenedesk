#!/usr/bin/env bash
set -euo pipefail

BACKEND_ENV_FILE="${BACKEND_ENV_FILE:-${1:-/opt/yenedesk/shared/backend.env}}"

node - "$BACKEND_ENV_FILE" <<'EOF'
const fs = require('node:fs');

const envFile = process.argv[2];

function failEarly(message) {
  console.error(`fail - ${message}`);
  process.exit(1);
}

if (!envFile) failEarly('backend env file path is required');
if (!fs.existsSync(envFile)) failEarly(`backend env file does not exist: ${envFile}`);

function stripInlineComment(value) {
  let quote = '';
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if ((char === '"' || char === "'") && value[index - 1] !== '\\') {
      quote = quote === char ? '' : quote || char;
    }
    if (!quote && char === '#') {
      const before = value[index - 1] || '';
      if (/\s/.test(before)) return value.slice(0, index).trim();
    }
  }
  return value.trim();
}

function unquote(value) {
  const trimmed = stripInlineComment(value);
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseEnv(text) {
  const parsed = new Map();
  for (const line of text.split(/\r?\n/)) {
    let trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (trimmed.startsWith('export ')) trimmed = trimmed.slice(7).trim();
    const separator = trimmed.indexOf('=');
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    parsed.set(key, unquote(trimmed.slice(separator + 1)));
  }
  return parsed;
}

const env = parseEnv(fs.readFileSync(envFile, 'utf8'));
const failures = [];
const warnings = [];
const oks = [];

function value(name) {
  return String(env.get(name) || '').trim();
}

function has(name) {
  return value(name).length > 0;
}

function placeholder(text) {
  const normalized = String(text || '').trim().toLowerCase();
  return !normalized ||
    normalized.includes('replace-me') ||
    normalized.includes('replace-with') ||
    normalized.includes('example.com') ||
    normalized.includes('example-project') ||
    normalized === 'your_random_secret_token' ||
    normalized === 'your-random-secret-token' ||
    normalized === 'your_random_secret' ||
    normalized === 'your-random-secret' ||
    /^x+$/.test(normalized.replace(/^sb_publishable_/, '')) ||
    /^0x0+$/.test(normalized) ||
    /^0x0+a+$/.test(normalized);
}

function ok(message) {
  oks.push(message);
}

function warn(message) {
  warnings.push(message);
}

function fail(message) {
  failures.push(message);
}

function requireValue(name, label = name) {
  const current = value(name);
  if (!current) {
    fail(`${label} is missing`);
    return '';
  }
  if (placeholder(current)) {
    fail(`${label} still looks like a placeholder`);
    return current;
  }
  ok(`${label} is set`);
  return current;
}

function requireOne(names, label) {
  const present = names.find((name) => has(name));
  if (!present) {
    fail(`${label} is missing (${names.join(' or ')})`);
    return '';
  }
  const current = value(present);
  if (placeholder(current)) fail(`${present} still looks like a placeholder`);
  else ok(`${present} is set`);
  return current;
}

function validateHttpsUrl(name, current) {
  if (!current || placeholder(current)) return;
  for (const candidate of current.split(',').map((entry) => entry.trim()).filter(Boolean)) {
    let parsed;
    try {
      parsed = new URL(candidate);
    } catch {
      fail(`${name} is not a valid URL: ${candidate}`);
      continue;
    }
    if (parsed.protocol !== 'https:') fail(`${name} must use https: ${candidate}`);
    if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(parsed.hostname)) {
      fail(`${name} must be public for cloud launch: ${candidate}`);
    }
  }
}

function requireHttpsUrl(name) {
  validateHttpsUrl(name, requireValue(name));
}

function base64DecodedBytes(text) {
  try {
    return Buffer.from(text, 'base64');
  } catch {
    return Buffer.alloc(0);
  }
}

console.log(`YeneDesk cloud env validation: ${envFile}`);

const nodeEnv = requireValue('NODE_ENV');
if (nodeEnv && nodeEnv !== 'production') fail('NODE_ENV must be production for public launch');

const authProvider = requireValue('AUTH_PROVIDER');
if (authProvider && authProvider.toLowerCase() !== 'supabase') {
  fail('AUTH_PROVIDER must be supabase for public email/password auth');
}

const dataBackend = requireValue('DATA_BACKEND');
if (dataBackend && !['postgres', 'supabase'].includes(dataBackend.toLowerCase())) {
  fail('DATA_BACKEND must be postgres or supabase for public launch');
}

const databaseUrl = requireValue('DATABASE_URL');
if (databaseUrl && !placeholder(databaseUrl)) {
  if (!/^postgres(?:ql)?:\/\//i.test(databaseUrl)) fail('DATABASE_URL must be a Postgres connection string');
  const sslModeMatch = /[?&]sslmode=([^&]+)/i.exec(databaseUrl);
  const sslMode = sslModeMatch ? decodeURIComponent(sslModeMatch[1]).toLowerCase() : '';
  if (!sslMode && !/\.supabase\.(co|com)/i.test(databaseUrl)) {
    warn('DATABASE_URL does not advertise Supabase or an explicit sslmode');
  } else if (sslMode && !['require', 'verify-ca', 'verify-full'].includes(sslMode)) {
    fail('DATABASE_URL sslmode must be require, verify-ca, or verify-full');
  } else if (sslMode === 'require') {
    warn('DATABASE_URL uses sslmode=require; prefer sslmode=verify-full with PGSSLROOTCERT for production');
  }
}

requireHttpsUrl('SUPABASE_URL');
const publishableKey = requireOne(['SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY'], 'Supabase publishable key');
if (publishableKey && /^sb_secret_/i.test(publishableKey)) {
  fail('Supabase secret key must not be used as the browser publishable key');
}

const verifyMode = value('SUPABASE_AUTH_VERIFY_MODE') || 'jwks';
if (!['jwks', 'auto', 'auth-api', 'jwt-secret'].includes(verifyMode.toLowerCase())) {
  fail('SUPABASE_AUTH_VERIFY_MODE must be jwks, auto, auth-api, or jwt-secret');
} else {
  ok(`Supabase token verification mode is ${verifyMode}`);
}
if (verifyMode.toLowerCase() === 'jwt-secret' && !has('SUPABASE_JWT_SECRET')) {
  fail('SUPABASE_JWT_SECRET is required when SUPABASE_AUTH_VERIFY_MODE=jwt-secret');
}

requireHttpsUrl('FRONTEND_URL');
requireOne(['PUBLIC_API_BASE_URL', 'APP_BASE_URL'], 'public API base URL');
for (const name of ['PUBLIC_API_BASE_URL', 'APP_BASE_URL']) {
  if (has(name)) validateHttpsUrl(name, value(name));
}

const host = value('HOST');
if (host && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
  warn('HOST should normally stay on loopback behind nginx');
}

const userSecretKey = requireValue('USER_SECRETS_ENCRYPTION_KEY');
if (userSecretKey && !placeholder(userSecretKey)) {
  const decoded = base64DecodedBytes(userSecretKey);
  if (/^[0-9a-f]{64}$/i.test(userSecretKey) || decoded.length === 32 || userSecretKey.length >= 32) {
    ok('USER_SECRETS_ENCRYPTION_KEY has production-length material');
  } else {
    fail('USER_SECRETS_ENCRYPTION_KEY should be at least 32 bytes of random material');
  }
}

const telegramWebhookSecret = requireValue('TELEGRAM_WEBHOOK_SECRET');
if (telegramWebhookSecret && !placeholder(telegramWebhookSecret) && telegramWebhookSecret.length < 16) {
  fail('TELEGRAM_WEBHOOK_SECRET should be at least 16 characters');
}

if (!has('TURNSTILE_SITE_KEY') || placeholder(value('TURNSTILE_SITE_KEY'))) {
  warn('TURNSTILE_SITE_KEY is not configured; public signup will have weaker abuse protection');
} else {
  ok('TURNSTILE_SITE_KEY is set for the public login UI');
}
if (!has('TURNSTILE_SECRET_KEY') || placeholder(value('TURNSTILE_SECRET_KEY'))) {
  warn('TURNSTILE_SECRET_KEY is not configured here; make sure the Supabase Auth CAPTCHA secret is configured in Supabase');
} else {
  ok('TURNSTILE_SECRET_KEY is present for Supabase CAPTCHA coordination');
}

for (const name of [
  'AI_API_KEY',
  'FIREWORKS_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_ALLOWED_USER_ID',
]) {
  if (has(name)) warn(`${name} is present; public v1 should use encrypted per-user BYOK instead`);
}

if (has('SUPABASE_SERVICE_ROLE_KEY')) {
  warn('SUPABASE_SERVICE_ROLE_KEY is present; the public API should not need a service-role key at runtime');
}
if (/^(1|true|yes)$/i.test(value('DEV_AUTH_BYPASS'))) {
  fail('DEV_AUTH_BYPASS must not be enabled for public launch');
}

for (const message of oks) console.log(`ok - ${message}`);
for (const message of warnings) console.log(`warn - ${message}`);
for (const message of failures) console.error(`fail - ${message}`);

console.log(`Summary: ${oks.length} ok, ${warnings.length} warning(s), ${failures.length} failure(s).`);
process.exit(failures.length ? 1 : 0);
EOF
