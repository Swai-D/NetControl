const express = require('express');
const http    = require('http');
const apiKeyStore = require('../services/apiKeyStore');
const router  = express.Router();

// ── In-memory store ──────────────────────────────────────────
let webhookUrl     = '';
let webhookHealth  = { status: 'unconfigured', lastPing: null, lastCode: null };
const requestLog   = [];

// Log middleware — intercept all API requests
function logRequest(method, path, status) {
  requestLog.unshift({
    method, path, status,
    time: new Date().toLocaleTimeString('en-TZ', { hour12: false })
  });
  if (requestLog.length > 50) requestLog.pop();
}

// ── API Key — now a REAL functional key, checked in dashboardAuth's ──
// requireAuth middleware, not just cosmetic.
router.get('/apikey', (req, res) => {
  res.json({ success: true, apiKey: apiKeyStore.getApiKey() });
});

router.post('/apikey/regenerate', (req, res) => {
  const newKey = apiKeyStore.regenerateApiKey();
  console.log('🔑 API Key imebadilishwa');
  res.json({ success: true, apiKey: newKey });
});

// ── Webhook ──────────────────────────────────────────────────
router.get('/webhook', (req, res) => {
  res.json({ success: true, url: webhookUrl, health: webhookHealth });
});

router.post('/webhook/save', (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ success: false, error: 'URL inahitajika' });
  webhookUrl = url;
  webhookHealth = { status: 'saved', lastPing: null, lastCode: null };
  console.log('🔗 Webhook URL imehifadhiwa:', url);
  res.json({ success: true, url: webhookUrl });
});

router.post('/webhook/test', async (req, res) => {
  if (!webhookUrl) return res.status(400).json({ success: false, error: 'Weka webhook URL kwanza' });

  try {
    const payload = JSON.stringify({
      event:     'test',
      source:    'NetControl Dashboard',
      router_ip: '192.168.1.1',
      timestamp: new Date().toISOString(),
      data:      { network: '5G(NSA)', signal: 'RSRP -105 dBm' }
    });

    // Simple HTTP POST to webhook
    const url   = new URL(webhookUrl);
    const proto = url.protocol === 'https:' ? require('https') : http;

    const result = await new Promise((resolve, reject) => {
      const httpReq = proto.request({
        hostname: url.hostname, port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: url.pathname + url.search, method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
      }, (r) => {
        let d = '';
        r.on('data', c => d += c);
        r.on('end', () => resolve({ statusCode: r.statusCode, body: d }));
      });
      httpReq.on('error', reject);
      httpReq.setTimeout(5000, () => { httpReq.destroy(); reject(new Error('timeout')); });
      httpReq.write(payload);
      httpReq.end();
    });

    webhookHealth = {
      status:   result.statusCode < 300 ? 'online' : 'error',
      lastPing: new Date().toLocaleTimeString('en-TZ', { hour12: false }),
      lastCode: `${result.statusCode} ${result.statusCode < 300 ? 'OK' : 'Error'}`
    };

    res.json({ success: true, statusCode: result.statusCode, health: webhookHealth });
  } catch (err) {
    webhookHealth = { status: 'offline', lastPing: new Date().toLocaleTimeString(), lastCode: err.message };
    res.json({ success: false, error: err.message, health: webhookHealth });
  }
});

// ── Request Log ──────────────────────────────────────────────
router.get('/logs', (req, res) => {
  res.json({ success: true, logs: requestLog, count: requestLog.length });
});

// ── API Docs content ─────────────────────────────────────────
function buildApiDocs() {
  const key = apiKeyStore.getApiKey();
  return {
  status: `# GET /api/router/status
curl -X GET "http://localhost:3000/api/router/status" \\
  -H "Authorization: Bearer ${key}"

# Response:
{
  "success": true,
  "network_operator": "Airtel Tanzania",
  "network_type_str": "5G(NSA)",
  "signal_lvl": "4",
  "network_status": "1",
  "uptime": "372600",
  "sim_status": "1",
  "roam_status": "0"
}`,

  signal: `# GET /api/router/signal
curl -X GET "http://localhost:3000/api/router/signal" \\
  -H "Authorization: Bearer ${key}"

# Response:
{
  "success": true,
  "RSRP": "-105", "RSRP_5G": "-100",
  "SINR": "6",    "SINR_5G": "16",
  "RSRQ": "-9",   "RSRQ_5G": "-1",
  "CELL_ID": "0043991F",
  "currentband": "7", "currentband_5g": "78",
  "wan_ip": "10.1.28.139",
  "wan_rx_bytes": "96973542244",
  "netWanRxRate": "1050", "netWanTxRate": "67"
}`,

  devices: `# GET /api/router/devices
curl -X GET "http://localhost:3000/api/router/devices" \\
  -H "Authorization: Bearer ${key}"

# Response:
{
  "success": true,
  "devices": [
    {
      "mac": "a6:f3:d0:b5:d2:23",
      "ip": "192.168.1.130",
      "hostname": "Galaxy-S10",
      "interface": "wlan",
      "expires": "1782330341",
      "flow": "0"
    }
  ]
}`,

  sms: `# POST /api/router/sms/send
curl -X POST "http://localhost:3000/api/router/sms/send" \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{"phone": "0712345678", "msg": "Hello from NetControl"}'

# GET SMS Inbox (cmd 12)
curl -X GET "http://localhost:3000/api/router/sms" \\
  -H "Authorization: Bearer ${key}"

# Delete SMS (cmd 14)
curl -X POST "http://localhost:3000/api/router/sms/delete" \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{"msgId": "3"}'`,

  wifi: `# GET /api/router/wifi — 2.4G + 5G info (cmd 209/210)
curl -X GET "http://localhost:3000/api/router/wifi" \\
  -H "Authorization: Bearer ${key}"

# POST /api/router/wifi — save (cmd 2 for 2.4G, cmd 211 for 5G)
curl -X POST "http://localhost:3000/api/router/wifi" \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{"wlan2g_ssid":"MyWifi","wlan2g_wpapsk":"pass1234"}'`,

  system: `# GET /api/router/system/cpu (cmd 1015)
curl -X GET "http://localhost:3000/api/router/system/cpu" \\
  -H "Authorization: Bearer ${key}"

# GET /api/router/system/temperature (cmd 1016)
curl -X GET "http://localhost:3000/api/router/system/temperature" \\
  -H "Authorization: Bearer ${key}"`,

  network: `# GET/POST /api/router/network-mode (cmd 218)
# mode: 1=Auto 2=4G-only 3=3G-only 4=2G-only 5=5G-only
curl -X POST "http://localhost:3000/api/router/network-mode" \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{"mode": 2}'`,

  ussd: `# POST /api/router/ussd (cmd 350)
curl -X POST "http://localhost:3000/api/router/ussd" \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{"code": "*149*01#"}'`,
  };
}

router.get('/docs/:endpoint', (req, res) => {
  const docs = buildApiDocs();
  const doc = docs[req.params.endpoint];
  if (!doc) return res.status(404).json({ success: false, error: 'Docs haipatikani' });
  res.json({ success: true, content: doc });
});

module.exports = { router, logRequest };