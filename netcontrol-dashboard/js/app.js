// ═══════════════════════════════════════════════════════════════
// NetControl Premium — Real Data Engine v2
// ═══════════════════════════════════════════════════════════════

const API_BASE = "http://localhost:3000";
let statsInterval = null;

// ── Auth ─────────────────────────────────────────────────────
function getToken() { return localStorage.getItem('nc_token'); }
function setToken(t) { localStorage.setItem('nc_token', t); }
function clearToken() { localStorage.removeItem('nc_token'); }

function apiFetch(path, options = {}) {
    const token = getToken();
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return fetch(`${API_BASE}${path}`, { ...options, headers, credentials: 'include' });
}

// ── Helpers ───────────────────────────────────────────────────
function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
}
function setHTML(id, val) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = val;
}
function setWidth(id, pct) {
    const el = document.getElementById(id);
    if (el) el.style.width = Math.min(100, Math.max(0, pct)) + '%';
}
function setColor(id, color) {
    const el = document.getElementById(id);
    if (el) el.style.color = color;
}

// ── Login Shield ─────────────────────────────────────────────
function hideLoginShield() {
    const s = document.getElementById("login-shield");
    if (s) s.style.setProperty("display", "none", "important");
}
function showLoginShield() {
    const s = document.getElementById("login-shield");
    if (s) s.style.setProperty("display", "flex", "important");
}

// ── Startup ──────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
    const token = getToken();
    if (token) {
        apiFetch('/auth/status')
            .then(r => r.json())
            .then(data => {
                if (data.authenticated) { hideLoginShield(); startTelemetryPolling(); }
                else { clearToken(); showLoginShield(); }
            })
            .catch(() => showLoginShield());
    } else {
        showLoginShield();
    }

    const p = document.getElementById("router-gate-password");
    if (p) p.addEventListener("keypress", e => { if (e.key === "Enter") submitGateLogin(); });

    // Loaded after login only - see startTelemetryPolling()
});

// ── Login ────────────────────────────────────────────────────
async function submitGateLogin() {
    const inp = document.getElementById("router-gate-password");
    const btn = document.getElementById("btn-gate-login");
    if (!inp?.value) { showGateError("Tafadhali ingiza password!"); return; }
    btn.disabled = true; btn.textContent = "⌛ Validating...";
    try {
        // Pata routerSessionId kutoka field kwenye login form
        const routerSessionId = document.getElementById('router-session-id')?.value?.trim() || null;

        const res  = await fetch(`${API_BASE}/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: 'include',
            body: JSON.stringify({ password: inp.value, routerSessionId })
        });
        const data = await res.json();
        if (res.ok && data.success) {
            if (data.token) setToken(data.token);
            hideLoginShield();
            startTelemetryPolling();
        } else {
            showGateError(data.error || "Login imekataliwa.");
            btn.disabled = false; btn.textContent = "⚡ Unlock Interfaces";
        }
    } catch (e) {
        showGateError("Backend haipatikani.");
        btn.disabled = false; btn.textContent = "⚡ Unlock Interfaces";
    }
}

function showGateError(msg) {
    const e = document.getElementById("login-error");
    if (e) { e.textContent = `❌ ${msg}`; e.style.display = "block"; }
    toast(msg, "error");
}

function logoutGate() {
    apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    clearToken();
    if (statsInterval) clearInterval(statsInterval);
    showLoginShield();
    toast("🔒 Session discarded.", "info");
}

// ═══════════════════════════════════════════════════════════════
// 📡 REAL DATA ENGINE
// ═══════════════════════════════════════════════════════════════

function startTelemetryPolling() {
    // Load hotspot data once after login
    loadHotspotVouchers();
    loadHotspotSessions();
    initTrafficChart();
    if (statsInterval) clearInterval(statsInterval);
    fetchAllData();
    statsInterval = setInterval(fetchAllData, 5000);
}

async function fetchAllData() {
    try {
        const [statusRes, signalRes, devicesRes] = await Promise.all([
            apiFetch('/api/router/status'),
            apiFetch('/api/router/signal'),
            apiFetch('/api/router/devices'),
        ]);

        if (statusRes.status === 401) { logoutGate(); return; }

        const [status, signal, devices] = await Promise.all([
            statusRes.json(), signalRes.json(), devicesRes.json()
        ]);

        if (status.success)  updateStatusUI(status);
        if (signal.success)  updateSignalUI(signal);
        if (devices.success) updateDevicesUI(devices.devices || []);

    } catch (err) {
        console.warn("Telemetry error:", err.message);
    }
}

// ── CMD 113: Status ──────────────────────────────────────────
function updateStatusUI(d) {
    // Operator & network mode
    setText('sim-operator',         d.network_operator || '—');
    setText('network-mode-display', d.network_type_str || '—');

    // Uptime: convert seconds → hours & minutes
    const secs = parseInt(d.uptime || 0);
    const hrs  = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    setHTML('uptime-val', `${hrs}<span class="stat-unit">h</span> ${mins}<span class="stat-unit">m</span>`);

    // Online status dot & text
    const online = d.network_status === "1";
    const dot    = document.querySelector(".status-dot");
    const text   = document.querySelector(".status-text");
    if (dot)  { dot.style.background  = online ? "var(--green)" : "var(--red)"; dot.style.boxShadow = `0 0 8px ${online ? "var(--green)" : "var(--red)"}`; }
    if (text) { text.textContent = online ? "Online" : "Offline"; text.style.color = online ? "var(--green)" : "var(--red)"; }

    // SIM roam status
    const simEl = document.getElementById('sim-status');
    if (simEl) { simEl.textContent = d.roam_status === "1" ? "● Roaming" : "● Home"; simEl.style.color = d.roam_status === "1" ? "var(--yellow)" : "var(--green)"; }

    // Signal bars (0–5 scale)
    updateSignalBars(parseInt(d.signal_lvl || 0));

    // Brand header
    const brand = document.querySelector(".brand-model");
    if (brand) brand.textContent = `${d.idu_dev_type || 'ZLT X25'} (Connected)`;
}

// ── CMD 133: Signal + WAN + Traffic ─────────────────────────
function updateSignalUI(d) {
    // Pick 5G values if available, fallback to 4G
    const rsrp = d.RSRP_5G || d.RSRP || '—';
    const sinr = d.SINR_5G || d.SINR || '—';
    const rsrq = d.RSRQ_5G || d.RSRQ || '—';
    const rsrpN = parseInt(rsrp);
    const sinrN = parseInt(sinr);
    const rsrqN = parseInt(rsrq);

    // Dashboard signal readout (rsrp-val, sinr-val, rsrq-val)
    setHTML('rsrp-val', `${rsrp} <span style="font-size:12px;color:var(--muted)">dBm</span>`);
    setHTML('sinr-val', `${sinr} <span style="font-size:12px;color:var(--muted)">dB</span>`);
    setHTML('rsrq-val', `${rsrq} <span style="font-size:12px;color:var(--muted)">dB</span>`);

    // Live signal panel big values
    setHTML('live-rsrp-big', `${rsrp} <span class="stat-unit">dBm</span>`);
    setHTML('live-sinr-big', `${sinr} <span class="stat-unit">dB</span>`);
    setHTML('live-rsrq-big', `${rsrq} <span class="stat-unit">dB</span>`);

    // Signal metrics with color (rsrp-metric, sinr-metric, rsrq-metric, cqi-metric)
    const rsrpColor = rsrpN >= -80 ? 'var(--green)' : rsrpN >= -90 ? 'var(--cyan)' : rsrpN >= -100 ? 'var(--yellow)' : 'var(--red)';
    const sinrColor = sinrN >= 20  ? 'var(--green)' : sinrN >= 10  ? 'var(--cyan)' : sinrN >= 5    ? 'var(--yellow)' : 'var(--red)';
    const rsrqColor = rsrqN >= -10 ? 'var(--green)' : rsrqN >= -15 ? 'var(--yellow)' : 'var(--red)';

    setText('rsrp-metric', `${rsrp} dBm`); setColor('rsrp-metric', rsrpColor);
    setText('sinr-metric', `${sinr} dB`);  setColor('sinr-metric', sinrColor);
    setText('rsrq-metric', `${rsrq} dB`);  setColor('rsrq-metric', rsrqColor);
    setText('cqi-metric',  d.CQI ? `${d.CQI} / 15` : '—'); setColor('cqi-metric', 'var(--green)');

    // Progress bars
    setWidth('rsrp-progress', ((rsrpN + 120) / 60) * 100);
    setWidth('sinr-progress', (sinrN / 30) * 100);
    setWidth('rsrq-progress', ((rsrqN + 20) / 15) * 100);
    setWidth('cqi-progress',  d.CQI ? (parseInt(d.CQI) / 15) * 100 : 0);

    // Cell & band info
    const band4g = d.currentband  ? `B${d.currentband}`  : '—';
    const band5g = d.currentband_5g ? `n${d.currentband_5g}` : '';
    const bandDisplay = band5g ? `${band4g} / ${band5g}` : band4g;

    setText('live-cell-id-big', d.PCI || '—');
    setText('live-earfcn-big',  d.FREQ_5G || d.FREQ || '—');
    setText('live-cqi-big',     d.CQI ? `${d.CQI} / 15` : '—');
    setText('live-band-big',    bandDisplay);
    setText('current-band',     band5g || band4g);

    // Signal quality label on live panel
    const quality = rsrpN >= -80 ? '● Excellent' : rsrpN >= -90 ? '● Good' : rsrpN >= -100 ? '● Fair' : '● Weak';
    const qualityColor = rsrpColor;
    const rsrpCard = document.querySelector('#panel-livesignal .stat-card:first-child .stat-change');
    if (rsrpCard) { rsrpCard.textContent = quality; rsrpCard.style.color = qualityColor; }

    // Traffic totals — wan_rx_bytes → GB
    const rxBytes2 = parseInt(d.wan_rx_bytes || d.netWanRxBytes || 0);
    const txBytes2 = parseInt(d.wan_tx_bytes || d.netWanTxBytes || 0);
    const rxGB    = (rxBytes2 / 1e9).toFixed(2);
    const txGB    = (txBytes2 / 1e9).toFixed(2);
    setText('total-dl',    rxGB);
    setText('total-ul',    txGB);
    setHTML('today-usage', `${rxGB} <span class="stat-unit">GB</span>`);
    setText('remaining-data', `${Math.max(0, 100 - parseFloat(rxGB)).toFixed(1)} GB`);

    // Live rates: netWanRxRate/TxRate are bytes/s from router → convert to Mbps
    const dlMbps = ((parseInt(d.netWanRxRate || 0) * 8) / 1e6).toFixed(2);
    const ulMbps = ((parseInt(d.netWanTxRate || 0) * 8) / 1e6).toFixed(2);
    setHTML('dl-speed', `${dlMbps}<span class="stat-unit">Mbps</span>`);
    setHTML('ul-speed', `${ulMbps}<span class="stat-unit">Mbps</span>`);

    // IMEI display
    setText('current-imei-display', d.module_imei || '—');

    // Last updated timestamp
    setText('signal-last-update-big', new Date().toLocaleTimeString('en-TZ', { hour12: false }));

    // Update traffic chart
    updateTrafficChart(parseFloat(dlMbps), parseFloat(ulMbps));
}

// ── CMD 223: Devices ─────────────────────────────────────────
function updateDevicesUI(devices) {
    // Set total count
    setText('device-count', devices.length);
    setText('online-devices-count', devices.length);

    // Count by band — router returns interface: 'wlan' for wifi
    const wlan5g  = devices.filter(d => d.interface === 'wlan5g' || d.interface === '5g').length;
    const wlan2g  = devices.filter(d => d.interface === 'wlan2g' || d.interface === '2g').length;
    const wlan    = devices.filter(d => d.interface === 'wlan').length;
    const wired   = devices.filter(d => !d.interface?.includes('wlan')).length;

    // Build sub-label
    let subLabel = '';
    if (wlan5g || wlan2g) {
        subLabel = `${wlan2g} on 2.4G · ${wlan5g} on 5G`;
    } else if (wlan) {
        subLabel = `${wlan} wireless · ${wired} wired`;
    } else {
        subLabel = `${devices.length} connected`;
    }

    // Target the exact stat-change div next to device-count
    const deviceCountEl = document.getElementById('device-count');
    if (deviceCountEl) {
        const subEl = deviceCountEl.nextElementSibling;
        if (subEl) subEl.textContent = subLabel;
    }

    renderDevices(devices);
}

function renderDevices(devices) {
    const tbody = document.getElementById('devices-tbody');
    if (!tbody) return;
    if (!devices.length) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px">Hakuna devices zilizounganishwa</td></tr>`;
        return;
    }
    tbody.innerHTML = devices.map((d, i) => {
        const icon    = d.interface === 'wlan' ? '📱' : '💻';
        const name    = d.hostname && d.hostname !== '*' ? d.hostname : `Device ${i + 1}`;
        const expires = d.expires ? new Date(parseInt(d.expires) * 1000).toLocaleString() : '—';
        const ifBadge = d.interface === 'wlan' ? 'badge-cyan' : 'badge-green';
        return `<tr>
            <td><div style="display:flex;align-items:center;gap:8px">
                <span style="font-size:20px">${icon}</span>
                <div><div style="font-size:13px;font-weight:600;color:var(--text)">${name}</div>
                <div style="font-size:11px;color:var(--muted)">${d.mac}</div></div>
            </div></td>
            <td><span style="font-family:var(--mono);color:var(--cyan);font-size:13px">${d.ip}</span></td>
            <td><span class="badge ${ifBadge}">${d.interface}</span></td>
            <td style="font-family:var(--mono);font-size:11px;color:var(--muted)">${d.mac}</td>
            <td style="font-size:11px;color:var(--muted)">${expires}</td>
            <td><span class="badge badge-green">● Online</span></td>
        </tr>`;
    }).join('');
}

// ── Signal Bars ──────────────────────────────────────────────
function updateSignalBars(level) {
    ['signal-bars', 'signal-bars-big'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.querySelectorAll('.signal-bar').forEach((bar, i) => {
            bar.style.background  = i < level ? 'var(--cyan)' : 'var(--border)';
            bar.style.boxShadow   = i < level ? '0 0 6px var(--cyan)' : 'none';
        });
    });
}

// ── Traffic Chart ─────────────────────────────────────────────
const dlHistory = new Array(24).fill(0);
const ulHistory = new Array(24).fill(0);

// Speed tracking via byte delta (more accurate than netWanRxRate)
let _lastRxBytes = 0, _lastTxBytes = 0, _lastSpeedTime = 0;

function calcSpeed(rxBytes, txBytes) {
    const now  = Date.now();
    const secs = (_lastSpeedTime > 0) ? (now - _lastSpeedTime) / 1000 : 5;
    const dl   = _lastRxBytes > 0 ? Math.max(0, (rxBytes - _lastRxBytes) * 8 / secs / 1e6) : 0;
    const ul   = _lastTxBytes > 0 ? Math.max(0, (txBytes - _lastTxBytes) * 8 / secs / 1e6) : 0;
    _lastRxBytes = rxBytes; _lastTxBytes = txBytes; _lastSpeedTime = now;
    return { dl: dl.toFixed(2), ul: ul.toFixed(2) };
}

function updateTrafficChart(dl, ul) {
    if (!window._trafficChart) return;
    dlHistory.push(dl); dlHistory.shift();
    ulHistory.push(ul); ulHistory.shift();
    window._trafficChart.data.datasets[0].data = [...dlHistory];
    window._trafficChart.data.datasets[1].data = [...ulHistory];
    window._trafficChart.update('none');
}

// ═══════════════════════════════════════════════════════════════
// UI ENGINE
// ═══════════════════════════════════════════════════════════════

const pageTitles = {
    dashboard:  { title:'Dashboard',               sub:'Real-time monitoring — ZLT X25' },
    livesignal: { title:'Live Signal',              sub:'Real-time signal metrics & band locking' },
    wificonfig: { title:'Wi-Fi Config',             sub:'2.4GHz, 5GHz, Guest & Security' },
    devices:    { title:'Connected Devices',        sub:'Manage all connected clients' },
    imei:       { title:'Identity & IMEI Flash',    sub:'IMEI changer, TTL spoofing & network mode' },
    dmz:        { title:'DMZ & Port Forward',       sub:'DMZ hosting & port forwarding rules' },
    ussd:       { title:'USSD & SMS Gateway',       sub:'USSD terminal, SMS forward & alert rules' },
    ai:         { title:'AI Intelligence & Agents', sub:'AI-powered network automation & alerts' },
    developer:  { title:'Developer API',            sub:'API keys, webhooks & integrations' },
    settings:   { title:'Router Settings',          sub:'System info, scheduled tasks & multi-user' },
    hotspot:    { title:'Hotspot & Voucher Engine', sub:'Micro-ISP billing system' },
};

function switchPanel(id) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    const target = document.getElementById('panel-' + id);
    if (target) target.classList.add('active');
    document.querySelectorAll('.nav-item').forEach(n => {
        n.classList.toggle('active', !!(n.getAttribute('onclick') || '').includes("'" + id + "'"));
    });
    const info = pageTitles[id] || { title: id, sub: '' };
    setText('page-title', info.title);
    setText('page-sub',   info.sub);
    if (id === 'dashboard' && !window._trafficChart) initTrafficChart();
    if (id === 'developer') setTimeout(() => loadDeveloperPanel(), 100);
}

// Clock
setInterval(() => {
    const el = document.getElementById('live-clock');
    if (el) el.textContent = new Date().toLocaleTimeString('en-TZ', { hour12: false });
}, 1000);

// Weather (static — router haitoi hii data)
setInterval(() => {
    const el = document.getElementById('live-weather');
    if (el) el.innerHTML = `<span>☀️</span><span class="weather-temp" style="color:var(--cyan);font-weight:600">27°C</span>`;
}, 60000);

// CPU/RAM simulated (router haitoi hii data)
setInterval(() => {
    const cpu = Math.round(15 + Math.random() * 20);
    const ram = Math.round(45 + Math.random() * 10);
    const tmp = Math.round(45 + Math.random() * 8);
    setText('cpu-percent', cpu + '%'); setWidth('cpu-progress', cpu); setText('cpu-temp', tmp + '°C');
    setText('ram-percent', ram + '%'); setWidth('ram-progress', ram); setText('ram-used', Math.round((ram / 100) * 256));
}, 8000);

// Ping monitor simulated
setInterval(() => {
    [{ id:'ping-google',base:14 },{ id:'ping-cf',base:11 },{ id:'ping-wa',base:38 },{ id:'ping-airtel',base:9 }].forEach(t => {
        const el = document.getElementById(t.id); if (!el) return;
        const ms = Math.max(4, Math.round(t.base + (Math.random() * 10 - 5)));
        const color = ms < 25 ? 'var(--green)' : ms < 50 ? 'var(--yellow)' : 'var(--red)';
        el.textContent = ms + 'ms'; el.style.color = color;
        const fill = el.previousElementSibling?.firstElementChild;
        if (fill) { fill.style.width = Math.min(100, ms * 1.6) + '%'; fill.style.background = color; }
    });
}, 4000);

function toggleWifiPassword(band) {
    const input = document.getElementById(`wifi-password-${band}`);
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
    input.style.borderColor = input.type === 'text' ? 'var(--cyan)' : 'var(--border)';
}

function runCustomPing() {
    const target = document.getElementById('custom-ping-target')?.value || '8.8.8.8';
    const rd = document.getElementById('custom-ping-result');
    const ms = document.getElementById('custom-ping-ms');
    const ip = document.getElementById('custom-ping-ip');
    if (rd) rd.style.display = 'block';
    if (ms) { ms.textContent = 'Pinging...'; ms.style.color = 'var(--yellow)'; }
    setTimeout(() => {
        const ping = Math.round(12 + Math.random() * 25);
        if (ms) { ms.textContent = `${ping} ms`; ms.style.color = 'var(--green)'; }
        if (ip) ip.textContent = '(via 192.168.1.1)';
        toast(`📡 Ping to ${target}: ${ping}ms`, 'success');
    }, 700);
}

async function refreshSignalMetrics() {
    try {
        const res  = await apiFetch('/api/router/signal');
        const data = await res.json();
        if (data.success) { updateSignalUI(data); toast('✅ Signal refreshed!', 'success'); }
    } catch (e) { toast('❌ Refresh failed', 'error'); }
}

async function doSpeedtest() {
    toast("⏳ Running speed test...", "info");
    setText('dl-gauge-val', '...'); setText('ul-gauge-val', '...'); setText('ping-val', '...');
    setTimeout(() => {
        const dl   = (Math.random() * 80 + 20).toFixed(1);
        const ul   = (Math.random() * 20 + 5).toFixed(1);
        const ping = Math.round(Math.random() * 30 + 5);
        setText('dl-gauge-val', dl); setText('ul-gauge-val', ul); setText('ping-val', ping);
        setHTML('dl-speed', `${dl}<span class="stat-unit">Mbps</span>`);
        setHTML('ul-speed', `${ul}<span class="stat-unit">Mbps</span>`);
        toast(`✅ DL: ${dl}Mbps · UL: ${ul}Mbps · Ping: ${ping}ms`, 'success');
    }, 3000);
}

async function doReboot() {
    showModal('🔄 Reboot Router', 'Je, una uhakika? Itakatisha mawasiliano yote kwa sekunde ~45.', async () => {
        toast("🔄 Rebooting...", "warning");
        try { await apiFetch('/api/router/reboot', { method: "POST" }); } catch (e) {}
        setTimeout(() => toast("✅ Router is back online!", "success"), 45000);
    });
}

function exportTrafficLog()  { toast("📥 Exporting traffic CSV...", "info"); }
function exportSignalLog()   { toast("📥 Exporting signal log...", "info"); }
function lockCellID()        { toast("🔒 Cell lock — feature coming soon", "info"); }
function applyBandLock()     { toast("✅ Band lock applied", "success"); }
function saveTTL()           { const v = document.getElementById('ttl-value')?.value; if (v) { setText('ttl-current-val', v); const s = document.getElementById('ttl-status'); if (s) s.style.display='block'; toast(`✅ TTL set to ${v}`, 'success'); } }
function applyIMEIChanger()  { toast("⚠️ IMEI flash — coming soon", "warning"); }
function runUSSD()           { const c = document.getElementById('ussd-code-input')?.value; if (c) toast(`📡 USSD ${c} — coming soon`, "info"); }
function saveSettings(band)  { toast(`✅ Wi-Fi ${band} saved (coming soon)`, "info"); }
function loadWifiSettings()  {}
function toggleTTL(el)       { el.classList.toggle('active'); const c = document.getElementById('ttl-input-container'); if (c) c.style.display = el.classList.contains('active') ? 'block' : 'none'; }
function toggleBridgeMode(el){ el.classList.toggle('active'); const w = document.getElementById('bridge-warning'); if (w) w.style.display = el.classList.contains('active') ? 'block' : 'none'; }
function changeNetworkMode(v){ const s = document.getElementById('network-mode-status'); const d = document.getElementById('current-mode-display'); if (s) s.style.display='block'; if (d) d.textContent = document.getElementById('network-mode-select')?.options[document.getElementById('network-mode-select')?.selectedIndex]?.text || v; toast(`📡 Network mode changed`, 'success'); }
function toggleSMSForward(el){ el.classList.toggle('active'); const c = document.getElementById('sms-forward-input'); if (c) c.style.display = el.classList.contains('active') ? 'block' : 'none'; }
function filterDevices()     { const q = (document.getElementById('device-search')?.value||'').toLowerCase(); const rows = document.querySelectorAll('#devices-tbody tr'); rows.forEach(r => { r.style.display = r.textContent.toLowerCase().includes(q) ? '' : 'none'; }); }

// ═══════════════════════════════════════════════════════════════
// 🎫 HOTSPOT & VOUCHER ENGINE
// ═══════════════════════════════════════════════════════════════

let vouchersCache = [], sessionsCache = [];

async function loadHotspotVouchers() {
    try { const r = await apiFetch('/api/vouchers'); const j = await r.json(); if (j.success) { vouchersCache = j.vouchers || []; renderVouchers(vouchersCache); } } catch (e) {}
}
async function loadHotspotSessions() {
    try { const r = await apiFetch('/api/sessions'); const j = await r.json(); if (j.success) { sessionsCache = j.sessions || []; renderSessions(sessionsCache); } } catch (e) {}
}

async function generateVouchers() {
    const ps = document.getElementById('voucher-package');
    const qty = parseInt(document.getElementById('voucher-quantity')?.value) || 10;
    const plans = { '500_24h':{plan_name:'TSh 500 - 24h',price:500,duration_hours:24},'1000_3d':{plan_name:'TSh 1,000 - 3 Days',price:1000,duration_hours:72},'2000_7d':{plan_name:'TSh 2,000 - 7 Days',price:2000,duration_hours:168},'5000_30d':{plan_name:'TSh 5,000 - 30 Days',price:5000,duration_hours:720},'10000_60d':{plan_name:'TSh 10,000 - 60 Days',price:10000,duration_hours:1440} };
    const plan = plans[ps?.value] || { plan_name:'Custom',price:500,duration_hours:24 };
    toast(`⏳ Generating ${qty} vouchers...`, "info");
    try {
        const r = await apiFetch('/api/vouchers/generate', { method:"POST", body: JSON.stringify({ ...plan, quantity: qty }) });
        const j = await r.json();
        if (j.success) { vouchersCache = j.vouchers || []; renderVouchers(vouchersCache); showPrintPreview(vouchersCache.slice(0, qty)); toast(`✅ ${qty} vouchers generated!`, "success"); }
        else toast(`❌ ${j.error}`, "error");
    } catch (e) { toast("❌ Generation failed", "error"); }
}

async function terminateSession(id) {
    const s = sessionsCache.find(s => s.id === id); if (!s) return;
    showModal('❌ Terminate Session', `Mtoe ${s.mac_address}?`, async () => {
        try { await apiFetch('/api/sessions/terminate', { method:"POST", body: JSON.stringify({ mac_address: s.mac_address }) }); toast("✅ Terminated", "success"); loadHotspotSessions(); } catch (e) {}
    });
}

async function deleteVoucher(id) {
    const v = vouchersCache.find(v => v.id === id); if (!v) return;
    showModal('🗑️ Delete Voucher', `Futa ${v.code}?`, async () => {
        try { const r = await apiFetch('/api/vouchers/delete', { method:"POST", body: JSON.stringify({ code: v.code }) }); const j = await r.json(); if (j.success) { vouchersCache = j.vouchers || []; renderVouchers(vouchersCache); toast(`🗑️ Deleted`, "info"); } } catch (e) {}
    });
}

async function activateVoucherManual() {
    const code = prompt("Enter voucher code:"), mac = prompt("Enter Device MAC:", "DE:AD:BE:EF:00:10");
    if (!code || !mac) return;
    try {
        const r = await apiFetch('/api/vouchers/activate', { method:"POST", body: JSON.stringify({ code, mac_address: mac, device_name: "Manual Client" }) });
        const j = await r.json();
        if (j.success) { toast("✅ Voucher activated!", "success"); loadHotspotSessions(); loadHotspotVouchers(); }
        else toast(`❌ ${j.error}`, "error");
    } catch (e) { toast("❌ Controller offline", "error"); }
}

function showPrintPreview(vouchers) {
    const w = window.open('', '_blank', 'width=800,height=600');
    if (!w) { toast('❌ Allow popups for print', 'error'); return; }
    let html = `<!DOCTYPE html><html><head><title>Vouchers</title><style>body{font-family:monospace;padding:20px}.v{border:3px dashed #000;padding:20px;margin:20px 0;page-break-inside:avoid}.code{font-size:32px;font-weight:700;letter-spacing:4px;text-align:center;padding:10px;border-top:2px solid #000;border-bottom:2px solid #000;margin:10px 0}@media print{body{padding:5px}}</style></head><body>`;
    vouchers.forEach((v, i) => { if (i > 0) html += `<div style="text-align:center;color:#999;padding:5px">--- CUT HERE ---</div>`; html += `<div class="v"><div style="text-align:center;font-size:18px">🎫 NETCONTROL VOUCHER</div><div class="code">${v.code}</div><div style="font-size:12px">${v.plan_name}</div></div>`; });
    html += `<script>setTimeout(()=>window.print(),500)<\/script></body></html>`;
    w.document.write(html); w.document.close();
}

function renderSessions(list) {
    const tbody = document.getElementById('sessions-tbody'); if (!tbody) return;
    if (!list.length) { tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px">Hakuna active sessions</td></tr>`; return; }
    tbody.innerHTML = list.map(s => `<tr><td><div style="display:flex;align-items:center;gap:8px"><span>📱</span><span style="font-size:13px">${s.device_name} · ${s.mac_address}</span></div></td><td><span class="badge badge-cyan">${s.plan_name}</span></td><td><span class="badge badge-green">⏱️ Running</span></td><td style="font-size:12px;color:var(--muted)">${new Date(s.start_time).toLocaleString()}</td><td style="font-size:12px;color:var(--muted)">${s.data_used || '—'}</td><td><button class="icon-btn danger" onclick="terminateSession(${s.id})">❌</button></td></tr>`).join('');
    setText('session-count-display', list.length);
}

function renderVouchers(list) {
    const tbody = document.getElementById('vouchers-tbody'); if (!tbody) return;
    if (!list.length) { tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px">Hakuna vouchers — Generate kwanza</td></tr>`; return; }
    const sm = { unused:'<span class="badge badge-cyan">● Unused</span>', active:'<span class="badge badge-green">● Active</span>', expired:'<span class="badge badge-red">● Expired</span>' };
    tbody.innerHTML = list.map(v => `<tr><td><span style="font-family:var(--mono);font-size:13px;color:var(--cyan);font-weight:600">${v.code}</span></td><td><span style="font-size:12px">${v.plan_name}</span></td><td style="font-size:12px;color:var(--muted)">${new Date(v.created_at).toLocaleDateString()}</td><td style="font-size:12px;color:var(--yellow)">${v.expires_at ? new Date(v.expires_at).toLocaleDateString() : '—'}</td><td>${sm[v.status] || sm.unused}</td><td style="font-size:12px;color:var(--muted)">${v.used_by || '—'}</td><td><button class="icon-btn" onclick="copyVoucher('${v.code}')" title="Copy">📋</button>${v.status === 'unused' ? `<button class="icon-btn" onclick="deleteVoucher(${v.id})" style="color:var(--red)" title="Delete">🗑️</button>` : ''}</td></tr>`).join('');
    setText('voucher-total-count', list.length);
    setText('total-vouchers-count', list.length);
}

function copyVoucher(code) {
    navigator.clipboard.writeText(code).then(() => toast(`📋 Copied: ${code}`, 'success')).catch(() => toast(`📋 ${code}`, 'info'));
}

function filterSessions() {
    const q = (document.getElementById('session-search')?.value || '').toLowerCase();
    renderSessions(sessionsCache.filter(s => s.mac_address.toLowerCase().includes(q) || s.device_name.toLowerCase().includes(q)));
}

function filterVouchers(status) {
    const q = (document.getElementById('voucher-search')?.value || '').toLowerCase();
    let f = vouchersCache;
    if (status && status !== 'all') f = f.filter(v => v.status === status);
    if (q) f = f.filter(v => v.code.toLowerCase().includes(q));
    renderVouchers(f);
}

// ═══════════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════════

let modalCallback = null;
function showModal(title, body, cb) {
    setText('modal-title', title);
    const b = document.getElementById('modal-body'); if (b) b.innerHTML = body;
    modalCallback = cb;
    const m = document.getElementById('modal'); if (m) m.classList.add('open');
    const mc = document.getElementById('modal-confirm');
    if (mc) mc.onclick = () => { closeModal(); if (modalCallback) modalCallback(); };
}
function closeModal() { const m = document.getElementById('modal'); if (m) m.classList.remove('open'); }
document.getElementById('modal').addEventListener('click', e => { if (e.target === e.currentTarget) closeModal(); });

function toast(msg, type = 'info') {
    const t = document.createElement('div');
    t.className = `toast ${type === 'error' ? 'error' : type === 'success' ? 'success' : type === 'warning' ? 'warning' : ''}`;
    const icons = { success:'✅', error:'❌', info:'ℹ️', warning:'⚠️' };
    t.innerHTML = `<span>${icons[type] || 'ℹ️'}</span><span>${msg}</span>`;
    document.getElementById('toasts').appendChild(t);
    setTimeout(() => t.remove(), 4000);
}

let trafficChart;
function initTrafficChart() {
    const ctx = document.getElementById('traffic-chart'); if (!ctx || trafficChart) return;
    const labels = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
    trafficChart = new Chart(ctx, {
        type: 'line',
        data: { labels, datasets: [
            { label:'Download (Mbps)', data: new Array(24).fill(0), borderColor:'#00d4ff', backgroundColor:'#00d4ff15', tension:0.4, fill:true, pointRadius:0 },
            { label:'Upload (Mbps)',   data: new Array(24).fill(0), borderColor:'#10b981', backgroundColor:'#10b98115', tension:0.4, fill:true, pointRadius:0 }
        ]},
        options: { plugins:{ legend:{ labels:{ color:'#64748b', font:{ size:11 } } } }, scales:{ x:{ ticks:{ color:'#64748b', font:{ size:10 } }, grid:{ color:'#1e2d50' } }, y:{ ticks:{ color:'#64748b', font:{ size:10 } }, grid:{ color:'#1e2d50' } } }, animation:{ duration:200 }, responsive:true, maintainAspectRatio:false }
    });
    window._trafficChart = trafficChart;
}

// ═══════════════════════════════════════════════════════════════
// 📡 WIFI CONFIG
// ═══════════════════════════════════════════════════════════════

async function loadWifiSettings() {
    try {
        const res  = await apiFetch('/api/router/wifi');
        const data = await res.json();
        if (!data.success) return;
        // 2.4GHz
        const ssid2g = document.querySelector("#panel-wificonfig input[placeholder='']");
        const pass2g = document.getElementById('wifi-password-2g');
        if (ssid2g) ssid2g.value = data.wlan2g_ssid || '';
        if (pass2g) pass2g.value = data.wlan2g_wpapsk || '';
        // 5GHz
        const ssid5g = document.querySelectorAll("#panel-wificonfig input[placeholder='']")[1];
        const pass5g = document.getElementById('wifi-password-5g');
        if (ssid5g) ssid5g.value = data.wlan5g_ssid || '';
        if (pass5g) pass5g.value = data.wlan5g_wpapsk || '';
    } catch (e) { console.warn('WiFi load error:', e.message); }
}

async function saveSettings(band) {
    toast(`⏳ Inahifadhi Wi-Fi ya ${band}...`, 'info');
    try {
        let body = {};
        if (band === '2.4GHz') {
            const ssids = document.querySelectorAll("#panel-wificonfig input[placeholder='']");
            body = { wlan2g_ssid: ssids[0]?.value, wlan2g_wpapsk: document.getElementById('wifi-password-2g')?.value };
        } else {
            const ssids = document.querySelectorAll("#panel-wificonfig input[placeholder='']");
            body = { wlan5g_ssid: ssids[1]?.value, wlan5g_wpapsk: document.getElementById('wifi-password-5g')?.value };
        }
        const res  = await apiFetch('/api/router/wifi', { method: 'POST', body: JSON.stringify(body) });
        const data = await res.json();
        if (data.success) toast(`✅ Wi-Fi ya ${band} imehifadhiwa!`, 'success');
        else toast(`❌ ${data.message || 'Imeshindwa'}`, 'error');
    } catch (e) { toast('❌ Save failed', 'error'); }
}

// ═══════════════════════════════════════════════════════════════
// 💬 SMS
// ═══════════════════════════════════════════════════════════════

async function loadSMS() {
    try {
        const res  = await apiFetch('/api/router/sms?page=1');
        const data = await res.json();
        if (!data.success) return;
        const list = data.sms_list || data.smsList || data.messages || [];
        const container = document.getElementById('sms-list');
        if (!container) return;
        if (!list.length) { container.innerHTML = `<div style="text-align:center;padding:20px;color:var(--muted)">Hakuna meseji</div>`; return; }
        container.innerHTML = list.map(sms => `
            <div style="padding:12px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
                <div style="flex:1">
                    <div style="font-size:12px;color:var(--cyan);font-family:var(--mono);font-weight:600">${sms.phoneNumber || sms.from || '—'}</div>
                    <div style="font-size:13px;margin-top:4px;color:var(--text)">${sms.content || sms.msg || '—'}</div>
                    <div style="font-size:11px;color:var(--muted);margin-top:4px">${sms.time || sms.date || '—'}</div>
                </div>
                <button class="icon-btn" onclick="deleteSMS('${sms.id || sms.msgId}')" style="color:var(--red);flex-shrink:0">🗑️</button>
            </div>`).join('');
    } catch (e) { console.warn('SMS load error:', e.message); }
}

async function sendSMS() {
    const phone = document.getElementById('sms-forward-number')?.value;
    const msg   = prompt('Andika meseji:');
    if (!phone || !msg) { toast('❌ Weka namba na meseji', 'error'); return; }
    try {
        const res  = await apiFetch('/api/router/sms/send', { method: 'POST', body: JSON.stringify({ phone, msg }) });
        const data = await res.json();
        if (data.success) toast('✅ SMS imetumwa!', 'success');
        else toast(`❌ ${data.message || 'Imeshindwa'}`, 'error');
    } catch (e) { toast('❌ Send failed', 'error'); }
}

async function deleteSMS(msgId) {
    try {
        const res  = await apiFetch('/api/router/sms/delete', { method: 'POST', body: JSON.stringify({ msgId }) });
        const data = await res.json();
        if (data.success) { toast('🗑️ SMS imefutwa', 'info'); loadSMS(); }
    } catch (e) { toast('❌ Delete failed', 'error'); }
}

// ═══════════════════════════════════════════════════════════════
// 📡 USSD
// ═══════════════════════════════════════════════════════════════

async function runUSSD() {
    const code = document.getElementById('ussd-code-input')?.value;
    if (!code) { toast('❌ Weka USSD code!', 'error'); return; }
    toast(`📡 Inatuma USSD: ${code}...`, 'info');
    const respDiv = document.getElementById('ussd-response');
    if (respDiv) { respDiv.style.display = 'block'; respDiv.textContent = '⏳ Inasubiri jibu...'; }
    try {
        const res  = await apiFetch('/api/router/ussd', { method: 'POST', body: JSON.stringify({ code }) });
        const data = await res.json();
        if (respDiv) {
            respDiv.innerHTML = data.success
                ? `<strong style="color:var(--cyan)">📡 USSD Response:</strong>\n${data.response || data.ussd_response || JSON.stringify(data)}`
                : `<span style="color:var(--red)">❌ ${data.error || 'Imeshindwa'}</span>`;
        }
        if (data.success) toast('✅ USSD Reply imepokelewa!', 'success');
    } catch (e) { if (respDiv) respDiv.textContent = '❌ Connection failed'; }
}

// ═══════════════════════════════════════════════════════════════
// 🔒 BAND LOCK
// ═══════════════════════════════════════════════════════════════

async function applyBandLock() {
    const checked = [...document.querySelectorAll('input[name="freq-band"]:checked')].map(c => c.value);
    if (!checked.length) { toast('❌ Chagua Band moja angalau!', 'error'); return; }
    toast(`⏳ Inafunga bands: ${checked.join(', ')}...`, 'info');
    try {
        // Separate LTE and NR bands
        const lte = checked.filter(b => !b.startsWith('n')).join(',');
        const nr  = checked.filter(b => b.startsWith('n')).map(b => b.slice(1)).join(',');
        const res  = await apiFetch('/api/router/band-lock', { method: 'POST', body: JSON.stringify({ lte_band: lte, nr_band: nr }) });
        const data = await res.json();
        if (data.success || data.message === '') {
            toast(`✅ Band lock imefanikiwa: ${checked.join(', ')}`, 'success');
            const s = document.getElementById('band-lock-status'); if (s) s.style.display = 'block';
            setText('current-locked-bands', checked.join(', '));
        } else { toast(`❌ ${data.message || 'Imeshindwa'}`, 'error'); }
    } catch (e) { toast('❌ Band lock failed', 'error'); }
}

// ═══════════════════════════════════════════════════════════════
// 🛠 TTL SPOOFING
// ═══════════════════════════════════════════════════════════════

async function saveTTL() {
    const ttlVal = document.getElementById('ttl-value')?.value;
    if (!ttlVal || ttlVal < 1 || ttlVal > 255) { toast('❌ TTL lazima iwe kati ya 1-255', 'error'); return; }
    toast(`⏳ Inasave TTL: ${ttlVal}...`, 'info');
    try {
        const res  = await apiFetch('/api/router/ttl', { method: 'POST', body: JSON.stringify({ ttl_value: ttlVal, enable: true }) });
        const data = await res.json();
        if (data.success || data.message === '') {
            toast(`✅ TTL set to ${ttlVal}`, 'success');
            const s = document.getElementById('ttl-status'); if (s) s.style.display = 'block';
            setText('ttl-current-val', ttlVal);
        } else { toast(`❌ ${data.message || 'Imeshindwa'}`, 'error'); }
    } catch (e) { toast('❌ TTL save failed', 'error'); }
}

// ═══════════════════════════════════════════════════════════════
// 📱 IMEI FLASH
// ═══════════════════════════════════════════════════════════════

async function applyIMEIChanger() {
    const imei = document.getElementById('new-imei-input')?.value;
    if (!imei || imei.length !== 15 || isNaN(imei)) { toast('❌ IMEI lazima iwe tarakimu 15 sahihi!', 'error'); return; }
    showModal('⚠️ CRITICAL: Flash Router IMEI',
        `Unakaribia kubadilisha IMEI kwenda <strong style="color:var(--cyan)">${imei}</strong>.<br>Router itajiwasha upya baada ya mabadiliko. Endelea?`,
        async () => {
            toast('💾 Inahifadhi IMEI kwenye NVRAM...', 'warning');
            try {
                const res  = await apiFetch('/api/router/flash-imei', { method: 'POST', body: JSON.stringify({ imei }) });
                const data = await res.json();
                if (data.success || data.message === '') {
                    setText('current-imei-display', imei);
                    toast('✅ IMEI imebadilishwa! Router inajiwasha upya...', 'success');
                } else { toast(`❌ ${data.message || 'Imeshindwa'}`, 'error'); }
            } catch (e) { toast('❌ IMEI flash failed', 'error'); }
        }
    );
}

// ═══════════════════════════════════════════════════════════════
// 🔄 REBOOT & FACTORY RESET
// ═══════════════════════════════════════════════════════════════

async function doReboot() {
    showModal('🔄 Reboot Router', 'Je, una uhakika? Itakatisha mawasiliano yote kwa sekunde ~45.', async () => {
        toast('🔄 Inawasha upya router...', 'warning');
        try { await apiFetch('/api/router/reboot', { method: 'POST' }); } catch (e) {}
        if (statsInterval) clearInterval(statsInterval);
        setTimeout(() => { toast('✅ Router iko online!', 'success'); startTelemetryPolling(); }, 45000);
    });
}

async function doFactoryReset() {
    showModal('⚠️ FACTORY RESET', '⚠️ Hatua hii HAIWEZI kutenduliwa! Mipangilio yote itafutwa. Una uhakika kabisa?', async () => {
        toast('🔄 Factory reset inaanza...', 'warning');
        try { await apiFetch('/api/router/factory-reset', { method: 'POST' }); } catch (e) {}
        clearToken(); showLoginShield();
        toast('✅ Factory reset imefanikiwa. Login upya.', 'success');
    });
}

// ═══════════════════════════════════════════════════════════════
// 🚫 BLOCK DEVICE
// ═══════════════════════════════════════════════════════════════

async function blockDevice(mac) {
    showModal('🚫 Block Device', `Zuia kifaa chenye MAC: <strong style="color:var(--cyan)">${mac}</strong>?`, async () => {
        try {
            const res  = await apiFetch('/api/router/block-device', { method: 'POST', body: JSON.stringify({ mac, policy: '0' }) });
            const data = await res.json();
            if (data.success || data.message === '') toast(`✅ ${mac} imezuiwa!`, 'success');
            else toast(`❌ ${data.message || 'Imeshindwa'}`, 'error');
        } catch (e) { toast('❌ Block failed', 'error'); }
    });
}

// ═══════════════════════════════════════════════════════════════
// 🔌 DEVELOPER API SECTION
// ═══════════════════════════════════════════════════════════════

// Load developer data on panel switch
async function loadDeveloperPanel() {
    await Promise.all([loadApiKey(), loadWebhookStatus(), loadRequestLog()]);
}

// ── API Key ──────────────────────────────────────────────────
async function loadApiKey() {
    try {
        const res  = await apiFetch('/api/developer/apikey');
        const data = await res.json();
        if (data.success) {
            const input = document.getElementById('api-key-input');
            if (input) input.value = data.apiKey;
        }
    } catch (e) {}
}

function toggleApiKeyVisibility() {
    const input = document.getElementById('api-key-input');
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
}

async function generateNewApiKey() {
    showModal('🔄 Regenerate API Key', 'API Key mpya itatengenezwa. Key ya zamani itafutwa mara moja. Una uhakika?', async () => {
        try {
            const res  = await apiFetch('/api/developer/apikey/regenerate', { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                const input = document.getElementById('api-key-input');
                if (input) input.value = data.apiKey;
                const status = document.getElementById('api-key-status');
                if (status) { status.style.display = 'block'; status.style.color = 'var(--green)'; status.textContent = `✅ New key generated at ${new Date().toLocaleTimeString()}`; }
                toast('✅ API Key mpya imezalishwa!', 'success');
            }
        } catch (e) { toast('❌ Imeshindwa', 'error'); }
    });
}

function copyApiKey() {
    const input = document.getElementById('api-key-input');
    if (!input) return;
    const val = input.value;
    navigator.clipboard.writeText(val)
        .then(() => toast('📋 API Key imenakiliwa!', 'success'))
        .catch(() => toast(`📋 Key: ${val}`, 'info'));
}

// ── Webhook ──────────────────────────────────────────────────
async function loadWebhookStatus() {
    try {
        const res  = await apiFetch('/api/developer/webhook');
        const data = await res.json();
        if (data.success) {
            const urlInput = document.getElementById('webhook-url-input');
            if (urlInput && data.url) urlInput.value = data.url;
            updateWebhookUI(data.health);
        }
    } catch (e) {}
}

function updateWebhookUI(health) {
    if (!health) return;
    const dot    = document.getElementById('webhook-live-status');
    const status = document.getElementById('webhook-health');
    const ping   = document.getElementById('webhook-last-ping');
    const code   = document.getElementById('webhook-status-code');

    const isOnline = health.status === 'online';
    const color    = isOnline ? 'var(--green)' : health.status === 'error' ? 'var(--red)' : 'var(--muted)';

    if (dot)    { dot.style.color = color; }
    if (status) { status.textContent = health.status || 'unconfigured'; status.style.color = color; }
    if (ping)   ping.textContent = health.lastPing || '—';
    if (code)   { code.textContent = health.lastCode || '—'; code.style.color = isOnline ? 'var(--green)' : 'var(--red)'; }
}

async function saveWebhookUrl() {
    const url = document.getElementById('webhook-url-input')?.value?.trim();
    if (!url) { toast('❌ Weka webhook URL kwanza', 'error'); return; }
    try {
        const res  = await apiFetch('/api/developer/webhook/save', { method: 'POST', body: JSON.stringify({ url }) });
        const data = await res.json();
        if (data.success) toast('✅ Webhook URL imehifadhiwa!', 'success');
        else toast(`❌ ${data.error}`, 'error');
    } catch (e) { toast('❌ Imeshindwa', 'error'); }
}

async function testWebhook() {
    const url = document.getElementById('webhook-url-input')?.value?.trim();
    if (!url) { toast('❌ Weka webhook URL kwanza', 'error'); return; }

    // Save kwanza kisha test
    await apiFetch('/api/developer/webhook/save', { method: 'POST', body: JSON.stringify({ url }) }).catch(() => {});

    toast('⏳ Inatuma test payload...', 'info');
    try {
        const res  = await apiFetch('/api/developer/webhook/test', { method: 'POST' });
        const data = await res.json();
        updateWebhookUI(data.health);
        if (data.success) toast(`✅ Webhook ilijibu ${data.statusCode}!`, 'success');
        else toast(`❌ Webhook ilikataa: ${data.error}`, 'error');
    } catch (e) { toast('❌ Test imeshindwa', 'error'); }
}

// ── Request Log ──────────────────────────────────────────────
async function loadRequestLog() {
    try {
        const res  = await apiFetch('/api/developer/logs');
        const data = await res.json();
        if (!data.success) return;

        const container = document.getElementById('api-request-count');
        if (container) container.textContent = data.count;

        // Render log entries
        const logContainer = document.querySelector('#panel-developer .settings-card .settings-card > div[style*="flex-direction:column"]')
            || document.querySelector('#panel-developer div[style*="max-height:120px"]');

        if (!logContainer) return;

        const statusColor = (code) => code < 300 ? 'var(--green)' : code < 500 ? 'var(--yellow)' : 'var(--red)';
        const statusIcon  = (code) => code < 300 ? '✓' : code < 500 ? '⚠' : '✗';

        logContainer.innerHTML = data.logs.length
            ? data.logs.slice(0, 10).map(log => `
                <div style="display:flex;justify-content:space-between;padding:4px 8px;background:var(--surface);border-radius:4px;">
                    <span style="color:${statusColor(log.status)}">${statusIcon(log.status)} ${log.status}</span>
                    <span style="color:var(--cyan)">${log.method} ${log.path}</span>
                    <span style="color:var(--muted)">${log.time}</span>
                </div>`).join('')
            : `<div style="text-align:center;color:var(--muted);padding:10px;font-size:11px">Hakuna requests bado</div>`;

    } catch (e) {}
}

// ── API Docs ─────────────────────────────────────────────────
async function showApiDocs(endpoint) {
    try {
        const res  = await apiFetch(`/api/developer/docs/${endpoint}`);
        const data = await res.json();
        if (data.success) {
            const el = document.getElementById('api-docs-content');
            if (el) el.innerHTML = `<pre style="margin:0;white-space:pre-wrap;word-break:break-all">${data.content}</pre>`;
        }
    } catch (e) {
        const el = document.getElementById('api-docs-content');
        if (el) el.textContent = 'Imeshindwa kupakua docs';
    }
}



// ═══════════════════════════════════════════════════════════════
// 🧪 LIVE API TESTER
// ═══════════════════════════════════════════════════════════════

// Show/hide body textarea based on method
document.addEventListener('DOMContentLoaded', () => {
    const methodEl = document.getElementById('api-tester-method');
    if (methodEl) {
        methodEl.addEventListener('change', () => {
            const bodyWrap = document.getElementById('api-tester-body-wrap');
            if (bodyWrap) bodyWrap.style.display = methodEl.value === 'POST' ? 'block' : 'none';
        });
    }
});

function setApiTest(method, url, body) {
    const m = document.getElementById('api-tester-method');
    const u = document.getElementById('api-tester-url');
    const b = document.getElementById('api-tester-body');
    const bw = document.getElementById('api-tester-body-wrap');
    if (m) m.value = method;
    if (u) u.value = url;
    if (b && body) b.value = body;
    if (bw) bw.style.display = method === 'POST' ? 'block' : 'none';
    // Clear previous response
    const resp = document.getElementById('api-tester-response');
    if (resp) resp.style.display = 'none';
}

async function runApiTest() {
    const method  = document.getElementById('api-tester-method')?.value || 'GET';
    const url     = document.getElementById('api-tester-url')?.value?.trim();
    const bodyStr = document.getElementById('api-tester-body')?.value?.trim();

    if (!url) { toast('❌ Weka URL kwanza', 'error'); return; }

    const respEl   = document.getElementById('api-tester-response');
    const outputEl = document.getElementById('api-tester-output');
    const statusEl = document.getElementById('api-tester-status');
    const timeEl   = document.getElementById('api-tester-time');

    if (respEl) respEl.style.display = 'block';
    if (outputEl) { outputEl.textContent = '⏳ Inatuma ombi...'; outputEl.style.borderColor = 'var(--muted)'; }

    const startTime = Date.now();

    try {
        const options = { method };
        if (method === 'POST' && bodyStr) {
            options.body = bodyStr;
        }

        const res  = await apiFetch(url, options);
        const elapsed = Date.now() - startTime;
        const text = await res.text();

        // Try to parse and pretty-print JSON
        let pretty = text;
        try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch (e) {}

        const isOk    = res.ok;
        const color   = isOk ? 'var(--green)' : res.status < 500 ? 'var(--yellow)' : 'var(--red)';
        const icon    = isOk ? '✅' : res.status < 500 ? '⚠️' : '❌';

        if (statusEl) { statusEl.textContent = `${icon} ${res.status} ${res.statusText}`; statusEl.style.color = color; }
        if (timeEl)   timeEl.textContent = `${elapsed}ms`;
        if (outputEl) { outputEl.textContent = pretty; outputEl.style.borderColor = color; }

    } catch (err) {
        const elapsed = Date.now() - startTime;
        if (statusEl) { statusEl.textContent = '❌ Network Error'; statusEl.style.color = 'var(--red)'; }
        if (timeEl)   timeEl.textContent = `${elapsed}ms`;
        if (outputEl) { outputEl.textContent = `Error: ${err.message}`; outputEl.style.borderColor = 'var(--red)'; }
    }
}

function copyApiResponse() {
    const output = document.getElementById('api-tester-output')?.textContent;
    if (!output) return;
    navigator.clipboard.writeText(output)
        .then(() => toast('📋 Response imenakiliwa!', 'success'))
        .catch(() => toast('❌ Imeshindwa kunakili', 'error'));
}
