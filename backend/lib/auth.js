const API_KEY = process.env.API_KEY;

// When mounted at '/api', Express strips the mount prefix from req.path,
// so these paths must be relative to the mount point.
const SKIP_PATHS = ['/integrations/telegram/webhook'];

if (!API_KEY) {
  console.warn('[auth] API_KEY is not set — all requests will be allowed. Set API_KEY in your environment for production use.');
}

function authMiddleware(req, res, next) {
  if (!API_KEY) return next();

  if (SKIP_PATHS.some((path) => req.path === path)) return next();

  const header = req.get('Authorization');
  if (!header || header !== `Bearer ${API_KEY}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  next();
}

module.exports = { authMiddleware };
