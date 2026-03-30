const express = require('express');
const compression = require('compression');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const app = express();
const PORT = process.env.PORT || 3010;
const TRUST_PROXY = process.env.TRUST_PROXY;

// Initialize database
require('./database');

if (TRUST_PROXY) {
  const parsedTrustProxy = Number(TRUST_PROXY);
  app.set('trust proxy', Number.isNaN(parsedTrustProxy) ? TRUST_PROXY : parsedTrustProxy);
}

// CORS configuration - allow frontend origin
const corsOptions = {
  origin: process.env.NODE_ENV === 'production'
    ? process.env.FRONTEND_URL || 'http://localhost:5173'
    : ['http://localhost:5173', 'http://127.0.0.1:5173'],
  optionsSuccessStatus: 200,
  credentials: true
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
app.use(compression());
app.use(express.json({ limit: '10mb' })); // Request size limit

// Auth
const { authMiddleware } = require('./lib/auth');
app.use('/api', authMiddleware);

// Routes
app.use('/api/notes', require('./routes/notes'));
app.use('/api/finance', require('./routes/finance'));
app.use('/api/fitness', require('./routes/fitness'));
app.use('/api/meal', require('./routes/meals'));
app.use('/api/pc', require('./routes/pc'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/integrations', require('./routes/integrations'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Backend server running on http://localhost:${PORT}`);
  });
}

module.exports = app;
