const express = require('express');
const router  = express.Router();

// In-memory DB (replace with pg later)
let vouchersDb = [
  { id:1, code:'NC-500-7X92',  plan_name:'TSh 500 - 24 Hours',  price:500,  duration_hours:24,  created_at:new Date(), expires_at:null, status:'unused', used_by:null },
  { id:2, code:'NC-1000-8Y41', plan_name:'TSh 1,000 - 3 Days',  price:1000, duration_hours:72,  created_at:new Date(), expires_at:null, status:'active', used_by:'AA:BB:CC:DD:EE:FF' },
  { id:3, code:'NC-2000-3Z88', plan_name:'TSh 2,000 - 7 Days',  price:2000, duration_hours:168, created_at:new Date(), expires_at:null, status:'unused', used_by:null },
];

let sessionsDb = [];

// ── VOUCHERS ────────────────────────────────────────────────────
router.get('/', (req, res) => {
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

router.post('/activate', (req, res) => {
  const { code, mac_address, device_name } = req.body;
  const voucher = vouchersDb.find(v => v.code === code);
  if (!voucher) return res.status(404).json({ success:false, error:'Voucher haipatikani' });
  if (voucher.status !== 'unused') return res.status(400).json({ success:false, error:'Voucher hii tayari imetumika' });

  voucher.status   = 'active';
  voucher.used_by  = mac_address;
  voucher.expires_at = new Date(Date.now() + voucher.duration_hours * 3600 * 1000);

  const session = { id: sessionsDb.length + 1, voucher_code: code, mac_address, device_name: device_name || 'Unknown', plan_name: voucher.plan_name, start_time: new Date(), data_used: '0 MB' };
  sessionsDb.push(session);

  res.json({ success:true, session, voucher });
});

// ── SESSIONS ────────────────────────────────────────────────────
router.get('/sessions', (req, res) => {
  res.json({ success:true, sessions: sessionsDb });
});

router.post('/sessions/terminate', (req, res) => {
  const { mac_address } = req.body;
  sessionsDb = sessionsDb.filter(s => s.mac_address !== mac_address);
  const voucher = vouchersDb.find(v => v.used_by === mac_address);
  if (voucher) { voucher.status = 'expired'; }
  res.json({ success:true, sessions: sessionsDb });
});

module.exports = router;
