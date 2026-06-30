const http = require('http');
const qs   = require('querystring'); // built-in Node.js

const ROUTER_IP   = process.env.ROUTER_ADMIN_HOST || '192.168.1.1';
const ROUTER_PORT = parseInt(process.env.ROUTER_ADMIN_PORT || '80');

// ── Shared headers — FORM encoded kama browser ───────────────
function makeHeaders(sessionId, contentLength) {
  return {
    'Content-Type':     'application/x-www-form-urlencoded; charset=UTF-8',
    'Content-Length':   contentLength,
    'Accept':           'text/plain, */*; q=0.01',
    'X-Requested-With': 'XMLHttpRequest',
    'Referer':          `http://${ROUTER_IP}/index.html`,
    'Origin':           `http://${ROUTER_IP}`,
    'Host':             ROUTER_IP,
    'User-Agent':       'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36',
    'Connection':       'keep-alive',
    ...(sessionId ? { 'Cookie': `sessionId=${sessionId}` } : {}),
  };
}

// ── Extract sessionId kutoka Set-Cookie header ───────────────
function extractCookieSessionId(headers) {
  const raw = headers?.['set-cookie'];
  if (!raw) return null;
  const cookies = Array.isArray(raw) ? raw : [raw];
  for (const c of cookies) {
    const m = c.match(/sessionId=([^;,\s]+)/i);
    if (m && m[1] && m[1] !== 'deleted' && m[1].length > 8) return m[1];
  }
  return null;
}

// ── Low-level POST — form-urlencoded ─────────────────────────
function routerPost(payload, sessionId = null) {
  return new Promise((resolve, reject) => {
    // Serialize kama form — hii ndiyo router inavyotaka
    const body = qs.stringify(payload);
    const headers = makeHeaders(sessionId, Buffer.byteLength(body));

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

// ── Thibitisha sessionId bado valid ──────────────────────────
async function isSessionValid(sessionId) {
  try {
    const r = await routerPost(
      { cmd: 113, method: 'GET', language: 'en', sessionId },
      sessionId
    );
    return r.data?.success === true;
  } catch { return false; }
}

// ── LOGIN — cmd 80 na password ya base64 ─────────────────────
async function loginToRouter(password) {
  const b64pass = Buffer.from(password).toString('base64');

  // Tumia sessionId yoyote bandia kwanza — router itaunda mpya
  const fakeSession = 'login';

  console.log('🔐 Trying login via cmd 80 (form-urlencoded)...');
  try {
    const r = await routerPost(
      { cmd: 80, method: 'GET', language: 'en', sessionId: fakeSession, password: b64pass },
      fakeSession
    );

    console.log('📨 cmd 80 response body:', JSON.stringify(r.data).substring(0, 300));
    console.log('🍪 cmd 80 set-cookie:', r.headers?.['set-cookie']);

    // SessionId ipo kwenye Set-Cookie header — hii ndiyo tuliyoona kwenye DevTools
    const sid = extractCookieSessionId(r.headers)
      || r.data?.sessionId
      || r.data?.session_id
      || r.data?.sid;

    if (sid) {
      console.log(`✅ SessionId imepatikana: ${sid.substring(0, 12)}...`);
      return sid;
    }

    // Login ilifanikiwa lakini sid haipo wazi
    if (r.data?.success === true) {
      console.warn('⚠️  cmd 80 success lakini Set-Cookie haipo. Response:', r.data);
    } else {
      console.warn('⚠️  cmd 80 failed:', r.data?.message, '| Full:', JSON.stringify(r.data));
    }

  } catch (e) {
    console.error('❌ cmd 80 error:', e.message);
  }

  return null;
}

// ── getValidSession: angalia au fanya login upya ─────────────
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

// ── routerCmd: inatumika na routes ───────────────────────────
function routerCmd(cmd, req, extra = {}) {
  return new Promise((resolve, reject) => {
    const sessionId = req.session?.routerSessionId;
    if (!sessionId) return reject(new Error('Hauna session ya router. Login tena.'));

    const { method = 'GET', ...rest } = extra;

    // Payload kama form fields — form-urlencoded
    const payload = {
      cmd:       Number(cmd),
      method,
      language:  'en',
      sessionId,
      ...rest,
    };

    const body    = qs.stringify(payload);
    const headers = makeHeaders(sessionId, Buffer.byteLength(body));

    const request = http.request({
      hostname: ROUTER_IP,
      port:     ROUTER_PORT,
      path:     '/cgi-bin/http.cgi',
      method:   'POST',
      headers,
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (parsed.success === false) {
            console.warn(`⚠️  cmd ${cmd} failed:`, parsed.message || JSON.stringify(parsed).substring(0, 100));
          }
          resolve(parsed);
        } catch (e) {
          reject(new Error(`Invalid JSON (cmd ${cmd}): ${data.substring(0, 150)}`));
        }
      });
    });

    request.on('error', reject);
    request.setTimeout(8000, () => { request.destroy(); reject(new Error(`Timeout (cmd ${cmd})`)); });
    request.write(body);
    request.end();
  });
}

module.exports = { routerCmd, routerPost, getValidSession, loginToRouter, isSessionValid };
