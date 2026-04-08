// Load environment variables from .env FIRST — before anything else
require('dotenv').config();

const express      = require('express');
const cors         = require('cors');
const helmet       = require('helmet');
const morgan       = require('morgan');
const rateLimit    = require('express-rate-limit');

const routes       = require('./routes');
const errorHandler = require('./middleware/errorHandler');

const app  = express();
const PORT = process.env.PORT || 5000;

// -----------------------------------------------
// Security
// helmet() adds protective HTTP headers automatically
// (prevents clickjacking, XSS, sniffing, etc.)
// -----------------------------------------------
app.use(helmet());

// -----------------------------------------------
// Rate limiting
// Limits each IP to 100 requests per 15 minutes.
// Helps protect against brute-force attacks.
// -----------------------------------------------
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: { error: 'Too many requests. Please try again in 15 minutes.' },
});
app.use('/v1', limiter);

// -----------------------------------------------
// CORS — Cross-Origin Resource Sharing
// Tells browsers which origins are allowed to call
// this API. Your React Native app is always allowed.
// -----------------------------------------------
app.use(
  cors({
    origin: process.env.CLIENT_URL || '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// -----------------------------------------------
// Body parsing
// Lets Express read JSON from incoming requests
// -----------------------------------------------
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// -----------------------------------------------
// Request logging (development only)
// Logs every request: method, path, status, time
// -----------------------------------------------
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// -----------------------------------------------
// Health check
// Used by Render and monitoring tools to confirm
// the server is alive. Returns a 200 instantly.
// -----------------------------------------------
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    app: 'Patika API',
    environment: process.env.NODE_ENV,
  });
});

// -----------------------------------------------
// API Routes
// All endpoints live under /v1
// -----------------------------------------------
app.use('/v1', routes);

// -----------------------------------------------
// 404 — Unknown routes
// -----------------------------------------------
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found.` });
});

// -----------------------------------------------
// Global error handler — MUST be last
// Catches any error passed to next(error)
// -----------------------------------------------
app.use(errorHandler);

// -----------------------------------------------
// Start the server
// -----------------------------------------------
app.listen(PORT, () => {
  console.log(`\n🚀 Patika API is running`);
  console.log(`   Port        : ${PORT}`);
  console.log(`   Environment : ${process.env.NODE_ENV}`);
  console.log(`   Health      : http://localhost:${PORT}/health\n`);
});
