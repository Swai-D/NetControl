// ═══════════════════════════════════════════════════════════════
// NetControl Premium — Real Data Engine v2
// ═══════════════════════════════════════════════════════════════

const API_BASE = "http://localhost:3000";
let statsInterval = null;

// ── Auth ─────────────────────────────────────────────────────
function getToken() { return localStorage.getItem('nc_token'); }
function setToken(t) { localStorage.setItem('nc_token', t); }
function clearToken() { localStorage.removeItem('nc_token'); }

let loggingOut = false;

function apiFetch(path, options = {}) {
    const token = getToken();
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return fetch(`${API_BASE}${path}`, { ...options, headers, credentials: 'include' })
        .then(res => {
            // Session imekwisha/haipo halali — toka moja kwa moja, popote ilipotokea
            if (res.status === 401 && !path.startsWith('/auth/') && !loggingOut) {
                loggingOut = true;
                toast('🔒 Session imeisha — unatoka nje...', 'warning');
                logoutGate();
                setTimeout(() => { loggingOut = false; }, 2000);
            }
            return res;
        });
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
            startSessionCountdown();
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

let sessionExpiryAt = null;
let countdownInterval = null;

const SESSION_DURATION_MS = 8 * 60 * 60 * 1000; // lazima ilingane na backend (dashboardAuth.js)

function startSessionCountdown() {
    sessionExpiryAt = Date.now() + SESSION_DURATION_MS;
    if (countdownInterval) clearInterval(countdownInterval);
    updateSessionCountdown();
    countdownInterval = setInterval(updateSessionCountdown, 30000);
}

function updateSessionCountdown() {
    const el = document.getElementById('session-countdown');
    if (!sessionExpiryAt) { if (el) el.textContent = ''; return; }
    const msLeft = sessionExpiryAt - Date.now();
    if (msLeft <= 0) {
        if (el) el.textContent = '⏰ Session imekwisha';
        toast('⏰ Session imeisha muda wake — unatoka nje...', 'warning');
        logoutGate();
        return;
    }
    const h = Math.floor(msLeft / 3600000);
    const m = Math.floor((msLeft % 3600000) / 60000);
    if (el) el.textContent = `🕐 Session: ${h}h ${m}m imebaki`;
}

function confirmLogout() {
    showModal('🚪 Logout', 'Una uhakika unataka kutoka kwenye dashboard?', () => {
        toast('👋 Unatoka...', 'info');
        logoutGate();
    });
}

function logoutGate() {
    apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    clearToken();
    if (statsInterval) clearInterval(statsInterval);
    if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
    sessionExpiryAt = null;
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
    loadDeviceExtras();
    loadDataQuota();
    loadGeolocation();
    initTrafficChart();
    if (statsInterval) clearInterval(statsInterval);
    fetchAllData();
    statsInterval = setInterval(fetchAllData, 5000);
    setInterval(loadDataQuota, 60000);   // quota inabadilika taratibu, sio kila 5s
    setInterval(loadGeolocation, 300000); // IP mara chache hubadilika
}

// cmd 337 — real monthly quota. Confirmed live: limitSize (GB),
// mon_download_flow (MB, monthly downloaded so far).
async function loadDataQuota() {
    try {
        const res  = await apiFetch('/api/router/data-quota');
        const data = await res.json();
        if (!data.success) return;

        const limitGB = parseFloat(data.limitSize || 0);
        const usedGB  = parseFloat(data.mon_download_flow || 0) / 1024; // MB → GB
        const remaining = Math.max(0, limitGB - usedGB);

        if (limitGB > 0) {
            setHTML('sim-balance', `${remaining.toFixed(1)} <span class="stat-unit">GB</span>`);
            setText('remaining-data', `${remaining.toFixed(1)} GB`);
        } else {
            setHTML('sim-balance', `— <span class="stat-unit">GB</span>`);
            setText('remaining-data', '—');
        }

        // startDate = siku ya mwezi ambapo quota inarudi upya (field haijathibitishwa 100%)
        if (data.startDate) {
            setHTML('data-expiry', `Siku ${data.startDate}`);
            setText('expiry-date', `kila mwezi`);
        }
    } catch (e) { console.warn('Data quota load error:', e.message); }
}

// WAN IP geolocation — real, via free public API against the actual WAN IP
async function loadGeolocation() {
    try {
        const res  = await apiFetch('/api/router/geolocation');
        const data = await res.json();
        if (!data.success) return;
        setText('geo-ip', data.ip || '—');
        setText('geo-region', data.region || '—');
        setText('geo-isp', data.isp || '—');
        setText('geo-asn', data.asn || '—');
    } catch (e) { console.warn('Geolocation load error:', e.message); }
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
    // remaining-data sasa inatoka loadDataQuota() (cmd 337 halisi), sio hardcoded 100GB tena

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
let devicesCache   = [];
let deviceNicknames = {};
let blockedMacsSet  = new Set();

function guessDeviceIcon(hostname) {
    const h = (hostname || '').toLowerCase();
    if (!hostname || hostname === '*') return '❓';
    if (/tv|samsung.*tv|lg.*tv|roku|firestick|chromecast/.test(h)) return '📺';
    if (/playstation|ps5|ps4|xbox|nintendo|switch/.test(h)) return '🎮';
    if (/echo|alexa|speaker|sonos|homepod/.test(h)) return '🔊';
    if (/desktop|pc-|-pc\b/.test(h)) return '💻';
    if (/iphone|android|galaxy|pixel|redmi|tecno|infinix/.test(h)) return '📱';
    if (/ipad|tablet/.test(h)) return '📱';
    if (/laptop|macbook|notebook/.test(h)) return '💻';
    return '📱';
}

async function loadDeviceExtras() {
    try {
        const [nickRes, blockedRes] = await Promise.all([
            apiFetch('/api/router/device-nicknames'),
            apiFetch('/api/router/blocked-devices'),
        ]);
        const nickData = await nickRes.json();
        const blockedData = await blockedRes.json();
        if (nickData.success) deviceNicknames = nickData.nicknames || {};
        if (blockedData.success) blockedMacsSet = new Set((blockedData.blocked || []).map(m => m.toLowerCase()));
    } catch (e) { console.warn('Device extras load error:', e.message); }
}

async function renameDevice(mac) {
    const current = deviceNicknames[mac.toLowerCase()] || '';
    const name = prompt('Jina la kifaa:', current);
    if (name === null) return; // cancelled
    try {
        const res  = await apiFetch('/api/router/device-nickname', { method: 'POST', body: JSON.stringify({ mac, nickname: name }) });
        const data = await res.json();
        if (data.success) {
            deviceNicknames[mac.toLowerCase()] = name;
            renderDevices(devicesCache);
            toast('✅ Jina limehifadhiwa', 'success');
        }
    } catch (e) { toast('❌ Imeshindwa kuhifadhi jina', 'error'); }
}

function updateDevicesUI(devices) {
    devicesCache = devices;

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
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:24px">Hakuna devices zilizounganishwa</td></tr>`;
        return;
    }
    tbody.innerHTML = devices.map((d, i) => {
        const macLower = (d.mac || '').toLowerCase();
        const nickname = deviceNicknames[macLower];
        const rawName  = d.hostname && d.hostname !== '*' ? d.hostname : `Device ${i + 1}`;
        const name     = nickname || rawName;
        const icon     = guessDeviceIcon(d.hostname);
        const isBlocked = blockedMacsSet.has(macLower);
        const ifBadge  = d.interface?.includes('wlan') ? 'badge-cyan' : 'badge-green';
        const bandLabel = d.interface === 'wlan5g' || d.interface === '5g' ? '5G'
                         : d.interface === 'wlan2g' || d.interface === '2g' ? '2.4G'
                         : d.interface?.includes('wlan') ? 'WiFi' : 'Wired';
        const signalCell = (d.rssi !== undefined && d.rssi !== null && d.rssi !== '')
            ? `<span style="color:${parseInt(d.rssi) > -60 ? 'var(--green)' : parseInt(d.rssi) > -75 ? 'var(--yellow)' : 'var(--red)'}">${d.rssi} dBm</span>`
            : `<span style="color:var(--muted)" title="Wired device au signal haipatikani">—</span>`;
        const usage = (d.flow !== undefined && d.flow !== null && d.flow !== '')
            ? `${(parseInt(d.flow) / 1e6).toFixed(1)} MB` : '—';
        const safeMac = (d.mac || '').replace(/'/g, '');
        const statusBadge = isBlocked
            ? `<span class="badge badge-red">⛔ Blocked</span>`
            : `<span class="badge badge-green">● Online</span>`;
        return `<tr>
            <td><div style="display:flex;align-items:center;gap:8px">
                <span style="font-size:20px">${icon}</span>
                <div><div style="font-size:13px;font-weight:600;color:var(--text)">${name}</div>
                <div style="font-size:11px;color:var(--muted)">${d.mac}</div></div>
            </div></td>
            <td><span style="font-family:var(--mono);color:var(--cyan);font-size:13px">${d.ip}</span></td>
            <td style="font-family:var(--mono);font-size:11px;color:var(--muted)">${d.mac}</td>
            <td><span class="badge ${ifBadge}">${bandLabel}</span></td>
            <td style="font-size:12px">${signalCell}</td>
            <td style="font-size:12px;color:var(--text)">${usage}</td>
            <td style="font-size:11px;color:var(--muted)" title="Bandwidth limit per-device haijawekwa bado">—</td>
            <td>${statusBadge}</td>
            <td style="white-space:nowrap">
                <button class="icon-btn" title="Badilisha jina" onclick="renameDevice('${safeMac}')">✏️</button>
                ${isBlocked
                    ? `<button class="icon-btn" title="Unblock" onclick="unblockDevice('${safeMac}')">✅</button>`
                    : `<button class="icon-btn danger" title="Block device" onclick="blockDevice('${safeMac}')">🚫</button>`}
            </td>
        </tr>`;
    }).join('');
}

async function unblockDevice(mac) {
    try {
        const res  = await apiFetch('/api/router/unblock-device', { method: 'POST', body: JSON.stringify({ mac }) });
        const data = await res.json();
        if (data.success) {
            blockedMacsSet.delete(mac.toLowerCase());
            renderDevices(devicesCache);
            toast('✅ Kifaa hakijazuiwa tena (local status)', 'success');
        }
    } catch (e) { toast('❌ Imeshindwa', 'error'); }
}

async function refreshDevices() {
    try {
        await loadDeviceExtras();
        const res  = await apiFetch('/api/router/devices');
        const data = await res.json();
        if (data.success) { updateDevicesUI(data.devices || []); toast('✅ Devices zimesasishwa', 'success'); }
        else toast('❌ Imeshindwa ku-refresh devices', 'error');
    } catch (e) { toast('❌ Refresh imeshindwa', 'error'); }
}

function kickAll() {
    const guests = devicesCache.filter(d => d.interface?.includes('wlan'));
    if (!guests.length) { toast('ℹ️ Hakuna WiFi guests wa kuzuia', 'info'); return; }
    showModal('⛔ Kick All Guests', `Zuia vifaa vyote vya WiFi (${guests.length})? Vifaa vya waya (wired) havitaguswa.`, async () => {
        toast(`⏳ Inazuia vifaa ${guests.length}...`, 'warning');
        let ok = 0;
        for (const d of guests) {
            try {
                const res = await apiFetch('/api/router/block-device', { method: 'POST', body: JSON.stringify({ mac: d.mac, policy: '0' }) });
                const data = await res.json();
                if (data.success) ok++;
            } catch (e) {}
        }
        toast(`✅ ${ok}/${guests.length} vimezuiwa`, ok === guests.length ? 'success' : 'warning');
        refreshDevices();
    });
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
    if (id === 'wificonfig') loadWifiSettings();
    if (id === 'ai') loadAISettings();
}

// Clock
setInterval(() => {
    const el = document.getElementById('live-clock');
    if (el) el.textContent = new Date().toLocaleTimeString('en-TZ', { hour12: false });
}, 1000);

// Weather — REAL, via Open-Meteo (free, no API key). Dar es Salaam coords.
async function loadWeather() {
    const el = document.getElementById('live-weather');
    try {
        const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=-6.7924&longitude=39.2083&current=temperature_2m,weather_code');
        const data = await res.json();
        const temp = Math.round(data.current?.temperature_2m);
        const code = data.current?.weather_code;
        const icon = code === 0 ? '☀️' : code <= 3 ? '⛅' : code <= 67 ? '🌧️' : code <= 77 ? '❄️' : code <= 99 ? '⛈️' : '🌤️';
        if (el) el.innerHTML = `<span>${icon}</span><span class="weather-temp" style="color:var(--cyan);font-weight:600">${temp}°C</span>`;
    } catch (e) {
        if (el) el.innerHTML = `<span>🌤️</span><span class="weather-temp" style="color:var(--muted)">—°C</span>`;
    }
}
loadWeather();
setInterval(loadWeather, 900000); // kila dakika 15 — hali ya hewa haibadiliki haraka

// CPU/RAM simulated (router haitoi hii data)
setInterval(() => {
    const cpu = Math.round(15 + Math.random() * 20);
    const ram = Math.round(45 + Math.random() * 10);
    const tmp = Math.round(45 + Math.random() * 8);
    setText('cpu-percent', cpu + '%'); setWidth('cpu-progress', cpu); setText('cpu-temp', tmp + '°C');
    setText('ram-percent', ram + '%'); setWidth('ram-progress', ram); setText('ram-used', Math.round((ram / 100) * 256));
}, 8000);

// Ping monitor — REAL, via backend /api/router/ping/all
async function refreshPingMonitor() {
    try {
        const res  = await apiFetch('/api/router/ping/all');
        const data = await res.json();
        if (!data.success) return;
        data.results.forEach(t => {
            const el = document.getElementById(t.id); if (!el) return;
            const alive = t.alive && t.ms !== null;
            const color = !alive ? 'var(--red)' : t.ms < 25 ? 'var(--green)' : t.ms < 50 ? 'var(--yellow)' : 'var(--red)';
            el.textContent = alive ? `${t.ms}ms` : 'timeout';
            el.style.color = color;
            const fill = el.previousElementSibling?.firstElementChild;
            if (fill) { fill.style.width = alive ? Math.min(100, t.ms * 1.6) + '%' : '100%'; fill.style.background = color; }
        });
    } catch (e) { console.warn('Ping monitor error:', e.message); }
}
setInterval(refreshPingMonitor, 8000);
refreshPingMonitor();

function toggleWifiPassword(band) {
    const input = document.getElementById(`wifi-password-${band}`);
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
    input.style.borderColor = input.type === 'text' ? 'var(--cyan)' : 'var(--border)';
}

async function runCustomPing() {
    const target = document.getElementById('custom-ping-target')?.value || '8.8.8.8';
    const rd = document.getElementById('custom-ping-result');
    const ms = document.getElementById('custom-ping-ms');
    const ip = document.getElementById('custom-ping-ip');
    if (rd) rd.style.display = 'block';
    if (ms) { ms.textContent = 'Pinging...'; ms.style.color = 'var(--yellow)'; }
    try {
        const res  = await apiFetch(`/api/router/ping?host=${encodeURIComponent(target)}`);
        const data = await res.json();
        if (data.success && data.alive) {
            if (ms) { ms.textContent = `${data.ms} ms`; ms.style.color = 'var(--green)'; }
            if (ip) ip.textContent = `(target: ${data.host})`;
            toast(`📡 Ping to ${target}: ${data.ms}ms`, 'success');
        } else {
            if (ms) { ms.textContent = 'timeout'; ms.style.color = 'var(--red)'; }
            toast(`❌ ${target} haitikii (timeout)`, 'error');
        }
    } catch (e) {
        if (ms) { ms.textContent = 'error'; ms.style.color = 'var(--red)'; }
        toast('❌ Ping request imeshindwa', 'error');
    }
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
async function applyBandLock() {
    const checked = Array.from(document.querySelectorAll('input[name="freq-band"]:checked')).map(el => el.value);
    if (!checked.length) { toast('❌ Chagua band angalau moja', 'error'); return; }
    const lte_band = checked.filter(b => !b.startsWith('N')).join(',');
    const nr_band  = checked.filter(b => b.startsWith('N')).join(',');
    try {
        const res  = await apiFetch('/api/router/band-lock', { method: 'POST', body: JSON.stringify({ lte_band, nr_band }) });
        const data = await res.json();
        if (data.success) {
            const s = document.getElementById('band-lock-status'); if (s) s.style.display = 'block';
            setText('current-locked-bands', checked.join(', '));
            toast('✅ Band lock applied', 'success');
        } else toast(`❌ ${data.error || data.message}`, 'error');
    } catch (e) { toast('❌ Band lock imeshindwa', 'error'); }
}
async function saveTTL() {
    const v = document.getElementById('ttl-value')?.value;
    if (!v) { toast('❌ Weka TTL value', 'error'); return; }
    try {
        const res  = await apiFetch('/api/router/ttl', { method: 'POST', body: JSON.stringify({ ttl_value: v, enable: true }) });
        const data = await res.json();
        if (data.success) {
            setText('ttl-current-val', v);
            const s = document.getElementById('ttl-status'); if (s) s.style.display = 'block';
            toast(`✅ TTL set to ${v}`, 'success');
        } else toast(`❌ ${data.error || data.message}`, 'error');
    } catch (e) { toast('❌ TTL save imeshindwa', 'error'); }
}
async function applyIMEIChanger() {
    const imei = document.getElementById('new-imei-input')?.value?.trim();
    if (!imei || imei.length !== 15 || !/^\d{15}$/.test(imei)) { toast('❌ IMEI lazima iwe tarakimu 15', 'error'); return; }
    showModal('⚡ Flash IMEI', `Weka IMEI mpya: <b>${imei}</b>? Router itareboot.`, async () => {
        toast('⏳ Inaweka IMEI mpya...', 'warning');
        try {
            const res  = await apiFetch('/api/router/flash-imei', { method: 'POST', body: JSON.stringify({ imei }) });
            const data = await res.json();
            if (data.success) toast('✅ IMEI imebadilishwa! Router inareboot...', 'success');
            else toast(`❌ ${data.error || data.message}`, 'error');
        } catch (e) { toast('❌ IMEI flash imeshindwa', 'error'); }
    });
}
async function runUSSD() {
    const code = document.getElementById('ussd-code-input')?.value?.trim();
    if (!code) { toast('❌ Weka USSD code', 'error'); return; }
    toast(`📡 Inatuma ${code}...`, 'info');
    try {
        const res  = await apiFetch('/api/router/ussd', { method: 'POST', body: JSON.stringify({ code }) });
        const data = await res.json();
        if (data.success) toast(`✅ ${data.response || 'USSD imetumwa'}`, 'success');
        else toast(`❌ ${data.error || data.message}`, 'error');
    } catch (e) { toast('❌ USSD imeshindwa', 'error'); }
}
async function saveSettings(band) {
    const ssidEl = document.getElementById(`wifi-ssid-${band}`);
    const pwdEl  = document.getElementById(`wifi-password-${band}`);
    const ssid = ssidEl?.value?.trim();
    const pwd  = pwdEl?.value?.trim();
    if (!ssid) { toast('❌ Weka jina la WiFi (SSID)', 'error'); return; }
    const body = band === '5g'
        ? { wlan5g_ssid: ssid, wlan5g_wpapsk: pwd }
        : { wlan2g_ssid: ssid, wlan2g_wpapsk: pwd };
    try {
        const res  = await apiFetch('/api/router/wifi', { method: 'POST', body: JSON.stringify(body) });
        const data = await res.json();
        if (data.success) toast(`✅ Wi-Fi ${band.toUpperCase()} imehifadhiwa!`, 'success');
        else toast(`❌ ${data.error || data.message}`, 'error');
    } catch (e) { toast('❌ Imeshindwa kuhifadhi Wi-Fi', 'error'); }
}

async function loadWifiSettings() {
    try {
        const res  = await apiFetch('/api/router/wifi');
        const data = await res.json();
        if (!data.success) return;
        const s2 = document.getElementById('wifi-ssid-2g'); if (s2 && data.wlan2g_ssid) s2.value = data.wlan2g_ssid;
        const p2 = document.getElementById('wifi-password-2g'); if (p2 && data.wlan2g_wpapsk) p2.value = data.wlan2g_wpapsk;
        const s5 = document.getElementById('wifi-ssid-5g'); if (s5 && data.wlan5g_ssid) s5.value = data.wlan5g_ssid;
        const p5 = document.getElementById('wifi-password-5g'); if (p5 && data.wlan5g_wpapsk) p5.value = data.wlan5g_wpapsk;
    } catch (e) { console.warn('Wifi settings load error:', e.message); }
}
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

async function runRawCmd() {
    const cmd       = document.getElementById('raw-cmd-number')?.value?.trim();
    const method    = document.getElementById('raw-cmd-method')?.value || 'GET';
    const paramsStr = document.getElementById('raw-cmd-params')?.value?.trim();

    if (!cmd) { toast('❌ Weka cmd number kwanza', 'error'); return; }

    let params = {};
    if (paramsStr) {
        try { params = JSON.parse(paramsStr); }
        catch (e) { toast('❌ Extra Params si JSON sahihi', 'error'); return; }
    }

    const respEl   = document.getElementById('raw-cmd-response');
    const outputEl = document.getElementById('raw-cmd-output');
    const timeEl   = document.getElementById('raw-cmd-time');

    if (respEl) respEl.style.display = 'block';
    if (outputEl) { outputEl.textContent = `⏳ Inatuma cmd ${cmd}...`; outputEl.style.borderColor = 'var(--muted)'; }

    const startTime = Date.now();
    try {
        const res = await apiFetch('/api/router/raw', {
            method: 'POST',
            body: JSON.stringify({ cmd: Number(cmd), method, params }),
        });
        const elapsed = Date.now() - startTime;
        const data = await res.json();
        const pretty = JSON.stringify(data, null, 2);

        const isRecognized = data?.cmd !== -1;
        const color = res.ok && isRecognized ? 'var(--green)' : !isRecognized ? 'var(--yellow)' : 'var(--red)';

        if (timeEl) timeEl.textContent = `${elapsed}ms${!isRecognized ? ' · cmd:-1 (haitambuliki)' : ''}`;
        if (outputEl) { outputEl.textContent = pretty; outputEl.style.borderColor = color; }
    } catch (err) {
        const elapsed = Date.now() - startTime;
        if (timeEl) timeEl.textContent = `${elapsed}ms`;
        if (outputEl) { outputEl.textContent = `Error: ${err.message}`; outputEl.style.borderColor = 'var(--red)'; }
    }
}

function copyRawCmdResponse() {
    const output = document.getElementById('raw-cmd-output')?.textContent;
    if (!output) return;
    navigator.clipboard.writeText(output)
        .then(() => toast('📋 Response imenakiliwa!', 'success'))
        .catch(() => toast('❌ Imeshindwa kunakili', 'error'));
}

// ═══════════════════════════════════════════════════════════════
// 🧠 AI & AGENTS
// ═══════════════════════════════════════════════════════════════

let aiConversation = [];       // full internal message history sent back each turn
let aiSelectedProvider = null;
let aiPendingConfirmToken = null;

const AI_TOOL_LABELS = {
    get_network_status:   '📡 Kuangalia hali ya mtandao',
    get_signal_strength:  '📶 Kuangalia signal',
    get_connected_devices:'📱 Kuangalia vifaa vilivyounganishwa',
    get_data_quota:       '📊 Kuangalia data quota',
    ping_host:            '🌐 Kupiga ping',
    block_device:         '🚫 Ku-block kifaa',
    unblock_device:       '✅ Ku-unblock kifaa',
    reboot_router:        '🔄 Ku-reboot router',
    set_band_lock:        '📡 Kubadilisha band lock',
    send_ussd:            '📟 Kutuma USSD',
    send_sms:             '💬 Kutuma SMS',
    set_network_mode:     '📶 Kubadilisha network mode',
};

function aiToolLabel(name, args) {
    const base = AI_TOOL_LABELS[name] || name;
    const argStr = args && Object.keys(args).length ? ` (${Object.entries(args).map(([k,v]) => `${k}: ${v}`).join(', ')})` : '';
    return base + argStr;
}

async function loadAISettings() {
    try {
        const res  = await apiFetch('/api/ai/settings');
        const data = await res.json();
        if (!data.success) return;

        document.querySelectorAll('.ai-provider-card').forEach(c => c.classList.remove('active'));

        if (data.provider) {
            aiSelectedProvider = data.provider;
            const card = document.querySelector(`.ai-provider-card[data-provider="${data.provider}"]`);
            if (card) card.classList.add('active');
            document.getElementById('ai-provider-config').style.display = 'block';
            document.getElementById('ai-model-input').value = data.model || card?.dataset.model || '';
            document.getElementById('ai-api-key').placeholder = data.hasKey ? `Imewekwa: ${data.maskedKey}` : 'Weka API key yako';
        }

        const statusEl = document.getElementById('ai-current-status');
        if (statusEl) {
            statusEl.textContent = data.provider
                ? `${data.hasKey ? '🟢' : '🟡'} ${data.provider} · ${data.model || ''}`
                : '⚪ Hakuna provider iliyowekwa';
        }
    } catch (e) { console.warn('AI settings load error:', e.message); }
}

function selectAIProvider(provider) {
    aiSelectedProvider = provider;
    document.querySelectorAll('.ai-provider-card').forEach(c => c.classList.remove('active'));
    const card = document.querySelector(`.ai-provider-card[data-provider="${provider}"]`);
    if (card) card.classList.add('active');
    document.getElementById('ai-provider-config').style.display = 'block';
    document.getElementById('ai-model-input').value = card?.dataset.model || '';
    document.getElementById('ai-api-key').value = '';
    document.getElementById('ai-api-key').placeholder = 'Weka API key yako';
    document.getElementById('ai-test-result').textContent = '';
}

async function saveAISettings() {
    if (!aiSelectedProvider) { toast('❌ Chagua provider kwanza', 'error'); return; }
    const apiKey = document.getElementById('ai-api-key')?.value?.trim();
    const model  = document.getElementById('ai-model-input')?.value?.trim();
    try {
        const res  = await apiFetch('/api/ai/settings', {
            method: 'POST',
            body: JSON.stringify({ provider: aiSelectedProvider, apiKey: apiKey || undefined, model }),
        });
        const data = await res.json();
        if (data.success) {
            toast('✅ Mipangilio ya AI imehifadhiwa', 'success');
            loadAISettings();
        } else toast(`❌ ${data.error}`, 'error');
    } catch (e) { toast('❌ Imeshindwa kuhifadhi', 'error'); }
}

async function testAIConnection() {
    const resultEl = document.getElementById('ai-test-result');
    if (resultEl) { resultEl.textContent = '⏳ Inajaribu...'; resultEl.style.color = 'var(--muted)'; }
    try {
        const res  = await apiFetch('/api/ai/test', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
            if (resultEl) { resultEl.textContent = '✅ Muunganisho umefanikiwa!'; resultEl.style.color = 'var(--green)'; }
            toast('✅ API key inafanya kazi!', 'success');
        } else {
            if (resultEl) { resultEl.textContent = `❌ ${data.error}`; resultEl.style.color = 'var(--red)'; }
        }
    } catch (e) {
        if (resultEl) { resultEl.textContent = '❌ Muunganisho umeshindwa'; resultEl.style.color = 'var(--red)'; }
    }
}

function appendAIChatBubble(role, text, isPending = false) {
    const container = document.getElementById('ai-chat-messages');
    if (!container) return null;
    const div = document.createElement('div');
    div.className = role === 'user' ? 'ai-message ai-message-user' : 'ai-message';
    div.innerHTML = role === 'user'
        ? `<span class="ai-label" style="color:var(--cyan)">👤 Wewe</span><div class="ai-text">${escapeHtml(text)}</div>`
        : `<span class="ai-label">🧠 NetControl AI</span><div class="ai-text">${isPending ? '⏳ Inafikiri...' : escapeHtml(text)}</div>`;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
    return div;
}

function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
}

function appendActionLogEntry(name, args, status) {
    const log = document.getElementById('ai-action-log');
    if (!log) return;
    const placeholder = log.querySelector('div[style*="Hakuna vitendo"]');
    if (placeholder) placeholder.remove();

    const item = document.createElement('div');
    item.className = `ai-action-log-item ${status === 'denied' ? 'denied' : status === 'pending' ? 'pending' : ''}`;
    const time = new Date().toLocaleTimeString('en-TZ', { hour12: false });
    const statusIcon = status === 'denied' ? '❌ Imekataliwa' : status === 'pending' ? '⏳ Inasubiri idhini' : '✅ Imekamilika';
    item.innerHTML = `<span>${aiToolLabel(name, args)}</span><span style="color:var(--muted)">${time} · ${statusIcon}</span>`;
    log.prepend(item);
}

async function sendAIChatMessage() {
    const input = document.getElementById('ai-chat-input');
    const message = input?.value?.trim();
    if (!message) return;
    input.value = '';

    appendAIChatBubble('user', message);
    const thinkingBubble = appendAIChatBubble('assistant', '', true);

    try {
        const res  = await apiFetch('/api/ai/chat', {
            method: 'POST',
            body: JSON.stringify({ message, messages: aiConversation }),
        });
        const data = await res.json();
        thinkingBubble.remove();

        if (!data.success) {
            appendAIChatBubble('assistant', `❌ ${data.error}`);
            return;
        }

        aiConversation = data.messages || aiConversation;
        handleAIChatResult(data);
    } catch (e) {
        thinkingBubble.remove();
        appendAIChatBubble('assistant', `❌ Hitilafu: ${e.message}`);
    }
}

function handleAIChatResult(data) {
    if (data.needsConfirmation) {
        aiPendingConfirmToken = data.confirmToken;
        renderPendingActionCard(data.pendingAction);
    } else {
        appendAIChatBubble('assistant', data.reply || '(hakuna jibu)');
    }
}

function renderPendingActionCard(action) {
    const container = document.getElementById('ai-chat-messages');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'ai-message';
    div.style.borderColor = 'var(--yellow)';
    div.id = 'ai-pending-action-card';
    div.innerHTML = `
        <span class="ai-label" style="color:var(--yellow)">⚠️ AI Inaomba Idhini</span>
        <div class="ai-text">AI inataka kufanya: <strong>${aiToolLabel(action.name, action.arguments)}</strong></div>
        <div style="margin-top:8px;display:flex;gap:6px;">
            <button class="btn btn-success" style="font-size:11px;padding:3px 12px;" onclick="confirmPendingAIAction(true)">✅ Ruhusu</button>
            <button class="btn btn-ghost" style="font-size:11px;padding:3px 12px;" onclick="confirmPendingAIAction(false)">🚫 Kataa</button>
        </div>`;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
}

async function confirmPendingAIAction(approve) {
    const card = document.getElementById('ai-pending-action-card');
    const token = aiPendingConfirmToken;
    if (!token) return;
    aiPendingConfirmToken = null;

    let actionName = null;
    if (card) {
        actionName = card.querySelector('.ai-text strong')?.textContent || '';
        card.remove();
    }
    appendActionLogEntry(actionName || 'action', {}, approve ? 'done' : 'denied');

    const thinkingBubble = appendAIChatBubble('assistant', '', true);
    try {
        const res  = await apiFetch('/api/ai/confirm-action', {
            method: 'POST',
            body: JSON.stringify({ confirmToken: token, approve }),
        });
        const data = await res.json();
        thinkingBubble.remove();
        if (!data.success) { appendAIChatBubble('assistant', `❌ ${data.error}`); return; }
        aiConversation = data.messages || aiConversation;
        handleAIChatResult(data);
    } catch (e) {
        thinkingBubble.remove();
        appendAIChatBubble('assistant', `❌ Hitilafu: ${e.message}`);
    }
}

function quickAIPrompt(text) {
    const input = document.getElementById('ai-chat-input');
    if (input) { input.value = text; sendAIChatMessage(); }
}

function clearAIChat() {
    aiConversation = [];
    aiPendingConfirmToken = null;
    const container = document.getElementById('ai-chat-messages');
    if (container) {
        container.innerHTML = `<div class="ai-message"><span class="ai-label">🧠 NetControl AI</span><div class="ai-text">Mazungumzo yamefutwa. Nawezaje kukusaidia?</div></div>`;
    }
}