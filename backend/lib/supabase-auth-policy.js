const MIN_JWT_EXPIRY_SECONDS = 300;
const MAX_JWT_EXPIRY_SECONDS = 3600;
const REQUIRED_PASSWORD_CHARACTERS = ['lowercase', 'uppercase', 'digits', 'symbols'];

function truthy(value) {
  return /^(1|true|yes|enabled)$/i.test(String(value || '').trim());
}

function falsey(value) {
  return /^(0|false|no|disabled)$/i.test(String(value || '').trim());
}

function shouldRequireConfirmedEmail(env = process.env) {
  if (falsey(env.SUPABASE_REQUIRE_CONFIRMED_EMAIL)) return false;
  if (truthy(env.SUPABASE_REQUIRE_CONFIRMED_EMAIL)) return true;
  return env.NODE_ENV === 'production' && String(env.AUTH_PROVIDER || '').toLowerCase() === 'supabase';
}

function isEmailConfirmed(user = {}) {
  const claims = user.claims || user;
  const authUser = user.authUser || user;
  return Boolean(
    claims.email_confirmed_at ||
      claims.confirmed_at ||
      claims.email_verified === true ||
      authUser.email_confirmed_at ||
      authUser.confirmed_at ||
      authUser.email_verified === true,
  );
}

function parseUrlList(value) {
  return String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function validatePublicHttpsUrlList(name, value, failures) {
  const entries = parseUrlList(value);
  if (!entries.length) {
    failures.push(`${name} is missing`);
    return [];
  }

  for (const entry of entries) {
    let parsed;
    try {
      parsed = new URL(entry);
    } catch {
      failures.push(`${name} contains an invalid URL: ${entry}`);
      continue;
    }
    if (parsed.protocol !== 'https:') failures.push(`${name} entries must use https: ${entry}`);
    if (entry.includes('*')) failures.push(`${name} must not contain wildcards: ${entry}`);
    if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1)$/i.test(parsed.hostname)) {
      failures.push(`${name} must not contain local hosts: ${entry}`);
    }
  }

  return entries;
}

function passwordCharacterSet(value) {
  return new Set(
    String(value || '')
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter(Boolean)
      .map((entry) => {
        if (entry === 'lower') return 'lowercase';
        if (entry === 'upper') return 'uppercase';
        if (entry === 'number' || entry === 'numbers' || entry === 'digit') return 'digits';
        if (entry === 'symbol') return 'symbols';
        return entry;
      }),
  );
}

function validateSupabaseAuthLaunchPolicy(env = process.env) {
  const failures = [];

  if (!shouldRequireConfirmedEmail(env)) {
    failures.push('SUPABASE_REQUIRE_CONFIRMED_EMAIL must be enabled');
  }

  if (!truthy(env.SUPABASE_AUTH_EMAIL_CONFIRMATION_REQUIRED)) {
    failures.push('SUPABASE_AUTH_EMAIL_CONFIRMATION_REQUIRED must be enabled after reviewing Supabase Auth settings');
  }

  if (!truthy(env.SUPABASE_AUTH_CAPTCHA_ENABLED)) {
    failures.push('SUPABASE_AUTH_CAPTCHA_ENABLED must be enabled after configuring Supabase Auth CAPTCHA');
  }

  if (!String(env.TURNSTILE_SITE_KEY || '').trim()) {
    failures.push('TURNSTILE_SITE_KEY is missing');
  }
  if (!String(env.TURNSTILE_SECRET_KEY || '').trim()) {
    failures.push('TURNSTILE_SECRET_KEY is missing');
  }

  const minPasswordLength = Number(env.SUPABASE_AUTH_PASSWORD_MIN_LENGTH || 0);
  if (!Number.isFinite(minPasswordLength) || minPasswordLength < 12) {
    failures.push('SUPABASE_AUTH_PASSWORD_MIN_LENGTH must be at least 12');
  }

  const requiredCharacters = passwordCharacterSet(env.SUPABASE_AUTH_PASSWORD_REQUIRED_CHARACTERS);
  for (const required of REQUIRED_PASSWORD_CHARACTERS) {
    if (!requiredCharacters.has(required)) {
      failures.push(`SUPABASE_AUTH_PASSWORD_REQUIRED_CHARACTERS must include ${required}`);
    }
  }

  if (!truthy(env.SUPABASE_AUTH_LEAKED_PASSWORD_PROTECTION_ENABLED)) {
    failures.push('SUPABASE_AUTH_LEAKED_PASSWORD_PROTECTION_ENABLED must be enabled or explicitly accepted before beta');
  }

  const resetThrottleSeconds = Number(env.SUPABASE_AUTH_RESET_RATE_LIMIT_SECONDS || 0);
  if (!Number.isFinite(resetThrottleSeconds) || resetThrottleSeconds < 60) {
    failures.push('SUPABASE_AUTH_RESET_RATE_LIMIT_SECONDS must be at least 60');
  }

  const redirectEntries = validatePublicHttpsUrlList(
    'SUPABASE_AUTH_REDIRECT_ALLOWLIST',
    env.SUPABASE_AUTH_REDIRECT_ALLOWLIST,
    failures,
  );
  const frontendOrigins = parseUrlList(env.FRONTEND_URL);
  for (const frontendUrl of frontendOrigins) {
    try {
      const frontend = new URL(frontendUrl);
      const hasFrontendOrigin = redirectEntries.some((entry) => new URL(entry).origin === frontend.origin);
      if (!hasFrontendOrigin) {
        failures.push(`SUPABASE_AUTH_REDIRECT_ALLOWLIST must include ${frontend.origin}`);
      }
    } catch {
      // FRONTEND_URL validation is handled elsewhere.
    }
  }

  const jwtExpirySeconds = Number(env.SUPABASE_AUTH_JWT_EXPIRY_SECONDS || 0);
  if (
    !Number.isFinite(jwtExpirySeconds) ||
    jwtExpirySeconds < MIN_JWT_EXPIRY_SECONDS ||
    jwtExpirySeconds > MAX_JWT_EXPIRY_SECONDS
  ) {
    failures.push(
      `SUPABASE_AUTH_JWT_EXPIRY_SECONDS must be between ${MIN_JWT_EXPIRY_SECONDS} and ${MAX_JWT_EXPIRY_SECONDS}`,
    );
  }

  const reviewedAt = String(env.SUPABASE_AUTH_SETTINGS_REVIEWED_AT || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewedAt)) {
    failures.push('SUPABASE_AUTH_SETTINGS_REVIEWED_AT must be set to the dashboard review date as YYYY-MM-DD');
  } else {
    const reviewedDate = new Date(`${reviewedAt}T00:00:00Z`);
    if (Number.isNaN(reviewedDate.getTime()) || reviewedDate.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
      failures.push('SUPABASE_AUTH_SETTINGS_REVIEWED_AT must not be in the future');
    }
  }

  return {
    ok: failures.length === 0,
    failures,
  };
}

module.exports = {
  isEmailConfirmed,
  shouldRequireConfirmedEmail,
  validateSupabaseAuthLaunchPolicy,
};
