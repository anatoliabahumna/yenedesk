const API_KEY = process.env.API_KEY;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// When mounted at '/api', Express strips the mount prefix from req.path,
// so these paths must be relative to the mount point.
const SKIP_PATHS = ['/health', '/integrations/telegram/webhook'];

function isLoopbackAddress(value) {
  const normalized = String(value || '')
    .replace(/^::ffff:/, '')
    .replace(/^\[?::1\]?$/, '127.0.0.1');

  return normalized === '127.0.0.1';
}

if (!API_KEY) {
  console.warn(
    '[auth] API_KEY is not set — production requests will only be accepted from local reverse proxies.',
  );
}

function authMiddleware(req, res, next) {
  const isLocalProxyRequest = isLoopbackAddress(req.socket?.remoteAddress);

  if (!API_KEY) {
    if (!IS_PRODUCTION || isLocalProxyRequest) return next();

    return res.status(503).json({
      error: 'API auth is not configured for direct access.',
    });
  }

  if (SKIP_PATHS.some((path) => req.path === path)) return next();

  const header = req.get('Authorization');
  if (!header || header !== `Bearer ${API_KEY}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  next();
}

module.exports = { authMiddleware };
