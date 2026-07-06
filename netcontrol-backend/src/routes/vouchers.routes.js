const express = require('express');
const router  = express.Router();
const db = require('../db');
const { routerCmd } = require('../services/routerAuth');
const accessStore = require('../services/hotspotAccessStore');

// ── In-memory fallback state — only used when Postgres is unreachable ──
let vouchersDb = [
  { id:1, code:'NC-500-7X92',  plan_name:'TSh 500 - 24 Hours',  price:500,  duration_hours:24,  created_at:new Date(), expires_at:null, status:'unused', used_by:null },
  { id:2, code:'NC-1000-8Y41', plan_name:'TSh 1,000 - 3 Days',  price:1000, duration_hours:72,  created_at:new Date(), expires_at:null, status:'active', used_by:'AA:BB:CC:DD:EE:FF' },
  { id:3, code:'NC-2000-3Z88', plan_name:'TSh 2,000 - 7 Days',  price:2000, duration_hours:168, created_at:new Date(), expires_at:null, status:'unused', used_by:null },
];
let sessionsDb = [];

// ── Data access helpers — real SQL when db.isAvailable(), else in-memory ──
async function getVouchers() {
  if (db.isAvailable()) { const r = await db.query('SELECT * FROM vouchers ORDER BY id'); return r.rows; }
  return vouchersDb;
}

async function insertVouchers(list) {
  if (db.isAvailable()) {
    for (const v of list) {
      await db.query(
        `INSERT INTO vouchers (code, plan_name, price, duration_hours, status) VALUES ($1,$2,$3,$4,'unused')`,
        [v.code, v.plan_name, v.price, v.duration_hours]
      );
    }
    return getVouchers();
  }
  const base = vouchersDb.length;
  vouchersDb.push(...list.map((v, i) => ({ ...v, id: base + i + 1, created_at: new Date(), expires_at: null, status: 'unused', used_by: null })));
  return vouchersDb;
}

async function deleteVoucherByCode(code) {
  if (db.isAvailable()) { await db.query('DELETE FROM vouchers WHERE code=$1', [code]); return getVouchers(); }
  vouchersDb = vouchersDb.filter(v => v.code !== code);
  return vouchersDb;
}

async function activateVoucher(code, mac, deviceName) {
  if (db.isAvailable()) {
    const vRes = await db.query('SELECT * FROM vouchers WHERE code=$1', [code]);
    const voucher = vRes.rows[0];
    if (!voucher) return { error: 'Voucher haipatikani', status: 404 };
    if (voucher.status !== 'unused') return { error: 'Voucher hii tayari imetumika', status: 400 };

    const expiresAt = new Date(Date.now() + voucher.duration_hours * 3600 * 1000);
    await db.query(`UPDATE vouchers SET status='active', used_by=$1, expires_at=$2 WHERE code=$3`, [mac, expiresAt, code]);
    await db.query(
      `INSERT INTO active_sessions (voucher_code, mac_address, device_name, plan_name, end_time)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (mac_address) DO UPDATE SET voucher_code=$1, device_name=$3, plan_name=$4, end_time=$5, status='active', start_time=CURRENT_TIMESTAMP`,
      [code, mac, deviceName || 'Unknown', voucher.plan_name, expiresAt]
    );
    const sessionRes = await db.query('SELECT * FROM active_sessions WHERE mac_address=$1', [mac]);
    return { voucher: { ...voucher, status: 'active', used_by: mac, expires_at: expiresAt }, session: sessionRes.rows[0] };
  }

  const voucher = vouchersDb.find(v => v.code === code);
  if (!voucher) return { error: 'Voucher haipatikani', status: 404 };
  if (voucher.status !== 'unused') return { error: 'Voucher hii tayari imetumika', status: 400 };
  voucher.status = 'active';
  voucher.used_by = mac;
  voucher.expires_at = new Date(Date.now() + voucher.duration_hours * 3600 * 1000);
  const session = { id: sessionsDb.length + 1, voucher_code: code, mac_address: mac, device_name: deviceName || 'Unknown', plan_name: voucher.plan_name, start_time: new Date(), data_used: '0 MB' };
  sessionsDb.push(session);
  return { voucher, session };
}

async function getSessions() {
  if (db.isAvailable()) { const r = await db.query(`SELECT * FROM active_sessions WHERE status='active' ORDER BY id`); return r.rows; }
  return sessionsDb;
}

async function terminateSessionByMac(mac) {
  if (db.isAvailable()) {
    await db.query(`UPDATE active_sessions SET status='terminated' WHERE mac_address=$1`, [mac]);
    await db.query(`UPDATE vouchers SET status='expired' WHERE used_by=$1 AND status='active'`, [mac]);
    return getSessions();
  }
  sessionsDb = sessionsDb.filter(s => s.mac_address !== mac);
  const voucher = vouchersDb.find(v => v.used_by === mac);
  if (voucher) voucher.status = 'expired';
  return sessionsDb;
}

async function reconcileExpired() {
  if (db.isAvailable()) {
    const r = await db.query(`UPDATE vouchers SET status='expired' WHERE status='active' AND expires_at IS NOT NULL AND expires_at <= NOW() RETURNING used_by`);
    if (r.rows.length) {
      const macs = r.rows.map(row => row.used_by);
      await db.query(`UPDATE active_sessions SET status='terminated' WHERE mac_address = ANY($1::text[])`, [macs]);
      return true;
    }
    return false;
  }
  const now = new Date();
  let changed = false;
  vouchersDb.forEach(v => { if (v.status === 'active' && v.expires_at && new Date(v.expires_at) <= now) { v.status = 'expired'; changed = true; } });
  if (changed) sessionsDb = sessionsDb.filter(s => { const v = vouchersDb.find(v => v.code === s.voucher_code); return v && v.status === 'active'; });
  return changed;
}

async function getCaptiveSettings() {
  if (db.isAvailable()) {
    const r = await db.query('SELECT captive_portal_enabled FROM hotspot_settings WHERE id=1');
    const allowedRes = await db.query('SELECT mac_address FROM always_allowed_macs');
    return { enabled: r.rows[0]?.captive_portal_enabled || false, alwaysAllowed: allowedRes.rows.map(row => row.mac_address) };
  }
  return { enabled: accessStore.isCaptivePortalEnabled(), alwaysAllowed: accessStore.getAlwaysAllowed() };
}

async function setCaptiveEnabled(val) {
  if (db.isAvailable()) await db.query('UPDATE hotspot_settings SET captive_portal_enabled=$1 WHERE id=1', [val]);
  else accessStore.setCaptivePortalEnabled(val);
}

async function addAlwaysAllowedMac(mac) {
  if (db.isAvailable()) await db.query('INSERT INTO always_allowed_macs (mac_address) VALUES ($1) ON CONFLICT DO NOTHING', [mac.toLowerCase()]);
  else accessStore.addAlwaysAllowed(mac);
}

async function removeAlwaysAllowedMac(mac) {
  if (db.isAvailable()) await db.query('DELETE FROM always_allowed_macs WHERE mac_address=$1', [mac.toLowerCase()]);
  else accessStore.removeAlwaysAllowed(mac);
}

// ── Real router enforcement — same as before, now DB-aware ──────
async function syncAccessList(req) {
  const { enabled, alwaysAllowed } = await getCaptiveSettings();
  if (!enabled) return { synced: false, reason: 'Captive portal haijawashwa' };

  const vouchers = await getVouchers();
  const activeMacs = vouchers
    .filter(v => v.status === 'active' && v.used_by && (!v.expires_at || new Date(v.expires_at) > new Date()))
    .map(v => v.used_by);
  const allowList = [...new Set([...alwaysAllowed, ...activeMacs])];

  try {
    const data = await routerCmd(23, req, {
      method: 'POST', mac_filter_enable: '1',
      mac_filter_policy: '1', // ⚠️ GUESS — unconfirmed whitelist value, test before trusting
      mac_filter_list: allowList.join(','),
    });
    return { synced: true, allowList, routerResponse: data };
  } catch (err) {
    return { synced: false, error: err.message };
  }
}

// ── VOUCHERS ────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try { await reconcileExpired(); res.json({ success: true, vouchers: await getVouchers(), storage: db.isAvailable() ? 'postgres' : 'memory' }); }
  catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.post('/generate', async (req, res) => {
  try {
    const { plan_name, price, duration_hours, quantity } = req.body;
    const newVouchers = Array.from({ length: quantity || 1 }, () => ({
      code: `NC-${price}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`,
      plan_name: plan_name || 'Custom Plan', price: price || 500, duration_hours: duration_hours || 24,
    }));
    res.json({ success: true, vouchers: await insertVouchers(newVouchers) });
  } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.post('/delete', async (req, res) => {
  try { res.json({ success: true, vouchers: await deleteVoucherByCode(req.body.code) }); }
  catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.post('/activate', async (req, res) => {
  try {
    const { code, mac_address, device_name } = req.body;
    const result = await activateVoucher(code, mac_address, device_name);
    if (result.error) return res.status(result.status).json({ success: false, error: result.error });
    const sync = await syncAccessList(req);
    res.json({ success: true, voucher: result.voucher, session: result.session, accessSync: sync });
  } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// ── SESSIONS ────────────────────────────────────────────────────
router.get('/sessions', async (req, res) => {
  try { await reconcileExpired(); res.json({ success: true, sessions: await getSessions() }); }
  catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.post('/sessions/terminate', async (req, res) => {
  try {
    const sessions = await terminateSessionByMac(req.body.mac_address);
    const sync = await syncAccessList(req);
    res.json({ success: true, sessions, accessSync: sync });
  } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// ── Captive Portal control ──────────────────────────────────────
router.get('/captive-mode', async (req, res) => {
  try { res.json({ success: true, ...(await getCaptiveSettings()) }); }
  catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.post('/captive-mode', async (req, res) => {
  try {
    const { enable } = req.body;
    await setCaptiveEnabled(enable);
    if (enable) return res.json({ success: true, enabled: true, accessSync: await syncAccessList(req) });

    try {
      await routerCmd(23, req, { method: 'POST', mac_filter_enable: '0', mac_filter_policy: '0', mac_filter_list: '' });
    } catch (err) {
      return res.json({ success: true, enabled: false, warning: `Imezimwa dashboard-ni, lakini router haikujibu vizuri: ${err.message}` });
    }
    res.json({ success: true, enabled: false });
  } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.post('/always-allow', async (req, res) => {
  try {
    const { mac, remove } = req.body;
    if (!mac) return res.status(400).json({ success: false, error: 'MAC inahitajika' });
    if (remove) await removeAlwaysAllowedMac(mac); else await addAlwaysAllowedMac(mac);
    const settings = await getCaptiveSettings();
    const sync = await syncAccessList(req);
    res.json({ success: true, alwaysAllowed: settings.alwaysAllowed, accessSync: sync });
  } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

module.exports = router;