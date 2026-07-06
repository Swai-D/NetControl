const express = require('express');
const router  = express.Router();
const { routerCmd } = require('../services/routerAuth');
const accessStore = require('../services/hotspotAccessStore');

// In-memory DB (real feature flagged separately: persistence via Postgres —
// db.sql schema already exists, just not connected yet)
let vouchersDb = [
  { id:1, code:'NC-500-7X92',  plan_name:'TSh 500 - 24 Hours',  price:500,  duration_hours:24,  created_at:new Date(), expires_at:null, status:'unused', used_by:null },
  { id:2, code:'NC-1000-8Y41', plan_name:'TSh 1,000 - 3 Days',  price:1000, duration_hours:72,  created_at:new Date(), expires_at:null, status:'active', used_by:'AA:BB:CC:DD:EE:FF' },
  { id:3, code:'NC-2000-3Z88', plan_name:'TSh 2,000 - 7 Days',  price:2000, duration_hours:168, created_at:new Date(), expires_at:null, status:'unused', used_by:null },
];

let sessionsDb = [];

// ── Real enforcement — syncs the router's MAC filter to match currently ──
// active (non-expired) vouchers + always-allowed admin devices. ⚠️ Policy
// value for "whitelist mode" on cmd 23 is UNCONFIRMED — test carefully on
// a spare device before relying on this, since a wrong value could either
// leave the network open or lock out legitimate devices including yours.
async function syncAccessList(req) {
  if (!accessStore.isCaptivePortalEnabled()) return { synced: false, reason: 'Captive portal haijawashwa' };

  const activeMacs = vouchersDb
    .filter(v => v.status === 'active' && v.used_by && (!v.expires_at || new Date(v.expires_at) > new Date()))
    .map(v => v.used_by);
  const allowList = [...new Set([...accessStore.getAlwaysAllowed(), ...activeMacs])];

  try {
    const data = await routerCmd(23, req, {
      method: 'POST',
      mac_filter_enable: '1',
      mac_filter_policy: '1', // ⚠️ GUESS: assumed "1" = whitelist/allow mode. VERIFY before trusting.
      mac_filter_list: allowList.join(','),
    });
    return { synced: true, allowList, routerResponse: data };
  } catch (err) {
    return { synced: false, error: err.message };
  }
}

// Called on any voucher activation/expiry/termination change
async function reconcileExpired(req) {
  const now = new Date();
  let changed = false;
  vouchersDb.forEach(v => {
    if (v.status === 'active' && v.expires_at && new Date(v.expires_at) <= now) {
      v.status = 'expired';
      changed = true;
    }
  });
  if (changed) {
    sessionsDb = sessionsDb.filter(s => {
      const v = vouchersDb.find(v => v.code === s.voucher_code);
      return v && v.status === 'active';
    });
    if (req) await syncAccessList(req);
  }
  return changed;
}

// ── VOUCHERS ────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  await reconcileExpired(req);
  res.json({ success:true, vouchers: vouchersDb });
});

router.post('/generate', (req, res) => {
  const { plan_name, price, duration_hours, quantity } = req.body;
  const newVouchers = Array.from({ length: quantity || 1 }, (_, i) => ({
    id:            vouchersDb.length + i + 1,
    code:          `NC-${price}-${Math.random().toString(36).substr(2,4).toUpperCase()}`,
    plan_name:     plan_name || 'Custom Plan',
    price:         price || 500,
    duration_hours: duration_hours || 24,
    created_at:    new Date(),
    expires_at:    null,
    status:        'unused',
    used_by:       null,
  }));
  vouchersDb.push(...newVouchers);
  res.json({ success:true, vouchers: vouchersDb });
});

router.post('/delete', (req, res) => {
  const { code } = req.body;
  vouchersDb = vouchersDb.filter(v => v.code !== code);
  res.json({ success:true, vouchers: vouchersDb });
});

router.post('/activate', async (req, res) => {
  const { code, mac_address, device_name } = req.body;
  const voucher = vouchersDb.find(v => v.code === code);
  if (!voucher) return res.status(404).json({ success:false, error:'Voucher haipatikani' });
  if (voucher.status !== 'unused') return res.status(400).json({ success:false, error:'Voucher hii tayari imetumika' });

  voucher.status   = 'active';
  voucher.used_by  = mac_address;
  voucher.expires_at = new Date(Date.now() + voucher.duration_hours * 3600 * 1000);

  const session = { id: sessionsDb.length + 1, voucher_code: code, mac_address, device_name: device_name || 'Unknown', plan_name: voucher.plan_name, start_time: new Date(), data_used: '0 MB' };
  sessionsDb.push(session);

  const sync = await syncAccessList(req);
  res.json({ success:true, session, voucher, accessSync: sync });
});

// ── SESSIONS ────────────────────────────────────────────────────
router.get('/sessions', async (req, res) => {
  await reconcileExpired(req);
  res.json({ success:true, sessions: sessionsDb });
});

router.post('/sessions/terminate', async (req, res) => {
  const { mac_address } = req.body;
  sessionsDb = sessionsDb.filter(s => s.mac_address !== mac_address);
  const voucher = vouchersDb.find(v => v.used_by === mac_address);
  if (voucher) { voucher.status = 'expired'; }
  const sync = await syncAccessList(req);
  res.json({ success:true, sessions: sessionsDb, accessSync: sync });
});

// ── Captive Portal control ──────────────────────────────────────
router.get('/captive-mode', (req, res) => {
  res.json({ success: true, enabled: accessStore.isCaptivePortalEnabled(), alwaysAllowed: accessStore.getAlwaysAllowed() });
});

router.post('/captive-mode', async (req, res) => {
  const { enable } = req.body;
  accessStore.setCaptivePortalEnabled(enable);

  if (enable) {
    const sync = await syncAccessList(req);
    return res.json({ success: true, enabled: true, accessSync: sync });
  }

  // Disabling — restore router to open/normal mode (best-effort guess:
  // policy '0' = normal/blacklist mode, empty list = nothing blocked)
  try {
    await routerCmd(23, req, { method: 'POST', mac_filter_enable: '0', mac_filter_policy: '0', mac_filter_list: '' });
  } catch (err) {
    return res.json({ success: true, enabled: false, warning: `Imezimwa upande wa dashboard, lakini router haikujibu vizuri: ${err.message}` });
  }
  res.json({ success: true, enabled: false });
});

router.post('/always-allow', async (req, res) => {
  const { mac, remove } = req.body;
  if (!mac) return res.status(400).json({ success: false, error: 'MAC inahitajika' });
  if (remove) accessStore.removeAlwaysAllowed(mac);
  else accessStore.addAlwaysAllowed(mac);
  const sync = await syncAccessList(req);
  res.json({ success: true, alwaysAllowed: accessStore.getAlwaysAllowed(), accessSync: sync });
});

module.exports = router;