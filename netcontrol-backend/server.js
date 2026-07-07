process.on('uncaughtException',  err => console.error('💥 UNCAUGHT:', err.stack));
process.on('unhandledRejection', err => console.error('💥 REJECTION:', err?.stack || err));

require('dotenv').config();

const express      = require('express');
const cors         = require('cors');
const cookieParser = require('cookie-parser');
const db           = require('./src/db');

const { requireAuth, handleLogin, handleLogout, handleStatus } = require('./src/middleware/dashboardAuth');
const routerRoutes  = require('./src/routes/router.routes');
const voucherRoutes = require('./src/routes/vouchers.routes');
const aiRoutes      = require('./src/routes/ai.routes');
const { router: developerRoutes, logRequest } = require('./src/routes/developer.routes');
const trafficHistory = require('./src/services/trafficHistory');

const app  = express();
const PORT = process.env.APP_PORT || 3000;

app.use(cors({ origin: process.env.APP_URL || 'http://127.0.0.1:5500', credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Log all API requests
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) {
      logRequest(req.method, req.path, res.statusCode);
    }
  });
  next();
});

// ── Public auth routes ───────────────────────────────────────
app.post('/auth/login',  handleLogin);
app.post('/auth/logout', handleLogout);
app.get('/auth/status',  handleStatus);
app.get('/health', (_req, res) => res.json({ status: 'ok', time: new Date() }));

// ── Protected routes ─────────────────────────────────────────
app.use('/api/router',    requireAuth, routerRoutes);
app.use('/api/developer', requireAuth, developerRoutes);
app.use('/api/vouchers',  requireAuth, voucherRoutes);
app.use('/api/ai',        requireAuth, aiRoutes);

app.get('/api/sessions', requireAuth, (req, res, next) => {
  req.url = '/sessions'; voucherRoutes(req, res, next);
});
app.post('/api/sessions/terminate', requireAuth, (req, res, next) => {
  req.url = '/sessions/terminate'; voucherRoutes(req, res, next);
});

// ── 404 & Error ──────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ success: false, error: `Route ${req.path} haikupatikana` }));
app.use((err, req, res, _next) => { console.error(err.stack); res.status(500).json({ success: false, error: err.message }); });

app.listen(PORT, async () => {
  console.log(`\n🚀 NetControl Backend imewashwa!`);
  console.log(`   URL:    http://localhost:${PORT}`);
  console.log(`   Router: http://${process.env.ROUTER_ADMIN_HOST || '192.168.1.1'}`);
  await db.init();

  // Traffic history — snapshot every 10 min to build real Today/Week/Month
  // stats over time. No-ops silently until someone has logged in at least once.
  setInterval(trafficHistory.recordSnapshot, 10 * 60 * 1000);
  trafficHistory.recordSnapshot();
});