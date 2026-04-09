const express = require('express');
const compression = require('compression');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { errorHandler } = require('./lib/http-errors');
const { getReadinessStatus } = require('./lib/readiness');
const app = express();
const HOST = process.env.HOST || '127.0.0.1';
const PORT = process.env.PORT || 3010;
const TRUST_PROXY = process.env.TRUST_PROXY;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Initialize database
require('./database');

if (TRUST_PROXY) {
  const parsedTrustProxy = Number(TRUST_PROXY);
  app.set('trust proxy', Number.isNaN(parsedTrustProxy) ? TRUST_PROXY : parsedTrustProxy);
}

// CORS configuration - allow frontend origin
const corsOptions = {
  origin: IS_PRODUCTION
    ? false
    : ['http://localhost:5173', 'http://127.0.0.1:5173'],
  optionsSuccessStatus: 200,
  credentials: false,
};

// Rate limiting - prevent abuse
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

// Middleware
app.use(cors(corsOptions));
app.use(limiter);
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'same-origin');
  next();
});
app.use(compression());
app.use(express.json({ limit: '10mb' })); // Request size limit

app.use('/api/auth', require('./routes/auth'));

// Auth
const { authMiddleware } = require('./lib/auth');
app.use('/api', authMiddleware);

// Routes
app.use('/api/notes', require('./routes/notes'));
app.use('/api/finance', require('./routes/finance'));
app.use('/api/fitness', require('./routes/fitness'));
app.use('/api/meal', require('./routes/meals'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/integrations', require('./routes/integrations'));
app.use('/api/inbox', require('./routes/inbox'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/ready', (req, res) => {
  const readiness = getReadinessStatus();
  const statusCode = readiness.status === 'ok' ? 200 : 503;
  res.status(statusCode).json(readiness);
});

app.use(errorHandler);

if (require.main === module) {
  const server = app.listen(PORT, HOST, () => {
    console.log(`Backend server running on http://${HOST}:${PORT}`);
  });

  function shutdown(signal, error) {
    if (error) {
      console.error(`[server] ${signal}`, error);
    } else {
      console.log(`[server] Received ${signal}, shutting down gracefully.`);
    }

    server.close(() => {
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

module.exports = app;
