const http   = require('http');
const crypto = require('crypto');

const ROUTER_IP       = process.env.ROUTER_ADMIN_HOST || '192.168.1.1';
const ROUTER_PORT     = parseInt(process.env.ROUTER_ADMIN_PORT || '80');
const ROUTER_USERNAME = process.env.ROUTER_ADMIN_USERNAME || 'admin';

function sha256hex(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

// ── Low-level POST to the router's CGI endpoint. ─────────────
// Body must be raw JSON (not form-urlencoded) — confirmed via DevTools.
function routerPost(payload, sessionId = null) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const headers = {
      'Content-Type':     'application/json; charset=UTF-8',
      'Content-Length':   Buffer.byteLength(body),
      'Accept':           'application/json, text/plain, */*',
      'X-Requested-With': 'XMLHttpRequest',
      'Referer':          `http://${ROUTER_IP}/index.html`,
      'Origin':           `http://${ROUTER_IP}`,
      'Host':             ROUTER_IP,
      'User-Agent':       'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36',
      'Connection':       'keep-alive',
      ...(sessionId ? { 'Cookie': `sessionId=${sessionId}` } : {}),
    };

    const req = http.request({
      hostname: ROUTER_IP,
      port:     ROUTER_PORT,
      path:     '/cgi-bin/http.cgi',
      method:   'POST',
      headers,
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          resolve({ headers: res.headers, status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          reject(new Error(`JSON parse error: ${data.substring(0, 200)}`));
        }
      });
    });

    req.on('error', reject);
    req.setTimeout(8000, () => { req.destroy(); reject(new Error('ETIMEDOUT')); });
    req.write(body);
    req.end();
  });
}

// ── Angalia kama sessionId iliyopo bado ni valid ──────────────
async function isSessionValid(sessionId) {
  try {
    const r = await routerPost({ cmd: 113, method: 'GET', language: 'en', sessionId }, sessionId);
    return r.data?.success === true;
  } catch { return false; }
}

// ── LOGIN — cmd:100, field "passwd" (SHA-256), sessionId ni ──
// token ya nasibu (client-generated) inayotumika pia baadaye —
// router hurudisha sessionId yake mwenyewe endapo login itafanikiwa.
async function loginToRouter(password) {
  const sessionId = crypto.randomBytes(32).toString('hex');
  const payload = {
    cmd: 100,
    method: 'POST',
    sessionId,
    username: ROUTER_USERNAME,
    passwd: sha256hex(password),
    isAutoUpgrade: '1',
    language: 'en',
  };

  console.log('🔐 Trying login (cmd 100)...');
  try {
    const r = await routerPost(payload, sessionId);

    if (r.data?.success === true) {
      const finalSid = r.data?.sessionId || sessionId;
      console.log(`✅ Login imefanikiwa. sessionId: ${finalSid.substring(0, 12)}...`);
      return finalSid;
    }

    console.warn('⚠️  Login imeshindwa:', r.data?.message || JSON.stringify(r.data));
    return null;
  } catch (e) {
    console.error('❌ Login error:', e.message);
    return null;
  }
}

// ── getValidSession: angalia session iliyopo, la sivyo login upya ──
async function getValidSession(password, providedSessionId) {
  if (providedSessionId && providedSessionId.length > 8) {
    const valid = await isSessionValid(providedSessionId);
    if (valid) {
      console.log('✅ Existing sessionId bado valid');
      return providedSessionId;
    }
    console.log('⚠️  SessionId imeisha — login upya...');
  }
  return await loginToRouter(password);
}

// ── routerCmd: inatumika na routes zote (devices, signal, wifi, n.k.) ──
async function routerCmd(cmd, req, extra = {}) {
  const sessionId = req.session?.routerSessionId;
  if (!sessionId) throw new Error('Hauna session ya router. Login tena.');

  const { method = 'GET', ...rest } = extra;
  const payload = { cmd: Number(cmd), method, language: 'en', sessionId, ...rest };

  const r = await routerPost(payload, sessionId);
  if (r.data?.success === false) {
    console.warn(`⚠️  cmd ${cmd} failed:`, r.data?.message || JSON.stringify(r.data).substring(0, 100));
  }
  return r.data;
}

module.exports = { routerCmd, routerPost, getValidSession, loginToRouter, isSessionValid };