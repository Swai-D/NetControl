const express       = require('express');
const { routerCmd } = require('../services/routerAuth');
const router        = express.Router();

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
    console.log('📦 Devices count:', devices.length);
    res.json({ success: true, devices });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 120 — Wi-Fi config
router.get('/wifi', async (req, res) => {
  try { res.json({ success: true, ...await routerCmd(120, req) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 110 — SMS inbox
router.get('/sms', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const data = await routerCmd(110, req, { pageIndex: page, readCount: 20 });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 161 — Band info
router.get('/bands', async (req, res) => {
  try { res.json({ success: true, ...await routerCmd(161, req) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 121 — Save Wi-Fi
router.post('/wifi', async (req, res) => {
  try {
    const { wlan2g_ssid, wlan2g_wpapsk, wlan5g_ssid, wlan5g_wpapsk } = req.body;
    const data = await routerCmd(121, req, { method:'POST', wlan2g_ssid, wlan2g_wpapsk, wlan5g_ssid, wlan5g_wpapsk });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 106 — Block device
router.post('/block-device', async (req, res) => {
  try {
    const { mac, policy } = req.body;
    const data = await routerCmd(106, req, { method:'POST', mac_filter_enable:'1', mac_filter_policy: policy||'0', mac_filter_list: mac });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 141 — Flash IMEI
router.post('/flash-imei', async (req, res) => {
  try {
    const { imei } = req.body;
    if (!imei || imei.length !== 15) return res.status(400).json({ success:false, error:'IMEI lazima iwe tarakimu 15' });
    const data = await routerCmd(141, req, { method:'POST', imei });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 152 — TTL
router.post('/ttl', async (req, res) => {
  try {
    const { ttl_value, enable } = req.body;
    const data = await routerCmd(152, req, { method:'POST', ttl_enable: enable?'1':'0', ttl_value: String(ttl_value||64) });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 134 — Band lock
router.post('/band-lock', async (req, res) => {
  try {
    const { lte_band, nr_band } = req.body;
    const data = await routerCmd(134, req, { method:'POST', ...(lte_band&&{lte_band}), ...(nr_band&&{nr_band}) });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 116 — USSD
router.post('/ussd', async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ success:false, error:'USSD code inahitajika' });
    const data = await routerCmd(116, req, { method:'POST', ussd_string: code });
    res.json({ success:true, response: data.ussd_response||data.message||JSON.stringify(data), ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 111 — Send SMS
router.post('/sms/send', async (req, res) => {
  try {
    const { phone, msg } = req.body;
    if (!phone||!msg) return res.status(400).json({ success:false, error:'Phone na msg inahitajika' });
    const data = await routerCmd(111, req, { method:'POST', phoneNumber: phone, msg });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 112 — Delete SMS
router.post('/sms/delete', async (req, res) => {
  try {
    const { msgId } = req.body;
    const data = await routerCmd(112, req, { method:'POST', msgId: String(msgId) });
    res.json({ success: true, ...data });
  } catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 55 — Reboot
router.post('/reboot', async (req, res) => {
  try { res.json({ success:true, ...await routerCmd(55, req, { method:'POST' }) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

// cmd 137 — Factory reset
router.post('/factory-reset', async (req, res) => {
  try { res.json({ success:true, ...await routerCmd(137, req, { method:'POST' }) }); }
  catch (err) { res.status(502).json({ success: false, error: err.message }); }
});

module.exports = router;
