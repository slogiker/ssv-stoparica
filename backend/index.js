require('dotenv').config();
const express = require('express');
const cors = require('cors');

// Fail fast - without JWT_SECRET every token would be signed with undefined,
// which jsonwebtoken silently coerces to the string "undefined".
if (!process.env.JWT_SECRET) {
  console.error('[fatal] JWT_SECRET environment variable is not set. Refusing to start.');
  process.exit(1);
}

const rateLimit = require('express-rate-limit');
const { requireAuth, requireAdmin } = require('./middleware');
const authRoutes = require('./routes/auth');
const runsRoutes = require('./routes/runs');
const devicesRoutes = require('./routes/devices');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 4827;

// Trust the first proxy (Nginx) for express-rate-limit to correctly identify IPs
app.set('trust proxy', 1);

// CORS: allow only the production origin (or any origin in local dev).
// In production this runs behind nginx on the same origin - CORS headers
// are only relevant if the API is ever called cross-origin (e.g. mobile app).
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
app.use(cors(CORS_ORIGIN === '*' ? undefined : { origin: CORS_ORIGIN }));

// Limit request body to 10 kB - these endpoints have very small payloads.
app.use(express.json({ limit: '10kb' }));

// Rate-limit auth endpoints: configurable, default 30 attempts per IP per 5-minute window.
// Prevents brute-force against login and registration spam.
const authMax = parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || 30;
const authLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: authMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: { napaka: 'Preveč poskusov. Počakajte 5 minut in poskusite znova.' },
});
app.use('/api/auth/login',    authLimiter);
app.use('/api/auth/register', authLimiter);

app.get('/api/health', (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.json({ ok: true });
});

app.use('/api/auth', authRoutes);
app.use('/api/pause-cues', require('./routes/audio-presets'));
app.use('/api/runs', requireAuth, runsRoutes);
app.use('/api/devices', requireAuth, devicesRoutes);
app.use('/api/admin', requireAdmin, adminRoutes);
app.use('/api', (req, res) => res.status(404).json({ napaka: 'Pot API ne obstaja.' }));

// Global error handler - always returns JSON (must be last app.use)
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.type === 'entity.parse.failed' ? 400 : (err.status || err.statusCode || 500);
  if (status >= 500) console.error(err.stack || err.message);
  const message = {
    400: 'Neveljavna zahteva.',
    413: 'Zahteva je prevelika.',
    415: 'Oblika zahteve ni podprta.',
  }[status] || 'Interna napaka strežnika.';
  res.status(status).json({ napaka: message });
});

const { seedDemo } = require('./seed-demo');
seedDemo(require('./db')).then(() => {
  const server = app.listen(PORT, process.env.HOST, () => {
    console.log(`SSV Stoparica backend running on port ${PORT}`);
  });
  server.on('error', error => {
    console.error('[fatal] Backend listener:', error.message);
    process.exitCode = 1;
  });
}).catch(error => {
  console.error('[fatal] Account provisioning failed:', error.message);
  process.exitCode = 1;
});
