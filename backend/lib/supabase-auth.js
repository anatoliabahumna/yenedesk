const { logger } = require('./logger');

const DEFAULT_AUDIENCE = 'authenticated';

let joseImport;
let remoteJwks;

function getSupabaseUrl() {
  return String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
}

function getPublishableKey() {
  return String(
    process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      '',
  ).trim();
}

function isSupabaseAuthConfigured() {
  return Boolean(getSupabaseUrl() && (process.env.SUPABASE_JWT_SECRET || getPublishableKey()));
}

function getBearerToken(req) {
  const header = req.get('Authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : '';
}

async function loadJose() {
  if (!joseImport) {
    joseImport = import('jose');
  }
  return joseImport;
}

function normalizeUserFromClaims(claims) {
  return {
    id: claims.sub,
    email: claims.email || null,
    role: claims.role || null,
    claims,
  };
}

async function verifyWithJwtSecret(token, secret) {
  const { jwtVerify } = await loadJose();
  const issuer = process.env.SUPABASE_JWT_ISSUER || `${getSupabaseUrl()}/auth/v1`;
  const audience = process.env.SUPABASE_JWT_AUDIENCE || DEFAULT_AUDIENCE;
  const encodedSecret = new TextEncoder().encode(secret);
  const { payload } = await jwtVerify(token, encodedSecret, {
    issuer,
    audience,
  });
  return normalizeUserFromClaims(payload);
}

async function verifyWithJwks(token) {
  const { createRemoteJWKSet, jwtVerify } = await loadJose();
  const supabaseUrl = getSupabaseUrl();
  const issuer = process.env.SUPABASE_JWT_ISSUER || `${supabaseUrl}/auth/v1`;
  const audience = process.env.SUPABASE_JWT_AUDIENCE || DEFAULT_AUDIENCE;

  if (!remoteJwks) {
    remoteJwks = createRemoteJWKSet(new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`));
  }

  const { payload } = await jwtVerify(token, remoteJwks, {
    issuer,
    audience,
  });
  return normalizeUserFromClaims(payload);
}

async function verifyWithAuthApi(token) {
  const supabaseUrl = getSupabaseUrl();
  const publishableKey = getPublishableKey();
  if (!publishableKey) {
    throw new Error('SUPABASE_PUBLISHABLE_KEY is required for Supabase Auth API verification.');
  }

  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const error = new Error('Supabase Auth rejected the access token.');
    error.status = response.status;
    throw error;
  }

  const user = await response.json();
  return {
    id: user.id,
    email: user.email || null,
    role: 'authenticated',
    claims: user,
  };
}

async function verifySupabaseAccessToken(token) {
  if (!token) {
    const error = new Error('Bearer token required.');
    error.status = 401;
    throw error;
  }

  if (!getSupabaseUrl()) {
    const error = new Error('SUPABASE_URL is not configured.');
    error.status = 503;
    throw error;
  }

  const mode = String(process.env.SUPABASE_AUTH_VERIFY_MODE || 'jwks').toLowerCase();

  if (mode === 'auth-api') {
    return verifyWithAuthApi(token);
  }

  if (mode === 'jwt-secret') {
    if (!process.env.SUPABASE_JWT_SECRET) {
      const error = new Error('SUPABASE_JWT_SECRET is required for jwt-secret verification.');
      error.status = 503;
      throw error;
    }
    return verifyWithJwtSecret(token, process.env.SUPABASE_JWT_SECRET);
  }

  try {
    if (process.env.SUPABASE_JWT_SECRET && mode === 'auto') {
      return await verifyWithJwtSecret(token, process.env.SUPABASE_JWT_SECRET);
    }
    return await verifyWithJwks(token);
  } catch (error) {
    if (mode !== 'auto') throw error;
    logger.warn({ err: error }, 'Supabase JWKS verification failed; falling back to Auth API verification');
    return verifyWithAuthApi(token);
  }
}

async function supabaseAuthMiddleware(req, res, next) {
  try {
    const user = await verifySupabaseAccessToken(getBearerToken(req));
    if (!user.id) {
      return res.status(401).json({ error: 'Invalid Supabase user token.' });
    }

    req.auth = { type: 'supabase', user };
    req.user = { id: user.id, email: user.email };
    req.userId = user.id;
    req.userEmail = user.email;
    return next();
  } catch (error) {
    const status = error.status === 503 ? 503 : 401;
    return res.status(status).json({
      error: status === 503 ? error.message : 'Authentication required',
    });
  }
}

module.exports = {
  getBearerToken,
  isSupabaseAuthConfigured,
  supabaseAuthMiddleware,
  verifySupabaseAccessToken,
};
