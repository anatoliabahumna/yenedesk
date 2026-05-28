const fs = require('fs');
const path = require('path');
const express = require('express');
const compression = require('compression');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { errorHandler } = require('./lib/http-errors');
const { logger, requestIdMiddleware } = require('./lib/logger');
const { getReadinessStatus } = require('./lib/readiness');
const {
  assertCloudDataModeSafety,
  usePostgresDataBackend,
} = require('./lib/data-mode');
const { assertDatabaseRoleSafety } = require('./lib/postgres');
const {
  assertTelegramWebhookSecretConfigured,
  telegramWebhookSecretPrecheck,
} = require('./lib/telegram-webhook-secret');
const {
  noStoreMiddleware,
  securityHeadersMiddleware,
} = require('./lib/security-headers');

function loadLocalEnv() {
  const isNodeTestRun = process.argv.some((arg) => arg === '--test' || arg.endsWith('.test.js'));
  if (process.env.NODE_ENV === 'test' || isNodeTestRun) return;

  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex === -1) continue;

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadLocalEnv();
assertCloudDataModeSafety(process.env);

const app = express();
const HOST = process.env.HOST || '127.0.0.1';
const PORT = process.env.PORT || 3010;
const TRUST_PROXY = process.env.TRUST_PROXY;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const FRONTEND_ORIGINS = String(process.env.FRONTEND_URL || process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const USE_POSTGRES_DATA = usePostgresDataBackend();

function publicRuntimeConfig() {
  return {
    apiBaseUrl: process.env.PUBLIC_API_BASE_URL || process.env.APP_BASE_URL || '',
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '',
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || '',
    features: {
      recurrence: !USE_POSTGRES_DATA,
      weather: !USE_POSTGRES_DATA,
    },
  };
}

// Initialize database
const db = require('./database');
const { createScheduler } = require('./lib/scheduler');
const { assertSafeDevAuthListen } = require('./lib/auth-policy');

if (TRUST_PROXY) {
  const parsedTrustProxy = Number(TRUST_PROXY);
  app.set('trust proxy', Number.isNaN(parsedTrustProxy) ? TRUST_PROXY : parsedTrustProxy);
}

// CORS configuration - allow frontend origin
const corsOptions = {
  origin: IS_PRODUCTION ? FRONTEND_ORIGINS : ['http://localhost:5173', 'http://127.0.0.1:5173'],
  optionsSuccessStatus: 200,
  credentials: false,
};

// Global rate limit — sized for a single-user app with a chatty dashboard
// (session checks on every focus, polling refreshes, etc.). Individual routes
// layer stricter limiters on top (login, AI ask, webhook).
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});
const telegramWebhookIngressLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: { error: 'Too many Telegram webhook requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Middleware
app.use(requestIdMiddleware);
app.use(cors(corsOptions));
app.use(limiter);
app.use(securityHeadersMiddleware);
app.use(compression());
app.use('/api/integrations/telegram/webhook', telegramWebhookIngressLimiter, telegramWebhookSecretPrecheck);
app.use(express.json({ limit: '10mb' })); // Request size limit

app.get('/env.js', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.type('application/javascript');
  res.send(`window.__YENEDESK_CONFIG__ = ${JSON.stringify(publicRuntimeConfig())};\n`);
});

app.use('/api', noStoreMiddleware);
app.use('/api/auth', require('./routes/auth'));

// Auth
const { authMiddleware } = require('./lib/auth');
app.use('/api', authMiddleware);

// Routes
if (USE_POSTGRES_DATA) {
  app.use('/api', require('./routes/cloud'));
} else {
  app.use('/api/notes', require('./routes/notes'));
  app.use('/api/journal', require('./routes/journal'));
  app.use('/api/finance', require('./routes/finance'));
  app.use('/api/fitness', require('./routes/fitness'));
  app.use('/api/meal', require('./routes/meals'));
  app.use('/api/tasks', require('./routes/tasks'));
  app.use('/api/commands', require('./routes/commands'));
  app.use('/api/ai', require('./routes/ai'));
  app.use('/api/dashboard', require('./routes/dashboard'));
  app.use('/api/integrations', require('./routes/integrations'));
  app.use('/api/inbox', require('./routes/inbox'));
  app.use('/api/backup', require('./routes/backup'));
  app.use('/api/export', require('./routes/export'));
  app.use('/api/settings', require('./routes/settings'));
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/ready', async (req, res, next) => {
  try {
    const readiness = await getReadinessStatus();
    const statusCode = readiness.status === 'ok' ? 200 : 503;
    res.status(statusCode).json(readiness);
  } catch (error) {
    next(error);
  }
});

app.use(errorHandler);

async function start() {
  assertSafeDevAuthListen({ host: HOST, env: process.env, db, logger });
  if (IS_PRODUCTION && USE_POSTGRES_DATA) {
    await assertDatabaseRoleSafety();
    assertTelegramWebhookSecretConfigured(process.env);
  }

  const scheduler = USE_POSTGRES_DATA
    ? { start() {}, stop() {} }
    : createScheduler({
      db,
      timezone: process.env.TZ || 'UTC',
      logger,
    });
  scheduler.start();

  const server = app.listen(PORT, HOST, () => {
    logger.info({ host: HOST, port: Number(PORT) }, 'backend server started');
  });

  function shutdown(signal, error) {
    if (error) {
      logger.error({ err: error, signal }, 'backend server shutting down after fatal error');
    } else {
      logger.info({ signal }, 'backend server shutting down gracefully');
    }

    server.close(() => {
      scheduler.stop();
      process.exit(error ? 1 : 0);
    });

    setTimeout(() => {
      process.exit(1);
    }, 10_000).unref();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('uncaughtException', (error) => shutdown('uncaughtException', error));
  process.on('unhandledRejection', (reason) => shutdown('unhandledRejection', reason));
}

if (require.main === module) {
  start().catch((error) => {
    logger.error({ err: error }, 'backend server refused to start');
    process.exit(1);
  });
}

module.exports = app;
