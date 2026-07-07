const crypto  = require('crypto');
const { getValidSession } = require('../services/routerAuth');
const apiKeyStore = require('../services/apiKeyStore');

const SESSION_SECRET      = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000; // 8 hrs

const sessions          = new Map(); // token → { expiry, routerSessionId }
const routerSessionStore = new Map(); // token → { sessionId, password }

// ── Token helpers ────────────────────────────────────────────
function createToken() {
  const rand = crypto.randomBytes(32).toString('hex');
  const sig  = crypto.createHmac('sha256', SESSION_SECRET).update(rand).digest('hex');
  return `${rand}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return false;
  const [rand, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(rand).digest('hex');
  if (sig !== expected) return false;
  const session = sessions.get(token);
  if (!session || Date.now() > session.expiry) { sessions.delete(token); return false; }
  return true;
}

function extractToken(req) {
  const auth = req.headers['authorization'];
  if (auth?.startsWith('Bearer ')) return auth.slice(7);
  return req.cookies?.dashboard_session || null;
}

// ── Middleware ───────────────────────────────────────────────
function requireAuth(req, res, next) {
  // Bearer token could be the Developer API key instead of a dashboard session —
  // check that first since it's now a real, functional auth path.
  const auth = req.headers['authorization'];
  const bearer = auth?.startsWith('Bearer ') ? auth.slice(7) : null;

  if (bearer && apiKeyStore.isValidApiKey(bearer)) {
    const shared = apiKeyStore.getSharedRouterSession();
    if (!shared) {
      return res.status(401).json({ success: false, error: 'API key ni sahihi, lakini hakuna router session bado. Login kwenye dashboard kwanza.' });
    }
    req.session = { routerSessionId: shared.routerSessionId };
    req.refreshRouterSession = async () => {
      const newSid = await getValidSession(shared.password, shared.routerSessionId);
      if (newSid) {
        shared.routerSessionId = newSid;
        req.session.routerSessionId = newSid;
        apiKeyStore.setSharedRouterSession(newSid, shared.password);
        return true;
      }
      return false;
    };
    return next();
  }

  const token = extractToken(req);
  if (!verifyToken(token)) {
    return res.status(401).json({ success: false, error: 'Unauthenticated. Login tena.' });
  }
  const session = sessions.get(token);
  req.session = session;

  // Auto-refresh router session kama imekwisha
  req.refreshRouterSession = async () => {
    const store = routerSessionStore.get(token);
    if (!store) return false;
    const newSid = await getValidSession(store.password, store.sessionId);
    if (newSid) {
      session.routerSessionId = newSid;
      store.sessionId = newSid;
      apiKeyStore.setSharedRouterSession(newSid, store.password);
      console.log('🔄 Router session imesasishwa automatically');
      return true;
    }
    return false;
  };

  next();
}

// ── Login handler ────────────────────────────────────────────
async function handleLogin(req, res) {
  const { password, routerSessionId } = req.body || {};
  if (!password) return res.status(400).json({ success: false, error: 'Password inahitajika' });

  try {
    const sessionId = await getValidSession(password, routerSessionId);

    if (!sessionId) {
      return res.status(401).json({
        success: false,
        error: 'Imeshindwa kupata session ya router. Angalia IP na password.'
      });
    }

    const token = createToken();
    sessions.set(token, { expiry: Date.now() + SESSION_DURATION_MS, routerSessionId: sessionId });
    routerSessionStore.set(token, { sessionId, password });
    apiKeyStore.setSharedRouterSession(sessionId, password);
    require('../services/trafficHistory').recordSnapshot(); // early first data point, not stuck waiting up to 10 min

    res.cookie('dashboard_session', token, {
      httpOnly: true,
      maxAge:   SESSION_DURATION_MS,
      sameSite: 'lax',
      path:     '/',
    });

    return res.json({
      success: true,
      message: 'Login imefanikiwa!',
      token,
      sessionId, // ← inasaidia debugging
    });

  } catch (err) {
    console.error('❌ Login error:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
}

// ── Logout ───────────────────────────────────────────────────
function handleLogout(req, res) {
  const token = extractToken(req);
  if (token) { sessions.delete(token); routerSessionStore.delete(token); }
  res.clearCookie('dashboard_session');
  return res.json({ success: true });
}

// ── Status ───────────────────────────────────────────────────
function handleStatus(req, res) {
  const token = extractToken(req);
  return res.json({ authenticated: verifyToken(token) });
}

module.exports = { requireAuth, handleLogin, handleLogout, handleStatus };