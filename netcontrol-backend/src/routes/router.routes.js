const express       = require('express');
const { routerCmd } = require('../services/routerAuth');
const { pingHost }  = require('../services/pingService');
const deviceStore   = require('../services/deviceStore');
const router        = express.Router();

// ── Raw CMD Runner — send ANY cmd number directly to the router. ──
// This is the fast path for discovering real fields instead of guessing
// via F12/DevTools or third-party AI reconstructions — it hits the live
// router through our already-authenticated session and returns the exact
// raw response, every time.
router.post('/raw', async (req, res) => {
  const { cmd, method, params } = req.body;
  if (cmd === undefined || cmd === null || cmd === '') {
    return res.status(400).json({ success: false, error: 'cmd inahitajika' });
  }
  try {
    const data = await routerCmd(Number(cmd), req, { method: method || 'GET', ...(params || {}) });
    res.json(data);
  } catch (err) {
    res.status(502).json({ success: false, error: err.message });
  }
});

// ── Real ping — server-to-internet latency, no router cmd needed ──
const PING_TARGETS = [
  { id: 'ping-google',  label: 'Google',      host: '8.8.8.8' },
  { id: 'ping-cf',      label: 'Cloudflare',  host: '1.1.1.1' },
  { id: 'ping-wa',      label: 'WhatsApp',    host: 'web.whatsapp.com' },
  { id: 'ping-airtel',  label: 'Airtel TZ',   host: 'airtel.co.tz' },
];

router.get('/ping/all', async (req, res) => {
  try {
    const results = await Promise.all(PING_TARGETS.map(async t => ({ ...t, ...(await pingHost(t.host)) })));
    res.json({ success: true, results });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

router.get('/ping', async (req, res) => {
  try {
    const host = req.query.host || '8.8.8.8';
    const result = await pingHost(host);
    res.json({ success: true, ...result });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});


// cmd 113 — Network status
router.get('/status', async (req, res) => {
  try { res.json({ success: true, ...await routerCmd(113, req) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 133 — Full signal + WAN + traffic
router.get('/signal', async (req, res) => {
  try {
    const data = await routerCmd(133, req);
    // Debug: angalia speed fields
    console.log('📡 Signal fields: wan_rx_bytes=', data.wan_rx_bytes, 'netWanRxRate=', data.netWanRxRate, 'netWanTxRate=', data.netWanTxRate);
    res.json({ success: true, ...data });
  }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 337 — Monthly data quota/usage (TRAFFIC_LIMIT_SETTING), confirmed real —
// this is the SIM's actual monthly plan limit + usage, not per-device.
router.get('/data-quota', async (req, res) => {
  try {
    const data = await routerCmd(337, req);
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// WAN IP geolocation — uses a free public API (no key needed) against the
// router's real WAN IP. Not a router cmd at all, purely informational.
router.get('/geolocation', async (req, res) => {
  try {
    const signal = await routerCmd(133, req);
    const wanIp = signal.wan_ip;
    if (!wanIp) return res.json({ success: false, error: 'WAN IP haipatikani' });

    const http = require('http');
    const geoData = await new Promise((resolve, reject) => {
      http.get(`http://ip-api.com/json/${wanIp}?fields=status,message,country,regionName,city,isp,org,as,query`, (r) => {
        let body = '';
        r.on('data', c => body += c);
        r.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
      }).on('error', reject);
    });

    if (geoData.status !== 'success') return res.json({ success: false, error: geoData.message || 'Geolocation lookup failed' });
    res.json({
      success: true,
      ip: geoData.query,
      region: `${geoData.city}, ${geoData.country}`,
      isp: geoData.isp,
      asn: geoData.as,
    });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 223 — Connected devices (auto-retry on NO_AUTH)
router.get('/devices', async (req, res) => {
  try {
    let data = await routerCmd(223, req);

    // Kama NO_AUTH, jaribu refresh session kisha retry
    if (data.success === false && data.message === 'NO_AUTH') {
      console.log('🔄 cmd 223 NO_AUTH — jaribu refresh session...');
      if (req.refreshRouterSession) {
        const refreshed = await req.refreshRouterSession();
        if (refreshed) {
          data = await routerCmd(223, req);
          console.log('📦 Baada ya refresh:', data.success ? 'SUCCESS' : data.message);
        }
      }
    }

    const devices = data.dhcp_list_info || data.dhcp_list || data.device_list || data.clients || [];

    // cmd 224/225 — real per-device WiFi signal (RSSI), confirmed via live test.
    // Merge into the device list by MAC. Wired devices simply won't have a match.
    try {
      const [w24, w5g] = await Promise.all([routerCmd(224, req), routerCmd(225, req)]);
      const wifiClients = [
        ...(Array.isArray(w24?.wlan24g_wifi_info) ? w24.wlan24g_wifi_info : []),
        ...(Array.isArray(w5g?.wlan5g_wifi_info) ? w5g.wlan5g_wifi_info : []),
      ];
      const rssiByMac = new Map(wifiClients.map(c => [(c.mac || '').toLowerCase(), c.rssi]));
      devices.forEach(d => {
        const rssi = rssiByMac.get((d.mac || '').toLowerCase());
        if (rssi !== undefined) d.rssi = rssi;
      });
    } catch (e) {
      console.warn('⚠️  Signal merge (cmd 224/225) failed, devices bado zitaonyeshwa bila signal:', e.message);
    }

    console.log('📦 Devices count:', devices.length);
    res.json({ success: true, devices });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 209/210 — Wi-Fi info (2.4G + 5G)
router.get('/wifi', async (req, res) => {
  try {
    const [w24, w5g] = await Promise.all([routerCmd(209, req), routerCmd(210, req)]);
    res.json({ success: true, ...w24, ...w5g });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 12 — SMS inbox (SMS_INFO)
router.get('/sms', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const data = await routerCmd(12, req, { pageIndex: page, readCount: 20 });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 157 — Get supported bands (GET_SUPPORT_BANDS)
router.get('/bands', async (req, res) => {
  try { res.json({ success: true, ...await routerCmd(157, req) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 2 (2.4G) / cmd 211 (5G) — Save Wi-Fi (WIRELESS_CONFIG / WIRELESS5G_CONFIG)
router.post('/wifi', async (req, res) => {
  try {
    const { wlan2g_ssid, wlan2g_wpapsk, wlan5g_ssid, wlan5g_wpapsk } = req.body;
    const results = {};
    if (wlan2g_ssid || wlan2g_wpapsk) {
      results.wifi24g = await routerCmd(2, req, { method:'POST', wlan2g_ssid, wlan2g_wpapsk });
    }
    if (wlan5g_ssid || wlan5g_wpapsk) {
      results.wifi5g = await routerCmd(211, req, { method:'POST', wlan5g_ssid, wlan5g_wpapsk });
    }
    res.json({ success: true, ...results });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 23 — Block device (MAC_FILTER)
router.post('/block-device', async (req, res) => {
  try {
    const { mac, policy } = req.body;
    const data = await routerCmd(23, req, { method:'POST', mac_filter_enable:'1', mac_filter_policy: policy||'0', mac_filter_list: mac });
    if (data.success !== false) deviceStore.markBlocked(mac);
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// Unblock — same MAC_FILTER cmd, just remove from local tracking.
// (No confirmed "remove single MAC from filter" payload yet — this clears
// our local "blocked" flag so the UI reflects it; router-side filter list
// itself may need manual clearing until we confirm the removal payload.)
router.post('/unblock-device', async (req, res) => {
  const { mac } = req.body;
  deviceStore.markUnblocked(mac);
  res.json({ success: true });
});

router.get('/blocked-devices', (req, res) => {
  res.json({ success: true, blocked: deviceStore.getAllBlocked() });
});

// ── Device nicknames — local, not a router feature ────────────
router.get('/device-nicknames', (req, res) => {
  res.json({ success: true, nicknames: deviceStore.getAllNicknames() });
});
router.post('/device-nickname', (req, res) => {
  const { mac, nickname } = req.body;
  if (!mac) return res.status(400).json({ success: false, error: 'MAC inahitajika' });
  deviceStore.setNickname(mac, nickname || '');
  res.json({ success: true });
});

// ⚠️ Flash IMEI — NOT documented in the cmd reference. No confirmed cmd number.
// Leaving disabled until we have a real one — calling an unknown cmd here would
// silently hit the wrong endpoint like the old login code did.
router.post('/flash-imei', async (req, res) => {
  res.status(501).json({ success:false, error:'IMEI flash cmd haijathibitishwa bado — angalia na Davy kwa cmd sahihi.' });
});

// ⚠️ TTL — NOT documented in the cmd reference either. Same situation.
router.post('/ttl', async (req, res) => {
  res.status(501).json({ success:false, error:'TTL cmd haijathibitishwa bado — angalia na Davy kwa cmd sahihi.' });
});

// cmd 161 — Band/frequency lock (LOCK_BAND)
router.post('/band-lock', async (req, res) => {
  try {
    const { lte_band, nr_band } = req.body;
    const data = await routerCmd(161, req, { method:'POST', ...(lte_band&&{lte_band}), ...(nr_band&&{nr_band}) });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 350 — USSD (USSD_SEND)
router.post('/ussd', async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ success:false, error:'USSD code inahitajika' });
    const data = await routerCmd(350, req, { method:'POST', ussd_string: code });
    res.json({ success:true, response: data.ussd_response||data.message||JSON.stringify(data), ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 13 — Send SMS (SMS_SEND)
router.post('/sms/send', async (req, res) => {
  try {
    const { phone, msg } = req.body;
    if (!phone||!msg) return res.status(400).json({ success:false, error:'Phone na msg inahitajika' });
    const data = await routerCmd(13, req, { method:'POST', phoneNumber: phone, msg });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 14 — Delete SMS (SMS_DELETE)
router.post('/sms/delete', async (req, res) => {
  try {
    const { msgId } = req.body;
    const data = await routerCmd(14, req, { method:'POST', msgId: String(msgId) });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 99 — Reboot (REBOOT)
router.post('/reboot', async (req, res) => {
  try { res.json({ success:true, ...await routerCmd(99, req, { method:'POST' }) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 112 — Factory reset (RESTORE_DEFAULT)
router.post('/factory-reset', async (req, res) => {
  try { res.json({ success:true, ...await routerCmd(112, req, { method:'POST' }) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 1015 — CPU usage (CPURATIOINFO)
router.get('/system/cpu', async (req, res) => {
  try { res.json({ success: true, ...await routerCmd(1015, req) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 1016 — Temperature (GET_TEMPERATURE_GRAPH_DATA)
router.get('/system/temperature', async (req, res) => {
  try { res.json({ success: true, ...await routerCmd(1016, req) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 218 — Network mode get/set (NETWORKSET_MODE). Values 1–5: Auto/4G/3G/2G/5G-only
router.get('/network-mode', async (req, res) => {
  try { res.json({ success: true, ...await routerCmd(218, req) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});
router.post('/network-mode', async (req, res) => {
  try {
    const { mode } = req.body; // 1-5
    const data = await routerCmd(218, req, { method:'POST', networkMode: String(mode) });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 341 — PCI/Cell lock (PCI_LOCK_ENABLE), cmd 342 — scan available cells (PCI_SCAN)
router.get('/cell-scan', async (req, res) => {
  try { res.json({ success: true, ...await routerCmd(342, req) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});
router.post('/cell-lock', async (req, res) => {
  try {
    const { pci, enable } = req.body;
    const data = await routerCmd(341, req, { method:'POST', pci_lock_enable: enable?'1':'0', ...(pci && { pci }) });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

module.exports = router;