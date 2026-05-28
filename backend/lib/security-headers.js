const CSP_TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
const CSP_SUPABASE_HTTPS_WILDCARD = 'https://*.supabase.co';
const CSP_SUPABASE_WSS_WILDCARD = 'wss://*.supabase.co';
const HSTS_HEADER = 'max-age=31536000; includeSubDomains';

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function originFromUrl(value) {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function originsFromList(value) {
  return String(value || '')
    .split(',')
    .map((entry) => originFromUrl(entry.trim()))
    .filter(Boolean);
}

function wssOriginFromSupabaseUrl(value) {
  const origin = originFromUrl(value);
  if (!origin || !origin.startsWith('https://')) return null;
  return origin.replace(/^https:\/\//, 'wss://');
}

function buildContentSecurityPolicy(env = process.env) {
  const frontendOrigins = originsFromList(env.FRONTEND_URL || env.CORS_ALLOWED_ORIGINS);
  const apiOrigin = originFromUrl(env.PUBLIC_API_BASE_URL || env.APP_BASE_URL);
  const supabaseOrigin = originFromUrl(env.SUPABASE_URL);
  const supabaseWssOrigin = wssOriginFromSupabaseUrl(env.SUPABASE_URL);

  const directives = [
    ['default-src', "'self'"],
    ['base-uri', "'self'"],
    ['object-src', "'none'"],
    ['frame-ancestors', "'none'"],
    ['form-action', "'self'"],
    ['script-src', "'self'", CSP_TURNSTILE_ORIGIN],
    ['style-src', "'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    ['font-src', "'self'", 'data:', 'https://fonts.gstatic.com'],
    ['img-src', "'self'", 'data:', 'blob:'],
    ['connect-src', ...unique([
      "'self'",
      ...frontendOrigins,
      apiOrigin,
      supabaseOrigin,
      supabaseWssOrigin,
      CSP_SUPABASE_HTTPS_WILDCARD,
      CSP_SUPABASE_WSS_WILDCARD,
      CSP_TURNSTILE_ORIGIN,
    ])],
    ['frame-src', CSP_TURNSTILE_ORIGIN],
    ['manifest-src', "'self'"],
    ['worker-src', "'self'"],
  ];

  return directives
    .map(([name, ...sources]) => `${name} ${unique(sources).join(' ')}`)
    .join('; ');
}

function applySecurityHeaders(res, { env = process.env } = {}) {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'same-origin');
  res.set('Content-Security-Policy', buildContentSecurityPolicy(env));
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.set('X-Permitted-Cross-Domain-Policies', 'none');

  if (env.NODE_ENV === 'production') {
    res.set('Strict-Transport-Security', HSTS_HEADER);
  }
}

function securityHeadersMiddleware(req, res, next) {
  applySecurityHeaders(res);
  next();
}

function noStoreMiddleware(req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

module.exports = {
  HSTS_HEADER,
  applySecurityHeaders,
  buildContentSecurityPolicy,
  noStoreMiddleware,
  securityHeadersMiddleware,
};
