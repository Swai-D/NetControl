const db = require('../db');
const apiKeyStore = require('./apiKeyStore');
const { routerPost, getValidSession } = require('./routerAuth');

// In-memory fallback (used only when Postgres unavailable)
let snapshotsMem = [];
let lastBytes = null; // { rx, tx } from the previous snapshot — used to compute deltas

// ── Get current cumulative WAN bytes directly, no Express req needed ──
// (background job has no HTTP request context, so it uses the shared
// router session recorded by apiKeyStore on the last dashboard login)
async function fetchCurrentBytes() {
  const shared = apiKeyStore.getSharedRouterSession();
  if (!shared) return null; // nobody has logged in yet this run — skip silently

  let sessionId = shared.routerSessionId;
  let r = await routerPost({ cmd: 133, method: 'GET', language: 'en', sessionId }, sessionId);

  if (r.data?.success === false) {
    const newSid = await getValidSession(shared.password, sessionId);
    if (!newSid) return null;
    apiKeyStore.setSharedRouterSession(newSid, shared.password);
    sessionId = newSid;
    r = await routerPost({ cmd: 133, method: 'GET', language: 'en', sessionId }, sessionId);
  }

  const rx = parseInt(r.data?.wan_rx_bytes || r.data?.netWanRxBytes || 0);
  const tx = parseInt(r.data?.wan_tx_bytes || r.data?.netWanTxBytes || 0);
  if (!rx && !tx) return null;
  return { rx, tx };
}

async function recordSnapshot() {
  try {
    const current = await fetchCurrentBytes();
    if (!current) return;

    let deltaRx = 0, deltaTx = 0;
    if (lastBytes) {
      // Router reboot resets the cumulative counter to a small number —
      // if it went DOWN, treat the new value itself as the delta rather
      // than a (nonsensical negative) subtraction.
      deltaRx = current.rx >= lastBytes.rx ? current.rx - lastBytes.rx : current.rx;
      deltaTx = current.tx >= lastBytes.tx ? current.tx - lastBytes.tx : current.tx;
    }
    lastBytes = current;

    if (db.isAvailable()) {
      await db.query(
        `INSERT INTO traffic_snapshots (rx_bytes, tx_bytes, delta_rx_bytes, delta_tx_bytes) VALUES ($1,$2,$3,$4)`,
        [current.rx, current.tx, deltaRx, deltaTx]
      );
    } else {
      snapshotsMem.push({ recorded_at: new Date(), delta_rx_bytes: deltaRx, delta_tx_bytes: deltaTx });
      const cap = 30 * 24 * 6; // ~30 days at one snapshot per 10 min
      if (snapshotsMem.length > cap) snapshotsMem.shift();
    }
  } catch (err) {
    console.warn('⚠️  Traffic snapshot imeshindwa:', err.message);
  }
}

function startOfDay(d)   { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function startOfWeek(d)  { const x = startOfDay(d); const day = x.getDay(); const diff = (day === 0 ? 6 : day - 1); x.setDate(x.getDate() - diff); return x; }
function startOfMonth(d) { const x = startOfDay(d); x.setDate(1); return x; }

async function getSummary() {
  const now        = new Date();
  const todayStart = startOfDay(now);
  const weekStart  = startOfWeek(now);
  const monthStart = startOfMonth(now);
  const last30     = new Date(now.getTime() - 30 * 24 * 3600 * 1000);

  let rows;
  if (db.isAvailable()) {
    const r = await db.query(
      `SELECT recorded_at, delta_rx_bytes, delta_tx_bytes FROM traffic_snapshots WHERE recorded_at >= $1 ORDER BY recorded_at ASC`,
      [last30]
    );
    rows = r.rows;
  } else {
    rows = snapshotsMem.filter(s => s.recorded_at >= last30);
  }

  const sumSince = (from) => rows
    .filter(r => new Date(r.recorded_at) >= from)
    .reduce((sum, r) => sum + Number(r.delta_rx_bytes) + Number(r.delta_tx_bytes), 0);

  const todayBytes  = sumSince(todayStart);
  const weekBytes   = sumSince(weekStart);
  const monthBytes  = sumSince(monthStart);
  const last30Bytes = rows.reduce((sum, r) => sum + Number(r.delta_rx_bytes) + Number(r.delta_tx_bytes), 0);

  const byDate = {};
  rows.forEach(r => {
    const key = new Date(r.recorded_at).toISOString().slice(0, 10);
    byDate[key] = (byDate[key] || 0) + Number(r.delta_rx_bytes) + Number(r.delta_tx_bytes);
  });
  let peakDayDate = null, peakBytes = 0;
  Object.entries(byDate).forEach(([date, bytes]) => { if (bytes > peakBytes) { peakBytes = bytes; peakDayDate = date; } });

  const daysTracked = Math.max(1, Object.keys(byDate).length);

  return {
    todayGB:     todayBytes  / 1e9,
    weekGB:      weekBytes   / 1e9,
    monthGB:     monthBytes  / 1e9,
    avgPerDayGB: (weekBytes / 1e9) / Math.min(7, daysTracked),
    peakDayGB:   peakBytes / 1e9,
    peakDayDate,
    last30GB:    last30Bytes / 1e9,
    daysTracked, // how many days of REAL history we actually have so far
  };
}

module.exports = { recordSnapshot, getSummary };